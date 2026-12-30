export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualitySettings {
  level: QualityLevel;
  /** Upper limit for the resolution, in screen pixels per CSS pixel. */
  pixelRatio: number;
  /** Upper limit for the whole picture. A 4K television would otherwise cost four times as much on every level. */
  maxPixels: number;
  shadowMapSize: number;
  shadowBlur: number;
  antialias: boolean;
  /** Soft glow around bright things. */
  glow: boolean;
  /** Dark corners where things touch, worked out from the picture. */
  corners: boolean;
  /** Share of the plants and of the particles that are drawn. */
  plants: number;
  particles: number;
}

export const QUALITY: Record<QualityLevel, QualitySettings> = {
  low: { level: 'low', pixelRatio: 0.85, maxPixels: 1.3e6, shadowMapSize: 1024, shadowBlur: 1.5, antialias: true, glow: false, corners: false, plants: 0.22, particles: 0.5 },
  medium: { level: 'medium', pixelRatio: 1.25, maxPixels: 2.1e6, shadowMapSize: 1024, shadowBlur: 2.5, antialias: true, glow: true, corners: false, plants: 0.65, particles: 0.8 },
  high: { level: 'high', pixelRatio: 2, maxPixels: 3.7e6, shadowMapSize: 2048, shadowBlur: 3.5, antialias: true, glow: true, corners: true, plants: 1, particles: 1 },
};

/** Screen pixels per CSS pixel for a picture of this size. */
export const pixelRatio = (quality: QualitySettings, width: number, height: number, device: number): number =>
  Math.min(device, quality.pixelRatio, Math.sqrt(quality.maxPixels / Math.max(1, width * height)));

/** How the pose detection is doing. It uses the same graphics card as the game. */
export interface TrackingLoad {
  /** Camera pictures understood per second. */
  fps: number;
  /** Part of the time the detector is at work, 0 to 1. A free detector that sees few pictures has a slow camera. */
  busy: number;
}

/**
 * What the game gives up, one after the other: beauty, then sharpness, then the number of pictures per second. The last
 * one takes turns: one picture, then one pose. A graphics card has no idea that the pose is the more urgent of the two.
 */
const STEPS: { level: QualityLevel; sharpness: number; turns: boolean }[] = [
  { level: 'high', sharpness: 1, turns: false },
  { level: 'medium', sharpness: 1, turns: false },
  { level: 'low', sharpness: 1, turns: false },
  { level: 'low', sharpness: 0.7, turns: false },
  { level: 'low', sharpness: 0.7, turns: true },
];
const LOWEST = STEPS.findIndex((s) => s.level === 'low');

const WINDOW_MS = 2000;
/** The first moments of a scene or a level are always slow, and the tracking speed needs a moment to follow. */
const SETTLE_MS = 1300;
const SLOW_FRAME_MS = 21;
const SLOW_TRACKING_FPS = 24;
/** Below this the game cannot be played, so there is no time to try every step. */
const HELPLESS_TRACKING_FPS = 12;
const BUSY = 0.7;
const HICCUP_MS = 500;
/** Without a pose the game goes on after this time. */
const LONGEST_WAIT_MS = 100;

/** Gives up graphics when the picture or the tracking gets slow. Tracking matters more than beauty. */
export class QualityController {
  /** How much has been given up so far. The next game starts here. */
  step: number;
  private elapsed = 0;
  private frames = 0;
  private trackingSum = 0;
  private busySum = 0;
  private settle = SETTLE_MS;
  private hiccup = false;
  /** The look chosen by hand stays, but the tracking still gets its turn. */
  private polite = false;

  constructor(
    level: QualityLevel,
    private readonly automatic = true,
    step = 0,
  ) {
    this.step = Math.max(step, STEPS.findIndex((s) => s.level === level));
  }

  get level(): QualityLevel {
    return STEPS[this.step]!.level;
  }

  get settings(): QualitySettings {
    const { level, sharpness } = STEPS[this.step]!;
    const { pixelRatio, maxPixels } = QUALITY[level];
    return { ...QUALITY[level], pixelRatio: pixelRatio * sharpness, maxPixels: maxPixels * sharpness ** 2 };
  }

  /** Drawing and pose detection take turns. */
  get turns(): boolean {
    return this.polite || STEPS[this.step]!.turns;
  }

  /** `waited`: ms since the last picture, `newPose`: the detector has answered since then. */
  mayDraw(waited: number, newPose: boolean): boolean {
    return !this.turns || newPose || waited >= LONGEST_WAIT_MS;
  }

  /** There is nothing left to give up. */
  get exhausted(): boolean {
    return this.turns;
  }

  /** Never better than now: what has been given up for the tracking stays given up. */
  startWith(level: QualityLevel): void {
    this.step = Math.max(this.step, STEPS.findIndex((s) => s.level === level));
  }

  /** Call once per frame. `tracking` is null without a camera. Returns true when `settings` have changed. */
  frame(frameMs: number, tracking: TrackingLoad | null): boolean {
    if (this.exhausted) return false;
    // One long pause is a hidden tab. One after the other means that the computer cannot keep up.
    const pause = frameMs > HICCUP_MS && !this.hiccup;
    this.hiccup = frameMs > HICCUP_MS;
    if (pause) return false;
    if (this.settle > 0) {
      this.settle -= frameMs;
      return false;
    }
    this.elapsed += frameMs;
    this.frames++;
    this.trackingSum += tracking?.fps ?? 60;
    this.busySum += tracking?.busy ?? 0;
    if (this.elapsed < WINDOW_MS) return false;
    const picture = this.elapsed / this.frames;
    const fps = this.trackingSum / this.frames;
    const starved = fps < SLOW_TRACKING_FPS && this.busySum / this.frames > BUSY;
    this.elapsed = this.frames = this.trackingSum = this.busySum = 0;
    if (!starved && picture <= SLOW_FRAME_MS) return false;
    if (!this.automatic) {
      if (starved) this.polite = true;
      return false;
    }
    let next = this.step + 1;
    if (starved && fps < HELPLESS_TRACKING_FPS) next = Math.max(next, LOWEST + 1);
    // Fewer pictures do not make a slow picture faster. They only help the tracking.
    if (STEPS[next]!.turns && !starved) return false;
    this.step = next;
    this.settle = SETTLE_MS;
    return true;
  }
}

/** A picture may take this long. The other half of the 16 ms belongs to the tracking, which uses the same graphics card. */
const COMFORTABLE_MS = 8;
/** So slow that the level in the middle would not help either. */
const HOPELESS_MS = 60;

/** Finds the best level that runs smoothly. `draw` draws one real picture on a level and returns the time in ms. */
export function benchmark(best: QualityLevel, draw: (level: QualityLevel) => number): QualityLevel {
  for (const level of (['high', 'medium'] as const).slice(best === 'high' ? 0 : best === 'medium' ? 1 : 2)) {
    // The first picture prepares textures and shaders and says nothing about the speed.
    draw(level);
    const times: number[] = [];
    while (times.length < 3) {
      times.push(draw(level));
      if (times[0]! > HOPELESS_MS) return 'low';
    }
    if (times.sort((a, b) => a - b)[1]! <= COMFORTABLE_MS) return level;
  }
  return 'low';
}
