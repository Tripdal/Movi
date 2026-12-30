import type { BodyProfile } from './calibration';
import { PlayerTracker } from './playerTracker';
import { CameraPoseSource } from './cameraSource';
import { Pulse, Rolling, SearchPolicy } from './timing';
import type { PoseFrame, PoseSource } from './types';

/** A slow computer may need half a second for a frame, so this is well above that. */
const SILENCE_MS = 2000;

/** One running source together with the tracker it feeds. Lives from camera setup until the game is left. */
export class TrackingSession {
  readonly tracker = new PlayerTracker();
  /** From the moment the camera took the picture until the game knew about it, in ms. */
  readonly latency = new Rolling(90);
  private readonly pulse = new Pulse();
  private readonly search = new SearchPolicy();
  /** Camera frames understood so far. */
  answers = 0;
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
        source.everybody = this.search.next(sight, Math.min(dt, 0.2));
        source.focus = source.everybody ? null : this.tracker.focus;
        source.measuring = sight !== 'none';
      }
      if (source.kind !== 'recording') this.latency.add(now - frame.t);
      this.pulse.beat(now);
      this.answers++;
      this.lastArrival = now;
      this.taps.forEach((tap) => tap(frame));
    };
  }

  /** Listen to raw frames. For calibration, the recorder and the debug overlay, not for games. */
  onRawFrame(tap: (frame: PoseFrame) => void): () => void {
    this.taps.add(tap);
    return () => this.taps.delete(tap);
  }

  /** Processed camera frames per second, right now. Falls when frames stop arriving. */
  get fps(): number {
    return this.pulse.rate(performance.now());
  }

  /** How the detector copes. Null without a camera, or while there is nothing to judge yet. */
  get load(): { fps: number; busy: number } | null {
    const { source, fps } = this;
    return source instanceof CameraPoseSource && fps > 0 ? { fps, busy: source.workload.share(performance.now()) } : null;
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
