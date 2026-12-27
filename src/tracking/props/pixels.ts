/** A small cut-out of the camera picture, red green blue alpha. The same layout as `ImageData`. */
export interface Pixels {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

export interface Spot {
  x: number;
  y: number;
}

/** Hue in degrees, saturation and brightness 0 to 1. */
export function hsv(r: number, g: number, b: number): [hue: number, saturation: number, value: number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const span = max - min;
  if (span === 0) return [0, 0, max / 255];
  const hue = max === r ? ((g - b) / span) % 6 : max === g ? (b - r) / span + 2 : (r - g) / span + 4;
  return [(hue * 60 + 360) % 360, span / max, max / 255];
}

export const hueDistance = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/** Groups of touching pixels that pass a test. */
export function regions(width: number, height: number, passes: (index: number) => boolean): number[][] {
  const seen = new Uint8Array(width * height);
  const found: number[][] = [];
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || !passes(start)) continue;
    const region = [start];
    seen[start] = 1;
    for (let k = 0; k < region.length; k++) {
      const i = region[k]!;
      const x = i % width;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const j = i + dy * width + dx;
          if (x + dx < 0 || x + dx >= width || j < 0 || j >= seen.length || seen[j] || !passes(j)) continue;
          seen[j] = 1;
          region.push(j);
        }
      }
    }
    found.push(region);
  }
  return found;
}
