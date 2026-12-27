import { hsv, hueDistance, regions, type Pixels, type Spot } from './pixels';

export interface FoundBlade {
  hilt: Spot;
  tip: Spot;
  hue: number;
  /** Falls with motion blur. Below about 0.5 the direction of the forearm is the better guess. */
  confidence: number;
}

/** Lengths as shares of the torso length. */
export const BLADE = { hue: 20, saturation: 0.5, brightness: 0.42, minLength: 0.4, near: 0.42, minRatio: 4.2 };

/**
 * A long thin region of one strong colour that begins at the hand. `hue` is the colour that was learned while the sword
 * was held still, or null to look for any strong colour.
 */
export function findBlade(picture: Pixels, wrist: Spot, unit: number, hue: number | null): FoundBlade | null {
  const { width, height, data } = picture;
  const size = width * height;
  const hues = new Float32Array(size).fill(-1);
  for (let i = 0; i < size; i++) {
    const [h, s, v] = hsv(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!);
    if (s >= BLADE.saturation && v >= BLADE.brightness) hues[i] = h;
  }
  if (hue !== null) return shapeOf(picture, hues, wrist, unit, hue);
  // Try the strongest colours one after the other. Walls and clothes fail because they are not long and thin.
  const bins = new Float32Array(24);
  for (const h of hues) if (h >= 0) bins[Math.floor(h / 15) % 24]!++;
  const order = [...bins.keys()].filter((k) => bins[k]! > 12).sort((a, b) => bins[b]! - bins[a]!).slice(0, 5);
  let best: FoundBlade | null = null;
  for (const k of order) {
    const blade = shapeOf(picture, hues, wrist, unit, k * 15 + 7.5);
    if (blade && blade.confidence > (best?.confidence ?? 0)) best = blade;
  }
  return best;
}

function shapeOf({ width, height }: Pixels, hues: Float32Array, wrist: Spot, unit: number, hue: number): FoundBlade | null {
  let best: FoundBlade | null = null;
  for (const region of regions(width, height, (i) => hues[i]! >= 0 && hueDistance(hues[i]!, hue) < BLADE.hue)) {
    if (region.length < unit * 0.6) continue;
    let [mx, my] = [0, 0];
    for (const i of region) {
      mx += i % width;
      my += Math.floor(i / width);
    }
    [mx, my] = [mx / region.length, my / region.length];
    let [xx, yy, xy] = [0, 0, 0];
    for (const i of region) {
      const [x, y] = [(i % width) - mx, Math.floor(i / width) - my];
      xx += x * x;
      yy += y * y;
      xy += x * y;
    }
    const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    let [low, high] = [Infinity, -Infinity];
    let [hx, hy, spread] = [0, 0, 0];
    for (const i of region) {
      const [x, y] = [(i % width) - mx, Math.floor(i / width) - my];
      const along = x * c + y * s;
      [low, high] = [Math.min(low, along), Math.max(high, along)];
      spread += (y * c - x * s) ** 2;
      hx += Math.cos((hues[i]! * Math.PI) / 180);
      hy += Math.sin((hues[i]! * Math.PI) / 180);
    }
    const length = high - low;
    const thick = Math.sqrt(spread / region.length) * 3.46 + 0.5;
    const ratio = length / thick;
    if (length < BLADE.minLength * unit || ratio < BLADE.minRatio) continue;
    const ends = [low, high].map((d) => ({ x: mx + c * d + 0.5, y: my + s * d + 0.5 }));
    const far = (p: Spot) => Math.hypot(p.x - wrist.x, p.y - wrist.y);
    const [hilt, tip] = far(ends[0]!) < far(ends[1]!) ? [ends[0]!, ends[1]!] : [ends[1]!, ends[0]!];
    if (far(hilt) > BLADE.near * unit) continue;
    const confidence = Math.min(1, (ratio - BLADE.minRatio) / 4 + 0.35) * Math.min(1, length / (unit * 0.6)) * (1 - 0.3 * (far(hilt) / (BLADE.near * unit)));
    if (!best || confidence > best.confidence) best = { hilt, tip, hue: ((Math.atan2(hy, hx) * 180) / Math.PI + 360) % 360, confidence };
  }
  return best;
}
