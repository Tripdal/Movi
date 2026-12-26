import { apparentSize, clamp, measure, SEEN, toImageSpace, type BodyMeasures, type BodyPoint } from './body';
import { LM, type PoseFrame } from './types';

/** What we know about the player's body. Lengths are in image heights, positions in mirrored image space. */
export interface BodyProfile {
  torso: number;
  shoulderWidth: number;
  /** Standing height. Estimated from the torso when the feet are out of the picture. */
  height: number;
  shoulderX: number;
  shoulderY: number;
  hipX: number;
  hipY: number;
  aspect: number;
}

export type CalibrationHint = 'noPerson' | 'closer' | 'back' | 'left' | 'right' | 'holdStill' | 'ready';

export interface CalibrationResult {
  hint: CalibrationHint;
  /** 0..1 while the player stands still in the outline. */
  progress: number;
  profile: BodyProfile | null;
}

const HOLD_S = 1.6;
/** In a small room the hips may never fit. After this long we go on with head and shoulders only. */
const ACCEPT_WITHOUT_HIPS_S = 6;

interface Sample extends BodyMeasures {
  t: number;
  height: number;
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

export class Calibrator {
  private samples: Sample[] = [];
  private lastT: number | null = null;
  private withoutHips = 0;

  update(frame: PoseFrame): CalibrationResult {
    const dt = this.lastT === null ? 0 : (frame.t - this.lastT) / 1000;
    this.lastT = frame.t;

    const person = this.choosePerson(frame);
    if (!person) return this.restart('noPerson');
    const { points, m } = person;

    const place = this.checkPlace(points, m, frame.aspect);
    if (place) return this.restart(place);
    if (!m.hipsSeen) {
      this.withoutHips += dt;
      if (this.withoutHips < ACCEPT_WITHOUT_HIPS_S) return this.restart('back');
    }

    this.samples.push({ ...m, t: frame.t, height: standingHeight(points, m) });
    this.dropRestlessSamples(m);
    const held = (frame.t - this.samples[0]!.t) / 1000;
    if (held < HOLD_S || this.samples.length < 8) {
      return { hint: 'holdStill', progress: clamp(held / HOLD_S, 0, 1), profile: null };
    }
    const of = (pick: (s: Sample) => number) => median(this.samples.map(pick));
    const profile: BodyProfile = {
      torso: of((s) => s.torso),
      shoulderWidth: of((s) => s.shoulderWidth),
      height: of((s) => s.height),
      shoulderX: of((s) => s.shoulder.x),
      shoulderY: of((s) => s.shoulder.y),
      hipX: of((s) => s.hip.x),
      hipY: of((s) => s.hip.y),
      aspect: frame.aspect,
    };
    return { hint: 'ready', progress: 1, profile };
  }

  /** The person closest to the outline in the middle. Bigger people win when two are equally close. */
  private choosePerson(frame: PoseFrame): { points: BodyPoint[]; m: BodyMeasures } | null {
    let best = null;
    let bestCost = Infinity;
    for (const pose of frame.poses) {
      const points = toImageSpace(pose, frame.aspect);
      const shouldersSeen = points[LM.leftShoulder]!.confidence > SEEN && points[LM.rightShoulder]!.confidence > SEEN;
      if (!shouldersSeen) continue;
      const m = measure(points);
      const cost = Math.abs(m.shoulder.x - frame.aspect / 2) - 0.3 * apparentSize(m);
      if (cost < bestCost) [best, bestCost] = [{ points, m }, cost];
    }
    return best;
  }

  private checkPlace(points: BodyPoint[], m: BodyMeasures, aspect: number): CalibrationHint | null {
    const size = apparentSize(m);
    // There must be room above the head for jumps and raised hands.
    if (size > 0.37 || points[LM.nose]!.y < 0.1) return 'back';
    if (size < 0.11) return 'closer';
    const offset = (m.shoulder.x - aspect / 2) / aspect;
    if (offset > 0.22) return 'left';
    if (offset < -0.22) return 'right';
    return null;
  }

  private restart(hint: CalibrationHint): CalibrationResult {
    this.samples = [];
    return { hint, progress: 0, profile: null };
  }

  /** Keeps only the recent stretch in which the player stood still. */
  private dropRestlessSamples(now: BodyMeasures): void {
    const limit = 0.12 * now.torso;
    for (let i = this.samples.length - 1; i >= 0; i--) {
      const { shoulder } = this.samples[i]!;
      if (Math.hypot(shoulder.x - now.shoulder.x, shoulder.y - now.shoulder.y) > limit) {
        this.samples.splice(0, i + 1);
        return;
      }
    }
  }
}

function standingHeight(points: BodyPoint[], m: BodyMeasures): number {
  const [la, ra] = [points[LM.leftAnkle]!, points[LM.rightAnkle]!];
  const feetSeen = la.confidence > SEEN && ra.confidence > SEEN;
  return feetSeen ? ((la.y + ra.y) / 2 - points[LM.nose]!.y) * 1.13 : m.torso / 0.3;
}

/** A profile from a single frame, for input that is known to stand perfectly still, such as the simulated body. */
export function instantProfile(frame: PoseFrame): BodyProfile {
  const points = toImageSpace(frame.poses[0]!, frame.aspect);
  const m = measure(points);
  return {
    torso: m.torso,
    shoulderWidth: m.shoulderWidth,
    height: standingHeight(points, m),
    shoulderX: m.shoulder.x,
    shoulderY: m.shoulder.y,
    hipX: m.hip.x,
    hipY: m.hip.y,
    aspect: frame.aspect,
  };
}
