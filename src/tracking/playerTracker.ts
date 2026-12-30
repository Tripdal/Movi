import { AirSword } from './airSword';
import { ArmGestures } from './armGestures';
import { AirDrawing } from './drawing/airDrawing';
import { measure, TORSO_PER_SHOULDER_WIDTH, type BodyPoint } from './body';
import { BodyGestures } from './bodyGestures';
import type { BodyProfile } from './calibration';
import { NeutralPose } from './neutralPose';
import { neutralState, type JointName, type PlayerEvent, type PlayerInput, type PlayerState } from './playerInput';
import { PlayerLock } from './playerLock';
import { PoseSmoother } from './poseSmoother';
import { LM, type ExtraWishes, type ImagePoint, type PoseFrame, type Strip } from './types';

const JOINTS: Record<Exclude<JointName, 'head'>, number> = {
  leftShoulder: LM.leftShoulder,
  rightShoulder: LM.rightShoulder,
  leftElbow: LM.leftElbow,
  rightElbow: LM.rightElbow,
  leftWrist: LM.leftWrist,
  rightWrist: LM.rightWrist,
  leftHip: LM.leftHip,
  rightHip: LM.rightHip,
  leftKnee: LM.leftKnee,
  rightKnee: LM.rightKnee,
  leftAnkle: LM.leftAnkle,
  rightAnkle: LM.rightAnkle,
};

/** Room around the player that the detector still sees, in torso lengths. Arms and steps are quicker than the camera. */
const ROOM = 0.7;
/** The area shrinks slowly, because an arm that was out a moment ago will be out again. Seconds. */
const SHRINK = 1.5;

/** The whole path from raw landmarks to `PlayerInput`. Has no idea whether they come from a camera, a file or keys. */
export class PlayerTracker implements PlayerInput {
  readonly state: PlayerState = neutralState();
  readonly drawing = new AirDrawing();
  readonly sword = new AirSword();
  private listeners = new Set<(event: PlayerEvent) => void>();
  private profile: BodyProfile | null = null;
  private lock: PlayerLock | null = null;
  private neutral: NeutralPose | null = null;
  private readonly smoother = new PoseSmoother();
  private body = new BodyGestures();
  private arms = new ArmGestures();
  private lastT: number | null = null;
  /** What the last frame showed: nobody calibrated yet, the player, or not the player. */
  sight: 'none' | 'tracked' | 'missing' = 'none';
  /** Smoothed landmarks of the player in mirrored image space. For the debug overlay only. */
  debugPoints: BodyPoint[] | null = null;

  /** Where the player is. Everything beside it can be hidden from the detector. Null while the player is not seen. */
  focus: Strip | null = null;

  /** What the camera should look for besides the body, following what the game has switched on. */
  get wishes(): ExtraWishes {
    const { enabled, strategy } = this.drawing;
    return { grips: enabled && strategy === 'grip', light: enabled && strategy !== 'grip' && this.drawing.wantsLight, blade: this.sword.wish };
  }

  onEvent(listener: (event: PlayerEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Starts following the player who was just calibrated. */
  setProfile(profile: BodyProfile): void {
    this.profile = profile;
    this.neutral = new NeutralPose(profile);
    this.lock = new PlayerLock(this.homeSpot(this.neutral));
    this.smoother.reset();
    this.body = new BodyGestures();
    this.arms = new ArmGestures();
    this.drawing.reset();
    this.sword.reset();
    this.lastT = null;
    Object.assign(this.state, neutralState(), { tracked: true });
  }

  clearProfile(): void {
    this.profile = null;
    this.lock = null;
    this.sight = 'none';
    this.focus = null;
    this.debugPoints = null;
    Object.assign(this.state, neutralState());
  }

  getProfile(): BodyProfile | null {
    return this.profile;
  }

  process(frame: PoseFrame): void {
    if (!this.lock || !this.neutral) return;
    const dt = this.lastT === null ? 0 : (frame.t - this.lastT) / 1000;
    if (dt < 0) return;
    this.lastT = frame.t;
    const t = frame.t / 1000;
    const found = this.lock.next(frame.poses, frame.aspect, Math.min(dt, 0.5), this.homeSpot(this.neutral));
    this.sight = found.status === 'tracked' ? 'tracked' : 'missing';
    if (found.status !== 'tracked') {
      this.debugPoints = null;
      this.focus = null;
      if (found.status === 'lost') this.reportLost(frame.t);
      return;
    }
    if (!this.state.tracked) {
      this.state.tracked = true;
      this.emit({ type: 'playerFound', t: frame.t });
    }

    this.look(found.points, frame.aspect, dt);
    const points = this.smoother.next(found.points, dt, this.neutral.torso);
    this.debugPoints = points;
    const m = measure(points);
    this.body.update(points, m, this.neutral, this.state, t, dt, this.emit);
    this.arms.update(points, m.shoulder, this.neutral.torso, this.state.hands, t, dt, this.emit);
    this.state.handsUp = this.arms.handsUp;
    const unit = this.neutral.torso;
    /** From the raw picture to torso lengths around the middle of the shoulders. */
    const place = (p: ImagePoint) => ({ x: ((1 - p.x) * frame.aspect - m.shoulder.x) / unit, y: (m.shoulder.y - p.y) / unit });
    const light = frame.extras?.light;
    this.drawing.update(this.state.hands, frame.extras, light ? { ...place(light.at), side: light.side } : null, t, dt, this.emit);
    if (this.sword.enabled) {
      const elbow = (i: number) => ({ x: (points[i]!.x - m.shoulder.x) / unit, y: (m.shoulder.y - points[i]!.y) / unit });
      const seen = frame.extras?.blade;
      const blade = seen ? { ...seen, hilt: place(seen.hilt), tip: place(seen.tip) } : null;
      this.sword.update(this.state.hands, { left: elbow(LM.leftElbow), right: elbow(LM.rightElbow) }, blade, dt);
    }
    this.updateJoints(points, this.neutral);
    this.neutral.update(m, this.body.verticalSpeed, this.body.isAirborne, dt);
  }

  private look(points: BodyPoint[], aspect: number, dt: number): void {
    const seen = points.filter((p) => p.confidence > 0.3).map((p) => p.x);
    if (seen.length === 0) return;
    const room = ROOM * this.neutral!.torso;
    // The points are mirrored, the picture is not.
    const next = { from: 1 - (Math.max(...seen) + room) / aspect, to: 1 - (Math.min(...seen) - room) / aspect };
    const k = this.focus ? 1 - Math.exp(-dt / SHRINK) : 1;
    const { from, to } = this.focus ?? next;
    this.focus = {
      from: next.from < from ? next.from : from + (next.from - from) * k,
      to: next.to > to ? next.to : to + (next.to - to) * k,
    };
  }

  /** The camera has stopped delivering pictures. Better to say so than to leave the hero frozen. */
  interrupt(t: number): void {
    this.lock?.lose();
    this.reportLost(t);
  }

  private emit = (event: PlayerEvent): void => this.listeners.forEach((listener) => listener(event));

  private reportLost(t: number): void {
    if (!this.state.tracked) return;
    this.body.release(t / 1000, this.emit);
    this.smoother.reset();
    this.drawing.reset();
    this.sword.reset();
    Object.assign(this.state, neutralState());
    this.emit({ type: 'playerLost', t });
  }

  private homeSpot(neutral: NeutralPose) {
    const profile = this.profile!;
    const size = Math.max(profile.torso, profile.shoulderWidth * TORSO_PER_SHOULDER_WIDTH);
    return { x: neutral.x, y: neutral.shoulderY, size: (size / profile.torso) * neutral.torso };
  }

  private updateJoints(points: BodyPoint[], neutral: NeutralPose): void {
    const place = (name: JointName, p: BodyPoint) => {
      const joint = this.state.joints[name];
      joint.x = (p.x - neutral.x) / neutral.torso;
      joint.y = (neutral.hipY - p.y) / neutral.torso;
      joint.z = -p.z / neutral.torso;
      joint.confidence = p.confidence;
    };
    place('head', points[LM.nose]!);
    for (const [name, index] of Object.entries(JOINTS)) place(name as JointName, points[index]!);
  }
}
