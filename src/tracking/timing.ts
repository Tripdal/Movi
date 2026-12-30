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

/** The player has to be seen this long before we stop looking for others. */
const SURE_S = 1;
/** Following one went wrong if the player is missing again so soon. */
const FAILED_S = 3;
const LONGEST_S = 16;

/**
 * Looking for everybody in every frame takes about twice as long as following one person, and a sibling on the sofa stays
 * there for the whole game. So we only do it before calibration and when the player is missing. Following one can catch
 * hold of the wrong person. Then the next try comes later and later.
 */
export class SearchPolicy {
  private seen = 0;
  private following = 0;
  private wait = SURE_S;

  /** Returns true when the next frame should be searched for everybody. `dt` in seconds. */
  next(player: 'none' | 'tracked' | 'missing', dt: number): boolean {
    if (player !== 'tracked') {
      if (this.following > 0) this.wait = this.following < FAILED_S ? Math.min(LONGEST_S, this.wait * 2) : SURE_S;
      this.seen = 0;
      this.following = 0;
      return true;
    }
    this.seen += dt;
    if (this.seen < this.wait) return true;
    this.following += dt;
    return false;
  }
}

/** Detection must fit into one frame of a 30 fps camera, with a little room to spare. */
const TOO_SLOW_MS = 28;

/** Decides whether the device needs the lighter pose model. */
export class ModelTuner {
  private readonly times = new Rolling(40);
  private warmUp = 10;
  private spent = 0;
  private finished = false;

  /** Feed the time of each detection. Returns true once, when the light model should take over. */
  add(ms: number): boolean {
    if (this.finished) return false;
    // The first ones are slow because shaders are compiled. A slow device must not wait half a minute for the verdict.
    if (this.warmUp > 0) {
      this.warmUp--;
      return false;
    }
    this.times.add(ms);
    this.spent += ms;
    const enough = this.times.count >= 40 || (this.times.count >= 8 && this.spent > 1500);
    if (!enough || this.times.percentile(50) < TOO_SLOW_MS) return false;
    this.finished = true;
    return true;
  }
}

/** Long enough to be steady, short enough to notice at once when something has changed. */
const NOW_MS = 1500;

/** How often something happens per second, right now. */
export class Pulse {
  private beats: number[] = [];

  beat(t: number): void {
    this.beats.push(t);
    while (this.beats.length > 4 && this.beats[0]! < t - NOW_MS) this.beats.shift();
  }

  /** Zero until there is enough to judge. Falls when nothing comes any more. */
  rate(now: number): number {
    if (this.beats.length < 4) return 0;
    const last = this.beats.at(-1)!;
    const rate = ((this.beats.length - 1) * 1000) / Math.max(1, last - this.beats[0]!);
    const waiting = now - last;
    return waiting > 500 ? Math.min(rate, 1000 / waiting) : rate;
  }
}

/** Which part of the time somebody is at work, right now. */
export class Workload {
  private jobs: { from: number; to: number }[] = [];
  private since: number | null = null;

  begin(t: number): void {
    this.since = t;
  }

  end(t: number): void {
    if (this.since !== null) this.jobs.push({ from: this.since, to: t });
    this.since = null;
    while (this.jobs.length > 0 && this.jobs[0]!.to < t - NOW_MS) this.jobs.shift();
  }

  share(now: number): number {
    const start = now - NOW_MS;
    const jobs = this.since === null ? this.jobs : [...this.jobs, { from: this.since, to: now }];
    return jobs.reduce((sum, { from, to }) => sum + Math.max(0, to - Math.max(from, start)), 0) / NOW_MS;
  }
}
