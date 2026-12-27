/** Gives a child more time after several misses, without saying a word about it. */
export class Kindness {
  private missed = 0;
  /** Multiplies the time to react: 1 is normal, 1.8 the most. */
  time = 1;

  miss(): void {
    if (++this.missed >= 2) this.time = Math.min(1.8, this.time * 1.2);
  }

  success(): void {
    this.missed = 0;
    this.time = Math.max(1, this.time - 0.08);
  }
}
