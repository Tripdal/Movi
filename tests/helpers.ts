import { bodyLandmarks, standing, WEBCAM, type BodyPose } from '../src/dev/syntheticBody';
import { Calibrator, type BodyProfile } from '../src/tracking/calibration';
import type { PlayerEvent, PlayerEventType } from '../src/tracking/playerInput';
import { PlayerTracker } from '../src/tracking/playerTracker';
import type { FrameExtras, PoseFrame, RawLandmark } from '../src/tracking/types';

/** Repeatable noise, so a failing test fails every time. */
export function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let r = Math.imul(a ^ (a >>> 15), 1 | a);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** Goes from 0 to 1 between `from` and `from + ramp`, stays, and is back at 0 at `to`. */
export const pulse = (t: number, from: number, to: number, ramp: number) =>
  smooth(from, from + ramp, t) * (1 - smooth(to - ramp, to, t));

/** Ballistic height of a jump that takes off at `at` and reaches `height` metres. */
export function jumpLift(t: number, at: number, height: number): number {
  const g = 9.81;
  const v = Math.sqrt(2 * g * height);
  const s = t - at;
  return s > 0 ? Math.max(0, v * s - (g * s * s) / 2) : 0;
}

export type Motion = (t: number) => Partial<BodyPose>;

export interface PlayOptions {
  height?: number;
  distance?: number;
  fps?: number;
  /** Jitter of each landmark, in image heights. 0.002 is about one pixel at 480p. */
  noise?: number;
  hideLegs?: boolean;
  extraPeople?: (t: number) => RawLandmark[][];
  hidePlayer?: (t: number) => boolean;
  extras?: (t: number, landmarks: RawLandmark[]) => FrameExtras | undefined;
  setup?: (tracker: PlayerTracker) => void;
  onState?: (t: number, tracker: PlayerTracker) => void;
}

export function makeFrame(pose: BodyPose, t: number, options: PlayOptions, rand: () => number): PoseFrame {
  const landmarks = bodyLandmarks(pose);
  const noise = options.noise ?? 0.002;
  landmarks.forEach((p, i) => {
    p.x += ((rand() + rand() + rand() - 1.5) * noise * 1.4) / WEBCAM.aspect;
    p.y += (rand() + rand() + rand() - 1.5) * noise * 1.4;
    if (options.hideLegs && i >= 25) p.visibility = 0.05;
  });
  const poses = options.hidePlayer?.(t / 1000) ? [] : [landmarks];
  const extras = options.extras?.(t / 1000, landmarks);
  return { t, aspect: WEBCAM.aspect, poses: [...poses, ...(options.extraPeople?.(t / 1000) ?? [])], ...(extras && { extras }) };
}

export function calibrate(options: PlayOptions = {}): BodyProfile {
  const calibrator = new Calibrator();
  const rand = random(7);
  const body = standing(options.height, options.distance);
  for (let t = 0; t < 15_000; t += 1000 / (options.fps ?? 30)) {
    const { profile } = calibrator.update(makeFrame(body, t, { ...options, extraPeople: undefined }, rand));
    if (profile) return profile;
  }
  throw new Error('Calibration did not finish within 15 seconds');
}

/** Calibrates a synthetic player, performs the motion and returns the events. Times are in seconds. */
export function play(seconds: number, motion: Motion, options: PlayOptions = {}) {
  const tracker = new PlayerTracker();
  tracker.setProfile(calibrate(options));
  options.setup?.(tracker);
  const events: PlayerEvent[] = [];
  tracker.onEvent((event) => events.push(event));
  const rand = random(42);
  const body = standing(options.height, options.distance);
  for (let t = 0; t <= seconds * 1000; t += 1000 / (options.fps ?? 30)) {
    const s = t / 1000;
    tracker.process(makeFrame({ ...body, ...motion(s) }, t, { ...options, hidePlayer: options.hidePlayer }, rand));
    options.onState?.(s, tracker);
  }
  const named = (type: PlayerEventType) => events.filter((e) => e.type === type);
  return { tracker, events, names: events.map((e) => e.type), named };
}

/** Running on the spot at `steps` steps per second with a bounce of `bounce` metres. */
export function running(t: number, steps: number, bounce: number): Partial<BodyPose> {
  const phase = t * steps * Math.PI;
  return {
    lift: Math.abs(Math.sin(phase)) * bounce,
    leftKneeUp: Math.max(0, Math.sin(phase)) * 0.7,
    rightKneeUp: Math.max(0, -Math.sin(phase)) * 0.7,
  };
}
