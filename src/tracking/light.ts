export type LightQuality = 'ok' | 'dark' | 'backlight';

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Judges a tiny copy of the camera image. The box marks the player, 0..1 in both directions. */
export function assessLight(rgba: Uint8ClampedArray, width: number, height: number, player: Box | null): LightQuality {
  const inside = { sum: 0, n: 0 };
  const outside = { sum: 0, n: 0 };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const luma = 0.299 * rgba[i]! + 0.587 * rgba[i + 1]! + 0.114 * rgba[i + 2]!;
      const u = (x + 0.5) / width;
      const v = (y + 0.5) / height;
      const isPlayer = player !== null && u >= player.x0 && u <= player.x1 && v >= player.y0 && v <= player.y1;
      const bucket = isPlayer ? inside : outside;
      bucket.sum += luma;
      bucket.n++;
    }
  }
  const average = (inside.sum + outside.sum) / Math.max(1, inside.n + outside.n);
  if (average < 45) return 'dark';
  if (inside.n === 0 || outside.n === 0) return 'ok';
  const person = inside.sum / inside.n;
  const background = outside.sum / outside.n;
  return person < 75 && background > person * 2.2 ? 'backlight' : 'ok';
}

/**
 * In dim light most webcams expose every picture for longer and quietly deliver half of what they promise. Quick hands are
 * then missed and blurred. Both numbers in pictures per second.
 */
export function slowCamera(real: number, promised: number): boolean {
  return real > 0 && real < 20 && real < promised * 0.75;
}
