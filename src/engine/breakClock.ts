const REAL_REST_S = 5 * 60;

/** Counts active play and says when it is time for a break. */
export class BreakClock {
  private played = 0;
  private rested = 0;

  constructor(private readonly minutes: number) {}

  /** Returns true at the moment a break is due. */
  play(seconds: number): boolean {
    this.rested = 0;
    this.played += seconds;
    if (this.played < this.minutes * 60) return false;
    this.played = 0;
    return true;
  }

  rest(seconds: number): void {
    this.rested += seconds;
    if (this.rested >= REAL_REST_S) this.played = 0;
  }
}
