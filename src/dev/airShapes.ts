/**
 * Imitates how a child draws in the air: crooked, stretched, with rounded corners, slowing down in the corners, sometimes
 * not closing the shape and sometimes going too far. Used by the keyboard player and the tests.
 */
export type P2 = [x: number, y: number];

const arc = (from: number, to: number, r0: number, r1: number, n = 48): P2[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / n;
    const r = r0 + ((r1 - r0) * i) / n;
    return [Math.cos(a) * r, Math.sin(a) * r];
  });

/** Ideal outlines, y pointing up, about 2 units large. Written apart from the templates of the recogniser on purpose. */
export const OUTLINES: Record<string, { line: P2[]; closed?: boolean }> = {
  circle: { line: arc(Math.PI / 2, Math.PI / 2 - Math.PI * 2, 1, 1), closed: true },
  triangle: { line: [[0, 1], [0.98, -0.75], [-0.98, -0.75], [0, 1]], closed: true },
  zigzag: { line: [[-0.85, 0.9], [0.85, 0.85], [-0.85, -0.85], [0.9, -0.9]] },
  spiral: { line: arc(Math.PI / 2, Math.PI / 2 - Math.PI * 4.6, 0.12, 1.05, 90) },
  vee: { line: [[-0.8, 0.95], [0.02, -0.95], [0.8, 0.95]] },
  caret: { line: [[-0.8, -0.95], [0, 0.95], [0.8, -0.95]] },
  eight: { line: Array.from({ length: 61 }, (_, i): P2 => {
    const a = (i / 60) * Math.PI * 2;
    return [1.15 * Math.sin(a), 0.62 * Math.sin(2 * a)];
  }), closed: true },
  square: { line: [[-0.9, 0.9], [0.9, 0.9], [0.9, -0.9], [-0.9, -0.9], [-0.9, 0.9]], closed: true },
  heart: { line: Array.from({ length: 61 }, (_, i): P2 => {
    const a = (i / 60) * Math.PI * 2;
    return [Math.sin(a) ** 3, 0.3 + (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 17 - 0.2];
  }), closed: true },
  snake: { line: [[0.62, 0.86], [0.1, 1.02], [-0.5, 0.82], [-0.6, 0.42], [-0.15, 0.1], [0.4, -0.16], [0.62, -0.55], [0.3, -0.95], [-0.25, -1.02], [-0.68, -0.8]] },
};

const between = (random: () => number, low: number, high: number) => low + random() * (high - low);

/** Evenly spaced points along a line. */
function resample(line: P2[], n: number): P2[] {
  const at = [0];
  for (let i = 1; i < line.length; i++) at.push(at[i - 1]! + Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]));
  const total = at.at(-1)!;
  let k = 1;
  return Array.from({ length: n }, (_, i) => {
    const d = (total * i) / (n - 1);
    while (k < line.length - 1 && at[k]! < d) k++;
    const share = (d - at[k - 1]!) / Math.max(1e-9, at[k]! - at[k - 1]!);
    const [a, b] = [line[k - 1]!, line[k]!];
    return [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share];
  });
}

export interface DrawnStroke {
  seconds: number;
  /** Position at a time, in units of half the size, around the middle of the shape. */
  at(t: number): P2;
}

/** `mess` 0 is a careful adult, 1 a typical child, 1.6 a wild four-year-old. */
export function drawInAir(shape: string, random: () => number, mess = 1, speed = 5.5, size = 0.45): DrawnStroke {
  const { line, closed } = OUTLINES[shape]!;
  let points = resample(line, 120);
  if (closed) {
    // Children start anywhere on a closed shape, and stop too early or too late.
    const shift = Math.floor(random() * 119 * Math.min(1, mess));
    const length = Math.round(119 * between(random, 1 - 0.09 * mess, 1 + 0.12 * mess));
    points = Array.from({ length: length + 1 }, (_, i) => points[(i + shift) % 119]!);
  }
  const reverse = shape !== 'zigzag' && shape !== 'snake' && random() < 0.4 * Math.min(1, mess);
  if (reverse) points.reverse();
  if (shape !== 'zigzag' && shape !== 'snake' && shape !== 'spiral' && !closed && random() < 0.1) points.reverse();
  if ((shape === 'circle' || shape === 'spiral') && random() < 0.5) points = points.map(([x, y]) => [-x, y]);

  const turn = between(random, -0.2, 0.2) * mess;
  const [sx, sy] = [1 + between(random, -0.22, 0.22) * mess, 1 + between(random, -0.22, 0.22) * mess];
  const skew = between(random, -0.15, 0.15) * mess;
  const waves = Array.from({ length: 4 }, () => ({
    a: between(random, -0.055, 0.055) * mess, b: between(random, -0.055, 0.055) * mess,
    f: between(random, 1, 5), p: random() * 6.28,
  }));
  points = points.map(([x, y], i) => {
    const s = i / points.length;
    let [u, v] = [(x + skew * y) * sx, y * sy];
    for (const w of waves) {
      u += w.a * Math.sin(w.f * s * 6.28 + w.p);
      v += w.b * Math.cos(w.f * s * 6.28 + w.p);
    }
    return [u * Math.cos(turn) - v * Math.sin(turn), u * Math.sin(turn) + v * Math.cos(turn)];
  });
  // A moving arm cannot make sharp corners.
  const round = Math.round(2 + 2.5 * mess);
  points = points.map((_, i) => {
    let [x, y, n] = [0, 0, 0];
    for (let k = Math.max(0, i - round); k <= Math.min(points.length - 1, i + round); k++) {
      x += points[k]![0];
      y += points[k]![1];
      n++;
    }
    return [x / n, y / n];
  });

  // Slower where the line bends, slow at both ends. `speed` in torso lengths per second.
  const times = [0];
  for (let i = 1; i < points.length; i++) {
    const [a, b, c] = [points[Math.max(0, i - 5)]!, points[i]!, points[Math.min(points.length - 1, i + 5)]!];
    const bend = Math.abs(Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])));
    const ends = Math.min(1, 0.35 + Math.min(i, points.length - i) / 14);
    const pace = (speed * ends) / (1 + 1.7 * Math.min(1.4, bend));
    times.push(times[i - 1]! + (Math.hypot(b[0] - points[i - 1]![0], b[1] - points[i - 1]![1]) * size) / pace);
  }
  const seconds = times.at(-1)!;
  return {
    seconds,
    at(t) {
      if (t <= 0) return points[0]!;
      if (t >= seconds) return points.at(-1)!;
      let k = 1;
      while (times[k]! < t) k++;
      const share = (t - times[k - 1]!) / Math.max(1e-9, times[k]! - times[k - 1]!);
      const [a, b] = [points[k - 1]!, points[k]!];
      return [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share];
    },
  };
}
