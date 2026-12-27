import type { Point, ShapeTemplate } from './recogniser';

const corners = (...xy: [number, number][]): Point[] => xy.map(([x, y]) => ({ x, y }));
const turning = (turns: number, inner: number, n = 64): Point[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = Math.PI / 2 - (i / n) * turns * 2 * Math.PI;
    const r = inner + ((1 - inner) * i) / n;
    return { x: Math.cos(a) * r, y: Math.sin(a) * r };
  });

const shape = (id: string, points: Point[], closed = false, round = false): ShapeTemplate => ({ id, points, closed, round });

/** Every shape a game can use. y points up. New spells need one line here. */
export const TEMPLATES: ShapeTemplate[] = [
  // Closed too early, just right and too late.
  ...[0.88, 1, 1.12].map((turns) => shape('circle', turning(turns, 1), false, true)),
  shape('triangle', corners([0, 1], [1, -0.75], [-1, -0.75], [0, 1]), true),
  shape('zigzag', corners([-1, 1], [1, 1], [-1, -1], [1, -1])),
  ...[1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.5].map((turns) => shape('spiral', turning(turns, 0.12, 32 * turns), false, true)),
  shape('vee', corners([-0.8, 1], [0, -1], [0.8, 1])),
  shape('caret', corners([-0.8, -1], [0, 1], [0.8, -1])),
  shape('eight', Array.from({ length: 65 }, (_, i) => {
    const a = (i / 64) * Math.PI * 2;
    return { x: 1.15 * Math.sin(a), y: 0.6 * Math.sin(2 * a) };
  }), true),
  shape('square', corners([-1, 1], [1, 1], [1, -1], [-1, -1], [-1, 1]), true),
  shape('heart', corners([0, 0.45], [0.22, 0.85], [0.55, 1], [0.88, 0.8], [0.98, 0.4], [0.75, -0.1], [0, -1], [-0.75, -0.1], [-0.98, 0.4], [-0.88, 0.8], [-0.55, 1], [-0.22, 0.85], [0, 0.45]), true),
  // The same heart as a quick arm draws it: softer everywhere.
  shape('heart', corners([0, 0.62], [0.3, 0.88], [0.62, 0.9], [0.86, 0.62], [0.85, 0.2], [0.55, -0.35], [0.14, -0.86], [-0.14, -0.86], [-0.55, -0.35], [-0.85, 0.2], [-0.86, 0.62], [-0.62, 0.9], [-0.3, 0.88], [0, 0.62]), true),
  shape('snake', corners([0.65, 0.8], [0.3, 1], [-0.25, 0.98], [-0.62, 0.68], [-0.5, 0.3], [0, 0.03], [0.5, -0.28], [0.65, -0.65], [0.3, -0.96], [-0.25, -1], [-0.65, -0.78])),
];

/** The perfect line of a shape, from -1 to 1, for showing it to the player. */
export const shapeLine = (id: string): Point[] => {
  const all = TEMPLATES.filter((s) => s.id === id);
  return all[id === 'spiral' ? 4 : id === 'circle' ? 1 : 0]?.points ?? [];
};
