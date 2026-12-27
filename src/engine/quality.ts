export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualitySettings {
  level: QualityLevel;
  /** Upper limit for the resolution, in screen pixels per CSS pixel. */
  pixelRatio: number;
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
  low: { level: 'low', pixelRatio: 0.85, shadowMapSize: 1024, shadowBlur: 1.5, antialias: true, glow: false, corners: false, plants: 0.22, particles: 0.5 },
  medium: { level: 'medium', pixelRatio: 1.25, shadowMapSize: 1024, shadowBlur: 2.5, antialias: true, glow: true, corners: false, plants: 0.65, particles: 0.8 },
  high: { level: 'high', pixelRatio: 2, shadowMapSize: 2048, shadowBlur: 3.5, antialias: true, glow: true, corners: true, plants: 1, particles: 1 },
};

const WINDOW_MS = 2500;
const SLOW_FRAME_MS = 21;
const SLOW_TRACKING_FPS = 24;

/** Lowers the graphics quality when the picture or the tracking gets slow. Tracking matters more than beauty. */
export class QualityController {
  private elapsed = 0;
  private frames = 0;
  private trackingSum = 0;
  /** The first moments of a scene are always slow: textures and shaders are being prepared. */
  private settle = 800;

  constructor(
    public level: QualityLevel,
    private readonly automatic = true,
  ) {}

  /** Call once per frame. Returns true when the level has changed. */
  frame(frameMs: number, trackingFps: number | null): boolean {
    if (!this.automatic || this.level === 'low' || frameMs > 500) return false;
    if (this.settle > 0) {
      this.settle -= frameMs;
      return false;
    }
    this.elapsed += frameMs;
    this.frames++;
    this.trackingSum += trackingFps ?? 60;
    if (this.elapsed < WINDOW_MS) return false;
    const slow = this.elapsed / this.frames > SLOW_FRAME_MS || this.trackingSum / this.frames < SLOW_TRACKING_FPS;
    this.elapsed = 0;
    this.frames = 0;
    this.trackingSum = 0;
    if (!slow) return false;
    this.level = this.level === 'high' ? 'medium' : 'low';
    this.settle = 800;
    return true;
  }
}

/** A picture may take this long. The rest of the 16 ms belongs to the browser and the tracking. */
const COMFORTABLE_MS = 12.5;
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
