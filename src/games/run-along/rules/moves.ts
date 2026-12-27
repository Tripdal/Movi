import type { Lane } from './course';

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));

/** `out` leaves the middle lane, `back` returns to it. A little of the live movement always stays visible. */
export const STEERING = { out: 0.52, back: 0.3, lean: 0.85, live: 0.18, seconds: 0.75, response: 13 };

/** Turns side steps and leaning into lanes, so that the sway of running on the spot does not push the hero around. */
export class Steering {
  lane = 0;
  private wanted: Lane = 0;
  private held: { lane: Lane; left: number } | null = null;

  /** A quick step to the side and back. It counts for a moment, even when the child is already back. */
  dodge(lane: -1 | 1): void {
    this.held = { lane, left: STEERING.seconds };
  }

  update(dt: number, { laneX, leanX, tracked }: { laneX: number; leanX: number; tracked: boolean }): void {
    const { out, back, lean, live, response } = STEERING;
    const v = tracked ? clamp(laneX + leanX * lean, -1, 1) : 0;
    const limit = this.wanted !== 0 && Math.sign(v) === this.wanted ? back : out;
    this.wanted = Math.abs(v) > limit ? (Math.sign(v) as Lane) : 0;
    if (this.held && (this.held.left -= dt) <= 0) this.held = null;
    const lane = this.held && this.wanted === 0 ? this.held.lane : this.wanted;
    const target = clamp(lane * (1 - live / 2) + v * live, -1, 1);
    this.lane += (target - this.lane) * (1 - Math.exp(-response * dt));
  }
}

const HOP = { height: 0.78, seconds: 0.62, rise: 0.16, after: 0.42 };

/** The jump of the hero. It stretches, so that a child who jumps a little early still flies over the log. */
export class Hop {
  height = 0;
  private t = 0;
  private length = 0;

  /** `left` = seconds until the hurdle, null when there is none close by. */
  start(left: number | null): void {
    if (this.height > 0) return;
    this.t = 0;
    this.length = Math.max(HOP.seconds, (left ?? 0) + HOP.after);
  }

  update(dt: number): void {
    if (this.length === 0) return;
    this.t += dt;
    const left = this.length - this.t;
    if (left <= 0) {
      this.length = this.height = 0;
      return;
    }
    // Up fast, a moment in the air, and down fast.
    const share = (x: number) => 1 - (1 - Math.min(1, x)) ** 2;
    this.height = HOP.height * Math.min(share(this.t / HOP.rise), share(left / (HOP.rise * 1.25)));
  }
}
