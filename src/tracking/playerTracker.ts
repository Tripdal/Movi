import { ArmGestures } from './armGestures';
import { measure, TORSO_PER_SHOULDER_WIDTH, type BodyPoint } from './body';
import { BodyGestures } from './bodyGestures';
import type { BodyProfile } from './calibration';
import { NeutralPose } from './neutralPose';
import { neutralState, type JointName, type PlayerEvent, type PlayerInput, type PlayerState } from './playerInput';
import { PlayerLock } from './playerLock';
import { PoseSmoother } from './poseSmoother';
import { LM, type PoseFrame } from './types';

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

/** The whole path from raw landmarks to `PlayerInput`. Has no idea whether they come from a camera, a file or keys. */
export class PlayerTracker implements PlayerInput {
  readonly state: PlayerState = neutralState();
  private listeners = new Set<(event: PlayerEvent) => void>();
  private profile: BodyProfile | null = null;
  private lock: PlayerLock | null = null;
  private neutral: NeutralPose | null = null;
  private readonly smoother = new PoseSmoother();
  private body = new BodyGestures();
  private arms = new ArmGestures();
  private lastT: number | null = null;
  /** Smoothed landmarks of the player in mirrored image space. For the debug overlay only. */
  debugPoints: BodyPoint[] | null = null;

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
    this.lastT = null;
    Object.assign(this.state, neutralState(), { tracked: true });
  }

  clearProfile(): void {
    this.profile = null;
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
    const emit = (event: PlayerEvent) => this.listeners.forEach((listener) => listener(event));

    const found = this.lock.next(frame.poses, frame.aspect, dt, this.homeSpot(this.neutral));
    if (found.status !== 'tracked') {
      this.debugPoints = null;
      if (found.status === 'lost' && this.state.tracked) {
        this.body.release(t, emit);
        this.smoother.reset();
        Object.assign(this.state, neutralState());
        emit({ type: 'playerLost', t: frame.t });
      }
      return;
    }
    if (!this.state.tracked) {
      this.state.tracked = true;
      emit({ type: 'playerFound', t: frame.t });
    }

    const points = this.smoother.next(found.points, dt, this.neutral.torso);
    this.debugPoints = points;
    const m = measure(points);
    this.body.update(points, m, this.neutral, this.state, t, dt, emit);
    this.arms.update(points, m.shoulder, this.neutral.torso, this.state.hands, t, dt, emit);
    this.state.handsUp = this.arms.handsUp;
    this.updateJoints(points, this.neutral);
    this.neutral.update(m, this.body.verticalSpeed, this.body.isAirborne, dt);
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
