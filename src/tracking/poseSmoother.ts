import type { BodyPoint } from './body';
import { OneEuro, type OneEuroTuning } from './oneEuro';
import { LANDMARK_COUNT } from './types';

const TORSO: OneEuroTuning = { minCutoff: 4, beta: 1.6 };
const HANDS: OneEuroTuning = { minCutoff: 5, beta: 2.5 };
const OTHER: OneEuroTuning = { minCutoff: 3.5, beta: 1.6 };

const tuningFor = (index: number) =>
  index >= 13 && index <= 22 ? HANDS : index === 11 || index === 12 || index === 23 || index === 24 ? TORSO : OTHER;

/** Below this the detector is only guessing. */
const MIN_CONFIDENCE = 0.35;
const PREDICT_S = 0.12;
const HOLD_S = 0.4;

interface Track {
  x: OneEuro;
  y: OneEuro;
  z: OneEuro;
  point: BodyPoint;
  /** Seconds since the landmark was last seen well. */
  missing: number;
}

/** Smooths every landmark and bridges short dropouts: predict briefly, then hold, then report it as lost. */
export class PoseSmoother {
  private tracks: Track[] = [];

  reset(): void {
    this.tracks = [];
  }

  /** `unit` is the torso length of the player. */
  next(points: BodyPoint[], dt: number, unit: number): BodyPoint[] {
    if (this.tracks.length === 0) {
      this.tracks = Array.from({ length: LANDMARK_COUNT }, (_, i) => {
        const tuning = tuningFor(i);
        return {
          x: new OneEuro(tuning),
          y: new OneEuro(tuning),
          // Depth from a single camera is the noisiest value, so it always gets extra smoothing.
          z: new OneEuro({ minCutoff: 3, beta: 1 }),
          point: { ...points[i]! },
          missing: points[i]!.confidence >= MIN_CONFIDENCE ? 0 : Infinity,
        };
      });
    }
    return this.tracks.map((track, i) => this.step(track, points[i]!, dt, unit));
  }

  private step(track: Track, input: BodyPoint, dt: number, unit: number): BodyPoint {
    if (input.confidence < MIN_CONFIDENCE) {
      track.missing += dt;
      if (track.missing <= PREDICT_S) {
        track.point.x += track.x.velocity * unit * dt * 0.6;
        track.point.y += track.y.velocity * unit * dt * 0.6;
      }
      if (track.missing > HOLD_S) return { ...input, confidence: 0 };
      return { ...track.point, confidence: SEEN_WHILE_HELD };
    }
    if (track.missing > HOLD_S) {
      track.x.reset();
      track.y.reset();
      track.z.reset();
    }
    track.missing = 0;
    track.point = {
      x: track.x.next(input.x, dt, unit),
      y: track.y.next(input.y, dt, unit),
      z: track.z.next(input.z, dt, unit),
      confidence: input.confidence,
    };
    return { ...track.point };
  }
}

const SEEN_WHILE_HELD = 0.51;
