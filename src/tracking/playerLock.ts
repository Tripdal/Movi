import { apparentSize, measure, toImageSpace, type BodyPoint } from './body';
import type { RawLandmark } from './types';

export interface PlayerSpot {
  /** Middle of the shoulders, in mirrored image space. */
  x: number;
  y: number;
  /** Apparent size, see `apparentSize`. */
  size: number;
}

/** Time the player may be missing before we say so. Children who run and jump are blurred for a moment again and again. */
const LOST_AFTER_S = 1.1;
/** One picture counts for this long at most. On a slow device two bad pictures in a row do not mean that the child left. */
const LONGEST_PICTURE_S = 0.2;
/** Someone has to stand on the play spot this long to be taken for the returning player. */
const RETURN_AFTER_S = 0.4;
/** Until then the player is only expected where the movement was going. */
const SURPRISED_AFTER_S = 0.25;
const MAX_SIZE_CHANGE = 0.35;

export type LockResult = { status: 'tracked'; points: BodyPoint[] } | { status: 'holding' | 'lost'; points: null };

/** Keeps following the one player from calibration, although siblings and parents walk through the picture. */
export class PlayerLock {
  private last: PlayerSpot;
  private velocity = { x: 0, y: 0 };
  private missing = 0;
  private patience = LOST_AFTER_S;
  private lost = false;
  private returning = 0;

  constructor(spot: PlayerSpot) {
    this.last = { ...spot };
  }

  /** Nothing has been seen for a while. The player has to be found again. */
  lose(): void {
    this.lost = true;
    this.returning = 0;
  }

  /** `home` is the play spot, where a player who left is expected back. */
  next(poses: RawLandmark[][], aspect: number, dt: number, home: PlayerSpot): LockResult {
    const people = poses.map((pose) => {
      const points = toImageSpace(pose, aspect);
      const m = measure(points);
      return { points, spot: { x: m.shoulder.x, y: m.shoulder.y, size: apparentSize(m) } };
    });

    if (this.lost) {
      const back = this.best(people, home, 1.5);
      this.returning = back ? this.returning + dt : 0;
      if (!back || this.returning < RETURN_AFTER_S) return { status: 'lost', points: null };
      this.lost = false;
      this.follow(back.spot, 0);
      return { status: 'tracked', points: back.points };
    }

    this.missing += dt;
    this.patience -= Math.min(dt, LONGEST_PICTURE_S);
    const expected = {
      x: this.last.x + this.velocity.x * Math.min(this.missing, 0.15),
      y: this.last.y + this.velocity.y * Math.min(this.missing, 0.15),
      size: this.last.size,
    };
    let match = this.best(people, expected, Math.min(1.5, 0.35 + 4 * this.missing));
    // Somebody who turned round in the middle of a step is not where they were heading. Then the last place counts,
    // and after a moment the play spot, exactly as for a player who comes back.
    if (!match && this.missing > SURPRISED_AFTER_S) match = this.best(people, this.last, 1.5) ?? this.best(people, home, 1.5);
    if (match) {
      this.follow(match.spot, this.missing);
      return { status: 'tracked', points: match.points };
    }
    if (this.patience < 0) {
      this.lose();
      return { status: 'lost', points: null };
    }
    return { status: 'holding', points: null };
  }

  /** The most similar person, or null when nobody is plausible. `reach` is how far they can have moved, in body sizes. */
  private best<P extends { spot: PlayerSpot }>(people: P[], target: PlayerSpot, reach: number): P | null {
    let best: P | null = null;
    let bestCost = Infinity;
    for (const person of people) {
      const distance = Math.hypot(person.spot.x - target.x, person.spot.y - target.y) / target.size;
      const sizeChange = Math.abs(Math.log(person.spot.size / target.size));
      // Judged together: a sibling passing in front is a bit off in place and a bit off in size.
      const cost = distance / reach + sizeChange / MAX_SIZE_CHANGE;
      if (cost < 1 && cost < bestCost) [best, bestCost] = [person, cost];
    }
    return best;
  }

  private follow(spot: PlayerSpot, dt: number): void {
    this.velocity = dt > 0 ? { x: (spot.x - this.last.x) / dt, y: (spot.y - this.last.y) / dt } : { x: 0, y: 0 };
    // Size changes slowly, so one bad frame cannot open the door for somebody else.
    const size = dt > 0 ? this.last.size + (spot.size - this.last.size) * Math.min(1, dt * 2) : spot.size;
    this.last = { x: spot.x, y: spot.y, size };
    this.missing = 0;
    this.patience = LOST_AFTER_S;
  }
}
