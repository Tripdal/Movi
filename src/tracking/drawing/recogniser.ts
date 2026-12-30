import { TEMPLATES } from './templates';

/**
 * Finds out which shape a line in the air looks like. Knows nothing about cameras or games.
 *
 * Related to the "$1" and "Protractor" recognisers: both lines become 40 evenly spaced points of the same size, are turned
 * towards each other a little and compared point by point. The order of the points is known here, which tells shapes apart
 * better than comparing loose points. Directions of the line and the number of full turns count as well.
 */
export interface Point {
  x: number;
  y: number;
}

export interface ShapeTemplate {
  id: string;
  points: Point[];
  /** May start anywhere on its outline. */
  closed: boolean;
  /** Looks the same however it is turned. */
  round: boolean;
}

export interface Match {
  /** Null when nothing is similar enough. */
  shape: string | null;
  /** 0 to 1. Falls when the drawing is unclear and when two shapes are about equally similar. */
  confidence: number;
  /** Similarity to every candidate, best first. For the test screen. */
  scores: { shape: string; score: number }[];
}

export const RECOGNISER = {
  minScore: 0.52,
  minConfidence: 0.3,
  /** Drawings may be tilted by this much, in radians. */
  turn: 0.42,
  /** How far a wide or flat drawing is pulled back to normal proportions. */
  stretch: 1.45,
};

/** Trying the line without its first and last parts. */
const TRIM = { step: 0.055, starts: 7, ends: 3, cost: 0.021 };

const N = 40;
const STARTS = 20;
/** Weight of corners against smooth bends. Keeps rounded squares and triangles apart from circles. */
const CORNERS = 0.35;

/** 40 points, centred, about the same size. Flat arrays keep the comparison fast. */
interface Shape {
  x: Float64Array;
  y: Float64Array;
  /** Direction of the line at each point. */
  dx: Float64Array;
  dy: Float64Array;
  turns: number;
  /** How much the distance from the middle changes: 0 for a circle, more with corners. */
  uneven: number;
  /** How much the bending is gathered in corners: 0 for a circle. */
  corners: number;
  round: boolean;
}

function normalise(line: Point[], round = false): Shape | null {
  let total = 0;
  for (let i = 1; i < line.length; i++) total += Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.y - line[i - 1]!.y);
  if (total < 1e-6) return null;
  const x = new Float64Array(N);
  const y = new Float64Array(N);
  let [k, before] = [1, 0];
  let step = Math.hypot(line[1]!.x - line[0]!.x, line[1]!.y - line[0]!.y);
  for (let i = 0; i < N; i++) {
    const want = (total * i) / (N - 1);
    while (k < line.length - 1 && before + step < want) {
      before += step;
      k++;
      step = Math.hypot(line[k]!.x - line[k - 1]!.x, line[k]!.y - line[k - 1]!.y);
    }
    const share = step > 0 ? Math.min(1, (want - before) / step) : 0;
    x[i] = line[k - 1]!.x + (line[k]!.x - line[k - 1]!.x) * share;
    y[i] = line[k - 1]!.y + (line[k]!.y - line[k - 1]!.y) * share;
  }
  const mean = (a: Float64Array) => a.reduce((sum, v) => sum + v, 0) / N;
  const [mx, my] = [mean(x), mean(y)];
  let [wide, high] = [0, 0];
  for (let i = 0; i < N; i++) {
    x[i]! -= mx;
    y[i]! -= my;
    wide += x[i]! ** 2;
    high += y[i]! ** 2;
  }
  [wide, high] = [Math.sqrt(wide / N), Math.sqrt(high / N)];
  const size = Math.sqrt((wide * wide + high * high) / 2);
  const limit = (v: number) => Math.min(RECOGNISER.stretch, Math.max(1 / RECOGNISER.stretch, v));
  const [sx, sy] = [limit(size / Math.max(wide, 1e-9)) / size, limit(size / Math.max(high, 1e-9)) / size];
  for (let i = 0; i < N; i++) {
    x[i]! *= sx;
    y[i]! *= sy;
  }
  return withDirections(x, y, round);
}

function withDirections(x: Float64Array, y: Float64Array, round: boolean): Shape {
  const dx = new Float64Array(N);
  const dy = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const [a, b] = [Math.max(0, i - 1), Math.min(N - 1, i + 1)];
    const length = Math.hypot(x[b]! - x[a]!, y[b]! - y[a]!) || 1;
    dx[i] = (x[b]! - x[a]!) / length;
    dy[i] = (y[b]! - y[a]!) / length;
  }
  let turn = 0;
  for (let i = 1; i < N; i++) turn += Math.atan2(dx[i - 1]! * dy[i]! - dy[i - 1]! * dx[i]!, dx[i - 1]! * dx[i]! + dy[i - 1]! * dy[i]!);
  // Bending over a few points at a time, so that a shaking hand does not look like corners.
  let [bend, bends] = [0, 0];
  for (let i = 2; i < N - 2; i++) {
    const t = Math.abs(Math.atan2(dx[i - 2]! * dy[i + 2]! - dy[i - 2]! * dx[i + 2]!, dx[i - 2]! * dx[i + 2]! + dy[i - 2]! * dy[i + 2]!));
    bend += t;
    bends += t * t;
  }
  bend /= N - 4;
  const corners = Math.min(1.2, Math.sqrt(Math.max(0, bends / (N - 4) - bend * bend)) / Math.max(bend, 0.1));
  let [sum, squares] = [0, 0];
  for (let i = 0; i < N; i++) {
    const r = Math.hypot(x[i]!, y[i]!);
    sum += r;
    squares += r * r;
  }
  const uneven = Math.sqrt(Math.max(0, squares / N - (sum / N) ** 2)) / (sum / N);
  return { x, y, dx, dy, turns: Math.abs(turn) / (2 * Math.PI), uneven, corners, round };
}

/** Every way to draw each shape, prepared once. */
const variants = new Map<string, Shape[]>();
for (const { id, points, closed, round } of TEMPLATES) {
  const ways = [points, [...points].reverse()];
  if (round) ways.push(...ways.map((way) => way.map((p) => ({ x: -p.x, y: p.y }))));
  const list = variants.get(id) ?? [];
  for (const way of ways) {
    if (!closed) {
      list.push(normalise(way, round)!);
      continue;
    }
    const even = normalise(way)!;
    const outline = Array.from({ length: N - 1 }, (_, i) => ({ x: even.x[i]!, y: even.y[i]! }));
    for (let s = 0; s < STARTS; s++) {
      const shift = Math.round((s / STARTS) * (N - 1));
      list.push(normalise(Array.from({ length: N }, (_, i) => outline[(i + shift) % (N - 1)]!))!);
    }
  }
  variants.set(id, list);
}

/** 0 for the same line, about 1 for something else. Gives up early when it cannot be better than `limit`. */
function difference(a: Shape, b: Shape, limit: number): number {
  const character = Math.min(0.5, Math.abs(a.turns - b.turns) * 0.3) + Math.abs(a.uneven - b.uneven) * 1.1 + Math.abs(a.corners - b.corners) * CORNERS;
  if (character >= limit) return limit;
  // The best small rotation has a closed formula.
  let [dot, cross] = [0, 0];
  for (let i = 0; i < N; i++) {
    dot += a.x[i]! * b.x[i]! + a.y[i]! * b.y[i]!;
    cross += a.x[i]! * b.y[i]! - a.y[i]! * b.x[i]!;
  }
  const wanted = Math.atan2(cross, dot);
  const turn = b.round ? wanted : Math.min(RECOGNISER.turn, Math.max(-RECOGNISER.turn, wanted));
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  let [far, off] = [0, 0];
  for (let i = 0; i < N; i++) {
    const u = a.x[i]! * c - a.y[i]! * s - b.x[i]!;
    const v = a.x[i]! * s + a.y[i]! * c - b.y[i]!;
    far += Math.sqrt(u * u + v * v);
    off += 1 - ((a.dx[i]! * c - a.dy[i]! * s) * b.dx[i]! + (a.dx[i]! * s + a.dy[i]! * c) * b.dy[i]!);
  }
  return (far / N) * 0.72 + (off / N) * 0.55 + character + (b.round ? 0 : Math.abs(turn) * 0.12);
}

function compare(line: Shape, candidates: readonly string[], into: Map<string, number>, cost: number): void {
  for (const id of candidates) {
    let best = into.get(id) ?? Infinity;
    for (const variant of variants.get(id) ?? []) best = Math.min(best, difference(line, variant, best - cost) + cost);
    into.set(id, best);
  }
}

/**
 * `trim` also tries the line without its beginning or end, where the hand was only on its way. `cost` makes a line less
 * likely from the start, for example because a part had to be left out.
 */
export function recognise(line: Point[], candidates: readonly string[], trim = true, cost = 0): Match {
  const whole = line.length >= 2 ? normalise(line) : null;
  if (!whole) return { shape: null, confidence: 0, scores: [] };
  const best = new Map<string, number>();
  compare(whole, candidates, best, cost);
  if (trim) {
    // Shares of the way, not of the points, because a slow beginning has many points.
    const way = [0];
    for (let i = 1; i < line.length; i++) way.push(way[i - 1]! + Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.y - line[i - 1]!.y));
    const total = way.at(-1)!;
    for (let start = 0; start <= TRIM.starts; start++) {
      const from = way.findIndex((d) => d >= total * start * TRIM.step);
      for (let end = 0; end <= TRIM.ends; end++) {
        if (start + end === 0) continue;
        const to = way.findLastIndex((d) => d <= total * (1 - end * TRIM.step)) + 1;
        const part = to - from >= 6 ? normalise(line.slice(from, to)) : null;
        if (part) compare(part, candidates, best, cost + (start + end) * TRIM.cost);
      }
    }
  }
  const scores = [...best].map(([shape, d]) => ({ shape, score: Math.max(0, 1 - d) })).sort((a, b) => b.score - a.score);
  const [first, second] = scores;
  if (!first) return { shape: null, confidence: 0, scores };
  const clear = Math.min(1, (first.score - RECOGNISER.minScore + 0.08) / 0.32);
  const ahead = second ? Math.min(1, (first.score - second.score) / 0.16) : 1;
  const confidence = Math.max(0, clear) * (0.35 + 0.65 * ahead);
  const sure = first.score >= RECOGNISER.minScore && confidence >= RECOGNISER.minConfidence;
  return { shape: sure ? first.shape : null, confidence, scores };
}
