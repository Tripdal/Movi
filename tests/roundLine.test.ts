import { expect, test } from 'vitest';
import { roundLine } from '../src/engine/roundLine';

const circle = (n: number) => Array.from({ length: n + 1 }, (_, i) => ({ x: Math.cos((i / n) * 2 * Math.PI) * 0.45, y: Math.sin((i / n) * 2 * Math.PI) * 0.45 }));
const middle = (points: { x: number; y: number }[]) => points.slice(1).map((p, i) => Math.hypot((p.x + points[i]!.x) / 2, (p.y + points[i]!.y) / 2));

test('a circle that the camera saw at only eight places still looks round', () => {
  const seen = circle(8);
  // Straight lines between the places cut the corners by 8 %.
  expect(Math.min(...middle(seen))).toBeLessThan(0.45 * 0.93);
  const line = roundLine(seen);
  // The first and the last part have a neighbour on one side only.
  const inner = middle(line).slice(12, -12);
  expect(Math.min(...inner)).toBeGreaterThan(0.45 * 0.97);
  expect(Math.max(...inner)).toBeLessThan(0.45 * 1.03);
});

test('it goes through every place that was seen, in order', () => {
  const seen = circle(8);
  const line = roundLine(seen);
  let k = -1;
  for (const p of seen) {
    const at = line.findIndex((q, i) => i > k && Math.hypot(p.x - q.x, p.y - q.y) < 1e-9);
    expect(at).toBeGreaterThan(k);
    k = at;
  }
});

test('a dense line stays as it is, a straight one stays straight, and short ones do no harm', () => {
  const dense = circle(60);
  expect(roundLine(dense)).toHaveLength(dense.length);
  for (const p of roundLine([{ x: 0, y: 0 }, { x: 0.3, y: 0 }, { x: 0.9, y: 0 }])) expect(p.y).toBeCloseTo(0, 9);
  expect(roundLine([])).toEqual([]);
  expect(roundLine([{ x: 1, y: 1 }])).toEqual([{ x: 1, y: 1 }]);
  for (const p of roundLine([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0.4, y: 0 }])) expect(Number.isFinite(p.x + p.y)).toBe(true);
});
