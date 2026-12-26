import { approach, clamp, type BodyMeasures } from './body';
import type { BodyProfile } from './calibration';

/** How far slow drift may move the standing height away from what was measured, in torso lengths. */
const MAX_DRIFT = 0.2;
/** Within this range of standing, the difference is posture and not a gesture. */
const STANDING = 0.25;

/**
 * Where the player is when standing normally. Follows them slowly when they shift about or walk closer, but never
 * takes a duck for the new standing height.
 */
export class NeutralPose {
  /** Current torso length in image heights. */
  torso: number;
  x: number;
  shoulderY: number;
  hipY: number;
  private scale = 1;
  /** The standing height that slow drift may not leave. Moves only when the whole body gets bigger or smaller. */
  private anchor: { shoulderY: number; hipY: number };

  constructor(private readonly profile: BodyProfile) {
    this.torso = profile.torso;
    this.x = profile.hipX;
    this.shoulderY = profile.shoulderY;
    this.hipY = profile.hipY;
    this.anchor = { shoulderY: profile.shoulderY, hipY: profile.hipY };
  }

  update(m: BodyMeasures, verticalSpeed: number, airborne: boolean, dt: number): void {
    const walking = this.followScale(m, dt);
    const drop = (m.shoulder.y - this.shoulderY) / this.torso;
    const calm = !airborne && Math.abs(verticalSpeed) < 1.5;

    if (walking && calm) {
      const k = approach(dt, 0.5);
      this.move(this.anchor, m, k);
      this.move(this, m, k);
    } else if (calm && Math.abs(drop) < STANDING) {
      this.move(this, m, approach(dt, drop > 0 ? 4 : 2));
    }
    const limit = MAX_DRIFT * this.torso;
    this.shoulderY = clamp(this.shoulderY, this.anchor.shoulderY - limit, this.anchor.shoulderY + limit);
    this.hipY = clamp(this.hipY, this.anchor.hipY - limit, this.anchor.hipY + limit);

    const offset = (m.hip.x - this.x) / this.torso;
    this.x += (m.hip.x - this.x) * approach(dt, Math.abs(offset) < 0.5 ? 25 : 60);
  }

  /** The body only counts as closer when torso and shoulders both grew. Ducking or turning changes just one of them. */
  private followScale(m: BodyMeasures, dt: number): boolean {
    const shoulders = m.shoulderWidth / this.profile.shoulderWidth;
    const torso = m.hipsSeen ? m.torso / this.profile.torso : shoulders;
    const [low, high] = [Math.min(shoulders, torso), Math.max(shoulders, torso)];
    const target = clamp(low > this.scale ? low : high < this.scale ? high : this.scale, 0.4, 2.5);
    const walking = Math.abs(target - this.scale) / this.scale > 0.025;
    this.scale += (target - this.scale) * approach(dt, 0.5);
    this.torso = this.profile.torso * this.scale;
    return walking;
  }

  private move(target: { shoulderY: number; hipY: number }, m: BodyMeasures, k: number): void {
    target.shoulderY += (m.shoulder.y - target.shoulderY) * k;
    target.hipY += (m.hip.y - target.hipY) * k;
  }
}
