/** The land goes round: after this many metres everything repeats and the hero is moved back without anybody noticing. */
export const LOOP = 240;
/** Metres of land that are repeated behind the end, so the way ahead never stops. */
export const AHEAD = 125;
/** Metres between two lanes. */
export const LANE = 1.2;
export const TURN = (2 * Math.PI) / LOOP;

export const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
/** Soft waves that fit into the loop. `f` = how often per loop. */
export const wave = (x: number, z: number, f = 5) => Math.sin(x * 0.19 + z * TURN * f) * 0.5 + Math.sin(x * 0.08 - z * TURN * (f + 2) + 2) * 0.5;

/** The path runs towards negative z, winds gently and goes up and down a little. It is the same in every land. */
export const roadX = (z: number): number => 1.9 * Math.sin(z * TURN * 3) + 0.8 * Math.sin(z * TURN * 5 + 1);
export const roadY = (z: number): number => 0.75 * Math.sin(z * TURN * 4 + 0.6);
/** Turns a thing so that it stands across the path. */
export const roadTurn = (z: number): number => Math.atan2(roadX(z) - roadX(z - 1), 1);
/** Metres from the middle of the path, negative on the left. */
export const offRoad = (x: number, z: number): number => x - roadX(z);

const HALF = 2.35;
export const pathShare = (x: number, z: number) => smooth(HALF + 0.55, HALF - 0.35, Math.abs(offRoad(x, z)) + 0.16 * wave(x * 7, z, 60));

/** A share of 0 to 1 around one place of the loop. */
export const near = (z: number, at: number, wide: number) => {
  const d = Math.abs((((-z - at) % LOOP) + LOOP * 1.5) % LOOP - LOOP / 2);
  return smooth(wide, wide * 0.5, d);
};

/** Small bumps next to the path and a trodden middle. */
const trodden = (x: number, z: number, off: number) => 0.05 * wave(x * 5, z, 40) * smooth(2.6, 4, off) - 0.06 * smooth(3, 2, off);

export type Height = (x: number, z: number) => number;

const hills = (low: number, rise: number, wild: number, from = 4.5): Height => (x, z) => {
  const off = Math.abs(offRoad(x, z));
  return roadY(z) * smooth(40, 6, off) + smooth(from, 26, off) * (low + rise + wild * wave(x, z)) + trodden(x, z, off);
};

/** Halls and narrow parts of the cave. */
export const hall = (z: number) => Math.max(near(z, 48, 26), near(z, 128, 30), near(z, 202, 24));
export const caveWide = (z: number) => 5.7 + 7 * hall(z);
export const caveHigh = (z: number) => 5 + 4.6 * hall(z);

const CRATERS = Array.from({ length: 26 }, (_, i) => {
  const side = i % 2 ? 1 : -1;
  const spin = Math.sin(i * 12.9898) * 43758.5453;
  const r = spin - Math.floor(spin);
  return { z: -(i * (LOOP / 26) + r * 5), off: side * (8 + r * 22), size: 2 + ((r * 7) % 1) * 3.4 };
});

export const HEIGHTS = {
  meadow: hills(0, 1.5, 2.4),
  snow: hills(0.4, 2.2, 3.1),
  candy: ((x, z) => {
    const off = Math.abs(offRoad(x, z));
    return roadY(z) * smooth(40, 6, off) + smooth(4.2, 15, off) * (1.1 + 1.3 * Math.sin(x * 0.42) * Math.sin(z * TURN * 16 + x * 0.1) + 1.7 * wave(x, z, 6)) + trodden(x, z, off);
  }) as Height,
  night: hills(-0.1, 1.2, 1.9),
  /** The sea is on the left, dunes are on the right. */
  beach: ((x, z) => {
    const s = offRoad(x, z);
    const off = Math.abs(s);
    const base = roadY(z) * 0.35 * smooth(30, 5, off);
    return s < 0 ? base - smooth(3.4, 15, off + 0.9 * wave(x, z, 9)) * 3.2 + trodden(x, z, off) : base + smooth(4.5, 20, off) * (1.7 + 1.7 * wave(x * 1.6, z, 9)) + trodden(x, z, off);
  }) as Height,
  mine: ((x, z) => {
    const off = Math.abs(offRoad(x, z));
    return roadY(z) * 0.6 + smooth(caveWide(z) - 2.4, caveWide(z) + 1.5, off) * 1.9 + 0.3 * wave(x * 4, z, 33) * smooth(3, 5, off) + trodden(x, z, off);
  }) as Height,
  /** Walls in steps, with gaps through which the far land can be seen. */
  canyon: ((x, z) => {
    const s = offRoad(x, z);
    const off = Math.abs(s);
    const open = smooth(-0.15, 0.5, Math.sin(z * TURN * 4 + (s > 0 ? 0.4 : 2.6)) + 0.35);
    const edge = 8.2 + 2.2 * wave(0, z, 13 + (s > 0 ? 3 : 0)) + 1.1 * Math.sin(z * TURN * 34 + s);
    const step = (from: number, high: number) => smooth(edge + from, edge + from + 1.5, off) * high;
    return roadY(z) * smooth(40, 6, off) + smooth(4.5, 9, off) * (0.35 + 0.25 * wave(x * 3, z, 21)) + open * (step(0, 3.1) + step(3.6, 2.9) + step(8.4, 3.4)) + trodden(x, z, off);
  }) as Height,
  /** One long flat roof above the lanes of a town. */
  roofs: ((x, z) => {
    const off = Math.abs(offRoad(x, z));
    return roadY(z) * 0.55 - smooth(3.45, 4.05, off) * 9.5;
  }) as Height,
  /** A bank of cloud above a sea of clouds. */
  sky: ((x, z) => {
    const off = Math.abs(offRoad(x, z));
    const edge = 3.7 + 0.45 * Math.sin(z * TURN * 47) + 0.3 * Math.sin(z * TURN * 83 + (x > 0 ? 1 : 3));
    return roadY(z) * 0.8 * smooth(20, 6, off) - smooth(edge, edge + 4.2, off) * 5.4 + smooth(edge + 3, 18, off) * 1.8 * (wave(x * 2.2, z, 14) + 0.5 * Math.sin(x * 0.7) * Math.sin(z * TURN * 27));
  }) as Height,
  lava: ((x, z) => {
    const off = Math.abs(offRoad(x, z));
    const isles = smooth(0.12, 0.55, wave(x * 1.7, z, 9));
    return roadY(z) * 0.3 * smooth(16, 5, off) - smooth(3.3, 6.2, off + 0.7 * wave(x * 3, z, 31)) * 1.7 + isles * smooth(7, 11, off) * (2.6 + 1.6 * wave(x, z, 11)) + smooth(26, 46, off) * 4 + trodden(x, z, off);
  }) as Height,
  moon: ((x, z) => {
    const off = Math.abs(offRoad(x, z));
    let y = roadY(z) * smooth(40, 6, off) + smooth(4.5, 24, off) * (0.6 + 1.5 * wave(x, z, 6)) + trodden(x, z, off);
    for (const c of CRATERS) {
      const dz = ((((z - c.z) % LOOP) + LOOP * 1.5) % LOOP) - LOOP / 2;
      const d = Math.hypot(x - roadX(c.z) - c.off, dz) / c.size;
      if (d < 1.7) y += c.size * (0.17 * Math.exp(-((d - 1) ** 2) * 14) - 0.24 * smooth(0.95, 0.35, d));
    }
    return y;
  }) as Height,
} as const;
