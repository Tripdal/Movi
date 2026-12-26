import { approach, clamp, SEEN, type BodyMeasures, type BodyPoint } from './body';
import type { NeutralPose } from './neutralPose';
import type { PlayerEvent, PlayerState } from './playerInput';
import { RunDetector } from './runDetector';
import { LM } from './types';

/** All lengths in torso lengths, speeds in torso lengths per second, times in seconds. */
export const JUMP = { rise: 0.2, riseWithoutHips: 0.24, speed: 1.7, recent: 0.22, rearm: 0.1, cooldown: 0.35 };
export const DUCK = { start: 0.4, end: 0.22, hold: 0.05, afterLanding: 0.4, holdAfterLanding: 0.25 };
export const DODGE = { distance: 0.36, rearm: 0.18, cooldown: 0.45, baseline: 1.2 };

const LANE_WIDTH = 1;
/** The sideways tilt that counts as a full lean: sine of about 26 degrees. */
const FULL_LEAN = 0.44;

/** Jump, duck, dodge and run: everything the trunk of the body does. */
export class BodyGestures {
  private readonly run = new RunDetector();
  private height: number | null = null;
  private speed = 0;
  private lastFastRise = -Infinity;
  private bounceSize = 0;

  private airborne = false;
  private jumpArmed = true;
  private lastJump = -Infinity;
  private lastLanding = -Infinity;

  private ducking = false;
  private lowFor = 0;

  private slowShoulderX: number | null = null;
  private slowHipX = 0;
  private dodgeArmed = true;
  private lastDodge = -Infinity;

  /** Speed of the body in torso lengths per second, up is positive. */
  get verticalSpeed(): number {
    return this.speed;
  }

  get isAirborne(): boolean {
    return this.airborne;
  }

  update(
    points: BodyPoint[],
    m: BodyMeasures,
    neutral: NeutralPose,
    state: PlayerState,
    t: number,
    dt: number,
    emit: (event: PlayerEvent) => void,
  ): void {
    const T = neutral.torso;
    const shoulderRise = (neutral.shoulderY - m.shoulder.y) / T;
    const hipRise = (neutral.hipY - m.hip.y) / T;
    // Raised arms lift the shoulders and a bent back leaves the hips where they are. In a jump, both go up.
    const rise = m.hipsSeen ? Math.min(shoulderRise, hipRise + 0.04) : shoulderRise;
    const height = m.hipsSeen ? (shoulderRise + hipRise) / 2 : shoulderRise;

    if (this.height !== null && dt > 0) {
      const speed = (height - this.height) / dt;
      this.speed += (speed - this.speed) * approach(dt, 0.025);
    }
    this.height = height;

    this.detectJump(rise, m.hipsSeen, t, dt, emit);
    this.detectDuck(-shoulderRise, t, dt, emit);

    const [lk, rk] = [points[LM.leftKnee]!, points[LM.rightKnee]!];
    const kneesSeen = lk.confidence > SEEN && rk.confidence > SEEN;
    this.run.next(height, kneesSeen ? (lk.y - rk.y) / T : null, this.airborne, t, dt);

    const lean = clamp((m.shoulder.x - m.hip.x) / T / FULL_LEAN, -1, 1);
    this.detectDodge(m, T, lean, t, dt, emit);

    state.leanX = lean;
    state.laneX = clamp((m.hip.x - neutral.x) / T / LANE_WIDTH, -1, 1);
    state.crouch = clamp((-shoulderRise - 0.12) / 0.75, 0, 1);
    state.lift = Math.max(0, rise);
    state.runIntensity = this.run.intensity;
    state.cadence = this.run.cadence;
  }

  /** Called when the player leaves, so that no game is left with a hero who ducks forever. */
  release(t: number, emit: (event: PlayerEvent) => void): void {
    if (this.ducking) emit({ type: 'duckEnd', t: t * 1000 });
    this.ducking = false;
    this.airborne = false;
    this.height = null;
    this.speed = 0;
    this.slowShoulderX = null;
  }

  private detectJump(
    rise: number,
    hipsSeen: boolean,
    t: number,
    dt: number,
    emit: (event: PlayerEvent) => void,
  ): void {
    if (this.speed > JUMP.speed) this.lastFastRise = t;
    // A bouncy runner needs a clearer jump.
    const target = Math.min(0.24, Math.abs(rise)) * this.run.intensity;
    this.bounceSize += (target - this.bounceSize) * approach(dt, 0.5);
    const needed = (hipsSeen ? JUMP.rise : JUMP.riseWithoutHips) + 0.6 * this.bounceSize;

    if (rise < JUMP.rearm) {
      if (this.airborne) this.lastLanding = t;
      this.airborne = false;
      this.jumpArmed = true;
    }
    const fast = t - this.lastFastRise < JUMP.recent;
    if (this.jumpArmed && rise > needed && fast && t - this.lastJump > JUMP.cooldown) {
      this.jumpArmed = false;
      this.airborne = true;
      this.lastJump = t;
      emit({ type: 'jump', t: t * 1000 });
    }
  }

  private detectDuck(drop: number, t: number, dt: number, emit: (event: PlayerEvent) => void): void {
    if (!this.ducking) {
      this.lowFor = drop > DUCK.start ? this.lowFor + dt : 0;
      // Knees bend when landing. That only counts as a duck when the player stays down.
      const landing = t - this.lastLanding < DUCK.afterLanding;
      if (this.lowFor < (landing ? DUCK.holdAfterLanding : DUCK.hold)) return;
      this.ducking = true;
      emit({ type: 'duckStart', t: t * 1000 });
    } else if (drop < DUCK.end) {
      this.ducking = false;
      this.lowFor = 0;
      emit({ type: 'duckEnd', t: t * 1000 });
    }
  }

  private detectDodge(
    m: BodyMeasures,
    T: number,
    lean: number,
    t: number,
    dt: number,
    emit: (event: PlayerEvent) => void,
  ): void {
    if (this.slowShoulderX === null) {
      this.slowShoulderX = m.shoulder.x;
      this.slowHipX = m.hip.x;
    }
    const k = approach(dt, DODGE.baseline);
    this.slowShoulderX += (m.shoulder.x - this.slowShoulderX) * k;
    this.slowHipX += (m.hip.x - this.slowHipX) * k;

    const moved = (m.shoulder.x - this.slowShoulderX) / T;
    if (Math.abs(moved) < DODGE.rearm) this.dodgeArmed = true;
    if (!this.dodgeArmed || Math.abs(moved) < DODGE.distance || t - this.lastDodge < DODGE.cooldown) return;

    // Coming back up from a lean also moves the shoulders, but it is not a new dodge.
    const direction = Math.sign(moved);
    const stepped = ((m.hip.x - this.slowHipX) / T) * direction > 0.25;
    if (!stepped && lean * direction < 0.5) return;
    this.dodgeArmed = false;
    this.lastDodge = t;
    emit({ type: direction > 0 ? 'dodgeRight' : 'dodgeLeft', t: t * 1000 });
  }
}
