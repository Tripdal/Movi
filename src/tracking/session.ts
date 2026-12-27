import type { BodyProfile } from './calibration';
import { PlayerTracker } from './playerTracker';
import { CameraPoseSource } from './cameraSource';
import { Rolling, SearchPolicy } from './timing';
import type { PoseFrame, PoseSource } from './types';

/** A slow computer may need half a second for a frame, so this is well above that. */
const SILENCE_MS = 2000;

/** One running source together with the tracker it feeds. Lives from camera setup until the game is left. */
export class TrackingSession {
  readonly tracker = new PlayerTracker();
  /** From the moment the camera took the picture until the game knew about it, in ms. */
  readonly latency = new Rolling(90);
  private readonly intervals = new Rolling(45);
  private readonly search = new SearchPolicy();
  private lastArrival: number | null = null;
  private taps = new Set<(frame: PoseFrame) => void>();

  constructor(readonly source: PoseSource) {
    source.onFrame = (frame) => {
      this.tracker.process(frame);
      source.wishes = this.tracker.wishes;
      const now = performance.now();
      if (source instanceof CameraPoseSource) {
        const { sight } = this.tracker;
        const dt = this.lastArrival === null ? 0 : (now - this.lastArrival) / 1000;
        source.everybody = this.search.next(frame.poses.length, sight, Math.min(dt, 0.2));
        source.measuring = sight !== 'none';
      }
      if (source.kind !== 'recording') this.latency.add(now - frame.t);
      if (this.lastArrival !== null) this.intervals.add(now - this.lastArrival);
      this.lastArrival = now;
      this.taps.forEach((tap) => tap(frame));
    };
  }

  /** Listen to raw frames. For calibration, the recorder and the debug overlay, not for games. */
  onRawFrame(tap: (frame: PoseFrame) => void): () => void {
    this.taps.add(tap);
    return () => this.taps.delete(tap);
  }

  /** Processed camera frames per second. Falls when frames stop arriving. */
  get fps(): number {
    if (this.lastArrival === null || this.intervals.count < 5) return 0;
    const waiting = performance.now() - this.lastArrival;
    return 1000 / Math.max(this.intervals.mean, waiting > 500 ? waiting : 0);
  }

  /** Call regularly while playing. Notices when the camera has gone quiet without telling anybody. */
  checkAlive(): void {
    if (this.source.kind !== 'camera' || this.lastArrival === null) return;
    const now = performance.now();
    if (now - this.lastArrival > SILENCE_MS) this.tracker.interrupt(now);
  }

  usePlayer(profile: BodyProfile): void {
    this.tracker.setProfile(profile);
  }

  start(): Promise<void> {
    return this.source.start();
  }

  stop(): void {
    this.source.onFrame = null;
    this.source.stop();
    this.taps.clear();
  }
}
