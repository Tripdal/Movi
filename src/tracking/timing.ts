/** Lets one frame through at a time. While the detector is busy only the newest frame waits, older ones are dropped. */
export class FrameGate {
  dropped = 0;
  private busy = false;
  private waiting = false;

  /** A new camera frame is there. Returns true when it should be processed right now. */
  offer(): boolean {
    if (!this.busy) {
      this.busy = true;
      return true;
    }
    if (this.waiting) this.dropped++;
    this.waiting = true;
    return false;
  }

  /** The detector is finished. Returns true when a newer frame is waiting and should be processed right now. */
  done(): boolean {
    this.busy = this.waiting;
    this.waiting = false;
    return this.busy;
  }

  reset(): void {
    this.busy = false;
    this.waiting = false;
  }
}

/** The last few measurements. */
export class Rolling {
  private values: number[] = [];

  constructor(private readonly size: number) {}

  add(value: number): void {
    this.values.push(value);
    if (this.values.length > this.size) this.values.shift();
  }

  get count(): number {
    return this.values.length;
  }

  get mean(): number {
    return this.values.reduce((a, b) => a + b, 0) / Math.max(1, this.values.length);
  }

  percentile(p: number): number {
    if (this.values.length === 0) return 0;
    const sorted = [...this.values].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))]!;
  }

  clear(): void {
    this.values = [];
  }
}

/** Detection must fit into one frame of a 30 fps camera, with a little room to spare. */
const TOO_SLOW_MS = 28;

/** Decides whether the device needs the lighter pose model. */
export class ModelTuner {
  private readonly times = new Rolling(40);
  private warmUp = 10;
  private finished = false;

  /** Feed the time of each detection. Returns true once, when the light model should take over. */
  add(ms: number): boolean {
    if (this.finished) return false;
    if (this.warmUp > 0) {
      this.warmUp--;
      return false;
    }
    this.times.add(ms);
    if (this.times.count < 40 || this.times.percentile(50) < TOO_SLOW_MS) return false;
    this.finished = true;
    return true;
  }
}
