export interface Spot {
  x: number;
  y: number;
}

/** Screen places count from 0 to 1 in both directions, but the screen is wider than high. */
const WIDE = 16 / 9;
/** How fast the light follows a still hand, how much faster the further away it is, and the limit. Per second. */
const FOLLOW = { still: 8, away: 250, most: 40 };

/**
 * A point on the screen that follows a hand. The camera sees the hand only 15 to 30 times per second and a little wrong
 * each time. A spring without swinging hides both: slow near the hand, so it does not tremble, fast far from it.
 */
export class SmoothPoint {
  at: Spot = { x: 0.5, y: 0.5 };
  private speed: Spot = { x: 0, y: 0 };
  private pull = FOLLOW.still;
  private fresh = true;

  follow(dt: number, to: Spot): Spot {
    if (this.fresh) {
      this.fresh = false;
      this.at = { x: to.x, y: to.y };
      this.speed = { x: 0, y: 0 };
      return this.at;
    }
    const away = Math.hypot((to.x - this.at.x) * WIDE, to.y - this.at.y);
    const wanted = Math.min(FOLLOW.most, FOLLOW.still + FOLLOW.away * away);
    this.pull += (wanted - this.pull) * (1 - Math.exp(-dt * 20));
    this.at = { x: this.step(dt, 'x', to.x), y: this.step(dt, 'y', to.y) };
    return this.at;
  }

  /** The next hand is a new one: go there at once. */
  reset(): void {
    this.fresh = true;
  }

  /** The exact solution of a spring that just does not swing, so it is steady for any `dt`. */
  private step(dt: number, axis: keyof Spot, to: number): number {
    const off = this.at[axis] - to;
    const push = (this.speed[axis] + this.pull * off) * dt;
    const fade = Math.exp(-this.pull * dt);
    this.speed[axis] = (this.speed[axis] - this.pull * push) * fade;
    return to + (off + push) * fade;
  }
}
