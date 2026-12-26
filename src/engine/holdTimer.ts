/** How quickly the progress drains when the hand slips off, compared to how it fills. */
const DRAIN = 2;

/** Press a button by holding a hand over it. */
export class HoldTimer<T> {
  private target: T | null = null;
  private held = 0;
  private spent = false;

  constructor(private readonly seconds: number) {}

  update(over: T | null, dt: number): { target: T | null; progress: number; pressed: T | null } {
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
    }
    return { target: this.target, progress: this.spent ? 0 : this.held / this.seconds, pressed };
  }
}
