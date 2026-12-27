import { hsv, regions, type Pixels, type Spot } from './pixels';

export interface FoundLight {
  at: Spot;
  colour: string;
  confidence: number;
}

/** Shares of the torso length. */
export const LIGHT = { reach: 0.62, minBrightness: 236, contrast: 55, maxSize: 0.3 };

/**
 * A small, very bright spot close to the hand, clearly brighter than everything around it. White walls and windows are
 * bright as well, but large. `unit` is the torso length in pixels of this cut-out.
 */
export function findLight({ width, height, data }: Pixels, hand: Spot, unit: number): FoundLight | null {
  const bright = (i: number) => Math.max(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!);
  const light = (i: number) => (data[i * 4]! + data[i * 4 + 1]! + data[i * 4 + 2]!) / 3;
  let best: FoundLight | null = null;
  // A light is so bright that the camera shows it white in the middle.
  const glowing = regions(width, height, (i) => bright(i) >= LIGHT.minBrightness && light(i) >= 185);
  for (const region of glowing) {
    if (region.length < 3) continue;
    let [left, right, top, bottom, sx, sy] = [width, 0, height, 0, 0, 0];
    for (const i of region) {
      const [x, y] = [i % width, Math.floor(i / width)];
      [left, right, top, bottom] = [Math.min(left, x), Math.max(right, x), Math.min(top, y), Math.max(bottom, y)];
      sx += x;
      sy += y;
    }
    const [wide, high] = [right - left + 1, bottom - top + 1];
    if (Math.max(wide, high) > LIGHT.maxSize * unit + 2 || region.length < wide * high * 0.4) continue;
    const at = { x: sx / region.length + 0.5, y: sy / region.length + 0.5 };
    const distance = Math.hypot(at.x - hand.x, at.y - hand.y) / unit;
    if (distance > LIGHT.reach) continue;
    // The colour of a light shows in its glow, not in its white middle.
    const reach = Math.max(wide, high) / 2 + 3;
    let [around, count, r, g, b] = [0, 0, 0, 0, 0];
    for (let y = Math.max(0, Math.floor(at.y - reach * 2)); y < Math.min(height, at.y + reach * 2); y++) {
      for (let x = Math.max(0, Math.floor(at.x - reach * 2)); x < Math.min(width, at.x + reach * 2); x++) {
        const d = Math.hypot(x + 0.5 - at.x, y + 0.5 - at.y);
        const i = y * width + x;
        if (d > reach && d < reach * 2) {
          around += light(i);
          count++;
        } else if (d <= reach && light(i) < 215) {
          r += data[i * 4]!;
          g += data[i * 4 + 1]!;
          b += data[i * 4 + 2]!;
        }
      }
    }
    const inside = region.reduce((sum, i) => sum + light(i), 0) / region.length;
    const contrast = inside - (count > 0 ? around / count : 255);
    if (contrast < LIGHT.contrast) continue;
    const confidence = Math.min(1, contrast / 130) * (1 - 0.4 * (distance / LIGHT.reach));
    if (best && best.confidence >= confidence) continue;
    const [hue, saturation] = hsv(r, g, b);
    best = { at, confidence, colour: saturation < 0.22 ? '#ffffff' : `hsl(${Math.round(hue)} 90% 62%)` };
  }
  return best;
}
