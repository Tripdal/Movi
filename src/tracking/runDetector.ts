import { approach, clamp } from './body';

/** Finds the turning points of an up-and-down signal and ignores wobbles smaller than `threshold`. */
class SwingCounter {
  private extreme = 0;
  private extremeT = 0;
  private direction: 1 | -1 = 1;
  private started = false;

  constructor(private readonly threshold: number) {}

  /** Returns the turning point that was just confirmed: its time and the height of the swing that ended there. */
  next(value: number, t: number): { t: number; direction: 1 | -1; size: number } | null {
    if (!this.started) {
      this.started = true;
      this.extreme = value;
      this.extremeT = t;
      return null;
    }
    if ((value - this.extreme) * this.direction >= 0) {
      this.extreme = value;
      this.extremeT = t;
      return null;
    }
    const size = Math.abs(value - this.extreme);
    if (size < this.threshold) return null;
    const turn = { t: this.extremeT, direction: this.direction, size };
    this.direction = this.direction === 1 ? -1 : 1;
    this.extreme = value;
    this.extremeT = t;
    return turn;
  }
}

/** Turns step times into steps per second. */
class Cadence {
  private steps: number[] = [];

  step(t: number): void {
    const last = this.steps.at(-1);
    if (last !== undefined && t - last < 0.12) return;
    if (last !== undefined && t - last > 0.8) this.steps = [];
    this.steps.push(t);
    if (this.steps.length > 5) this.steps.shift();
  }

  reset(): void {
    this.steps = [];
  }

  at(t: number): number {
    if (this.steps.length < 3) return 0;
    const interval = (this.steps.at(-1)! - this.steps[0]!) / (this.steps.length - 1);
    const waiting = t - this.steps.at(-1)!;
    return waiting > interval * 1.7 + 0.12 ? 0 : 1 / interval;
  }
}

/** Running on the spot: from the knees when they are visible, otherwise from the bounce of shoulders and hips. */
export class RunDetector {
  private readonly kneeSwing = new SwingCounter(0.14);
  private readonly bodySwing = new SwingCounter(0.04);
  private readonly kneeSteps = new Cadence();
  private readonly bodySteps = new Cadence();
  private value = 0;
  private steps = 0;

  /**
   * `bounce`: height of the body, `kneeDifference`: height of the right knee above the left one or null when hidden.
   * Both in torso lengths, `t` in seconds.
   */
  next(bounce: number, kneeDifference: number | null, airborne: boolean, t: number, dt: number): void {
    const turn = this.bodySwing.next(bounce, t);
    if (airborne) this.bodySteps.reset();
    else if (turn?.direction === 1) this.bodySteps.step(turn.t);
    if (kneeDifference !== null && this.kneeSwing.next(kneeDifference, t)) this.kneeSteps.step(t);

    this.steps = Math.max(this.kneeSteps.at(t), this.bodySteps.at(t));
    const target = clamp((this.steps - 1) / 3, 0, 1);
    this.value += (target - this.value) * approach(dt, 0.16);
  }

  get intensity(): number {
    return this.value < 0.02 ? 0 : this.value;
  }

  get cadence(): number {
    return this.steps;
  }
}
