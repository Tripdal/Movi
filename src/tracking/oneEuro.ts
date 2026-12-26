/**
 * One Euro filter (Casiez et al. 2012): smooths a lot when slow, little when fast, so still hands do not shake and
 * fast hands do not lag.
 */
export interface OneEuroTuning {
  /** Cut-off in Hz when still. Lower is smoother and slower. */
  minCutoff: number;
  /** How much the cut-off rises per unit of speed. Higher means less lag in fast movement. */
  beta: number;
}

const alpha = (cutoff: number, dt: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));

export class OneEuro {
  private value: number | null = null;
  private speed = 0;

  constructor(private readonly tuning: OneEuroTuning) {}

  /** `unit` is the length that counts as one, so the same tuning fits a small child and an adult. `dt` in seconds. */
  next(x: number, dt: number, unit = 1): number {
    if (this.value === null || dt <= 0) return (this.value ??= x);
    const speed = (x - this.value) / dt / unit;
    this.speed += alpha(2.5, dt) * (speed - this.speed);
    const cutoff = this.tuning.minCutoff + this.tuning.beta * Math.abs(this.speed);
    this.value += alpha(cutoff, dt) * (x - this.value);
    return this.value;
  }

  /** Units per second. */
  get velocity(): number {
    return this.speed;
  }

  reset(): void {
    this.value = null;
    this.speed = 0;
  }
}
