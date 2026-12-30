import type { Spot } from './smoothPoint';

/** Longest straight piece, in torso lengths. */
const PIECE = 0.05;

/**
 * Draws a hand's way as a curve through the places where the camera saw it. A quick circle is seen at eight to fifteen
 * places only, and straight lines between them look like a square. For the eye only: spells are judged by what was seen.
 */
export function roundLine(seen: readonly Spot[]): Spot[] {
  const line: Spot[] = seen.slice(0, 1).map(({ x, y }) => ({ x, y }));
  for (let i = 1; i < seen.length; i++) {
    const [a, b] = [seen[i - 1]!, seen[i]!];
    const [before, after] = [seen[i - 2] ?? a, seen[i + 1] ?? b];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.min(12, Math.ceil(length / PIECE));
    const slope = (p: Spot, q: Spot): Spot => {
      const span = Math.hypot(q.x - p.x, q.y - p.y);
      // Never steeper than the way itself, or a sharp corner would get a loop.
      const k = span > 0 ? Math.min(0.5, length / span) : 0;
      return { x: (q.x - p.x) * k, y: (q.y - p.y) * k };
    };
    const [start, end] = [slope(before, b), slope(a, after)];
    for (let n = 1; n < steps; n++) {
      const t = n / steps;
      const [h1, h2, h3, h4] = [2 * t ** 3 - 3 * t ** 2 + 1, t ** 3 - 2 * t ** 2 + t, 3 * t ** 2 - 2 * t ** 3, t ** 3 - t ** 2];
      line.push({ x: h1 * a.x + h2 * start.x + h3 * b.x + h4 * end.x, y: h1 * a.y + h2 * start.y + h3 * b.y + h4 * end.y });
    }
    line.push({ x: b.x, y: b.y });
  }
  return line;
}
