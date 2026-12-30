import type { Strip } from './types';

/** More pixels do not help: the detector scales the player to 256 pixels anyway. */
const WIDTH = 640;

/**
 * Prepares a camera picture for the detector: small, and with everything beside the player covered. The detector follows
 * only one person and must not catch hold of somebody else. The picture stays on the graphics card all the time.
 */
export class Feed {
  private readonly canvas = new OffscreenCanvas(WIDTH, 360);
  private readonly context = this.canvas.getContext('2d', { alpha: false })!;

  prepare(picture: CanvasImageSource, width: number, height: number, focus: Strip | null): OffscreenCanvas {
    const { canvas, context } = this;
    const w = Math.min(WIDTH, width);
    const h = Math.round((w * height) / width);
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    context.drawImage(picture, 0, 0, w, h);
    if (focus) {
      context.fillStyle = '#777';
      if (focus.from > 0) context.fillRect(0, 0, focus.from * w, h);
      if (focus.to < 1) context.fillRect(focus.to * w, 0, w - focus.to * w, h);
    }
    return canvas;
  }
}
