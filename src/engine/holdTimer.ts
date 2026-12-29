/** How quickly the progress drains when the hand slips off, compared to how it fills. */
const DRAIN = 2;
/** Share of the screen a hand has to move after a press, before it can press something new in the same place. */
const MOVED = 0.07;

interface Place {
  x: number;
  y: number;
}

/** Press a button by holding a hand over it. */
export class HoldTimer<T> {
  private target: T | null = null;
  private held = 0;
  private spent = false;
  /** Where the last press was, or where the hand was when the menu opened, while the hand still rests there. */
  private rest: Place | null = null;

  constructor(private readonly seconds: number) {}

  /** The hand is here, but not because it wants to press something. */
  settle(at: Place): void {
    this.rest = at;
  }

  /** `at` = place of the hand on the screen, 0..1. */
  update(under: T | null, dt: number, at: Place | null = null): { target: T | null; progress: number; pressed: T | null } {
    if (this.rest && (!at || Math.hypot(at.x - this.rest.x, at.y - this.rest.y) > MOVED)) this.rest = null;
    // A new menu may have opened under a hand that has not moved. It must not choose by itself.
    const over = this.rest && under !== this.target ? null : under;
    if (over !== null && over !== this.target) {
      this.target = over;
      this.held = 0;
      this.spent = false;
    }
    if (over === null) {
      this.held = Math.max(0, this.held - dt * DRAIN);
      if (this.held === 0) {
        this.target = null;
        this.spent = false;
      }
    } else if (!this.spent) {
      this.held += dt;
    }
    let pressed: T | null = null;
    if (!this.spent && this.target !== null && this.held >= this.seconds - 1e-9) {
      pressed = this.target;
      this.spent = true;
      this.held = 0.3;
      this.rest = at;
    }
    return { target: this.target, progress: this.spent ? 0 : this.held / this.seconds, pressed };
  }
}
