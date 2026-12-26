export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualitySettings {
  level: QualityLevel;
  /** Upper limit for the resolution, in screen pixels per CSS pixel. */
  pixelRatio: number;
  shadowMapSize: number;
  shadowBlur: number;
  antialias: boolean;
}

export const QUALITY: Record<QualityLevel, QualitySettings> = {
  low: { level: 'low', pixelRatio: 0.85, shadowMapSize: 512, shadowBlur: 1, antialias: true },
  medium: { level: 'medium', pixelRatio: 1.25, shadowMapSize: 1024, shadowBlur: 2.5, antialias: true },
  high: { level: 'high', pixelRatio: 2, shadowMapSize: 2048, shadowBlur: 4, antialias: true },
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
