import type { Burst } from '../../../engine/fx/particles';
import { GRADES, type Grade } from '../../../engine/grade';
import type { LiquidColours } from '../../../engine/liquid';
import { SUNNY, type Atmosphere } from '../../../engine/look';
import type { LevelId } from '../rules/levels';
import { caveHigh, caveWide, hall, HEIGHTS, offRoad, smooth, TURN, wave, type Height } from './terrain';

type Source = 'land' | 'nature' | 'sunny';

/** Many things that stand as they like. */
export interface Rule {
  parts: string[];
  from?: Source;
  count: number;
  /** Metres from the middle of the path, and how much they prefer to be close. */
  off: [number, number];
  close?: number;
  size: [number, number];
  /** Free space around, for the size 1. Things without it may touch. */
  room?: number;
  sink?: number;
  side?: -1 | 1;
  /** Height above the ground 0, for things that float or hang. */
  y?: (x: number, z: number, random: () => number) => number;
  /** `road`: the front looks to the path. */
  turn?: 'road' | 'free';
  ok?: (x: number, z: number) => boolean;
}
/** Things in a line along the path. */
export interface Row {
  part: string;
  from?: Source;
  every: number;
  /** Metres from the middle. 0 = across the path. */
  off: number;
  size?: number;
  sides?: (-1 | 1)[];
  y?: (z: number) => number;
  ok?: (z: number, side: number) => boolean;
}
/** One large thing with its own draw calls. */
export interface Stand {
  part: string;
  z: number;
  off: number;
  y?: number;
  turn?: number;
  size?: number;
  room?: number;
}
/** Far away: it travels with the hero. */
export interface Far {
  part: string;
  at: [number, number, number];
  size: number;
  turn?: number;
  /** Moves slowly up and down, or turns. */
  floats?: number;
  spins?: number;
}
export interface Drift {
  /** Per second. */
  rate: number;
  what: (Omit<Burst, 'at' | 'count' | 'push'> & { push?: [number, number, number] })[];
  high?: [number, number];
}

export interface Land {
  /** Needs a lamp: for the raised hand and for the face at the finish. */
  dark?: boolean;
  model: string | null;
  air: Atmosphere;
  grade: Grade;
  y: Height;
  ground: {
    base: string; baseNormal: string; path: string; pathNormal: string; wild: string;
    scale: { base: number; path: number; wild: number };
    tint?: string; pathTint?: string; wildTint?: string;
    share: Height;
    /** Where the path is, when it is not the usual one. */
    way?: Height;
    cliffs?: boolean; bend?: boolean; cells?: number; half?: number;
  };
  horizon: { distance: number; height: number; colour: string; foot: string; trees?: boolean }[];
  liquid?: { kind: 'water' | 'lava'; colours: LiquidColours; level: number; x: number[] };
  cave?: { tint: string };
  stars?: { count: number; colours: string[] };
  grass?: { count: number; blade: number; root: string; tip: [string, string]; tall: Height };
  scatter: Rule[];
  rows: Row[];
  stands: Stand[];
  far: Far[];
  drift: Drift;
  /** Colour of the dust under the shoes. */
  dust: string;
  /** Light of materials that shine by themselves. */
  shine?: number;
}

const air = (sky: string, turn: number, sun: Atmosphere['sun'], ambient: number, haze: Atmosphere['haze']): Atmosphere => ({ sky: `sky-${sky}`, skyTurn: turn, sun, ambient, haze });
const wild = (from: number, to: number, share: number): Height => (x, z) => share * smooth(from, to, Math.abs(offRoad(x, z))) * (0.5 + 0.6 * wave(x * 2, z, 11));
const lines = (...parts: [number, number, number][]) => parts.flatMap(([a, b, step]) => Array.from({ length: Math.round((b - a) / step) }, (_, i) => a + i * step)).concat(parts.at(-1)![1]);
const dust: Drift['what'][number] = { sprite: 'dust', light: false, colour: '#fffbe6', size: 0.07, grow: 1, life: 3.5, speed: 0.15, push: [0.3, 0.1, 0], drag: 0.1, swirl: 0.5, alpha: 0.85 };

export const LANDS: Record<LevelId, Land> = {
  /** Its fields, orchard and hamlet are planted in `meadow.ts`. */
  meadow: {
    model: null, air: SUNNY, grade: GRADES.day, y: HEIGHTS.meadow,
    ground: { base: 'meadow', baseNormal: 'meadow_n', path: 'sand', pathNormal: 'sand_n', wild: 'grass', scale: { base: 3.2, path: 4.8, wild: 3 }, tint: '#fffdf4', pathTint: '#fffdf4', wildTint: '#fffdf4', share: wild(9, 22, 0.55) },
    horizon: [
      { distance: 168, height: 30, colour: '#9fd0e6', foot: '#cdeaf3' },
      { distance: 140, height: 19, colour: '#8fcbb8', foot: '#c4e8d9' },
      { distance: 116, height: 11, colour: '#79bd8a', foot: '#a9dba8', trees: true },
    ],
    grass: { count: 5200, blade: 0.2, root: '#4f9040', tip: ['#86c64c', '#c6e070'], tall: (x, z) => smooth(2.4, 6, Math.abs(offRoad(x, z))) * 0.55 + 0.6 + 0.25 * wave(x * 6, z, 45) },
    scatter: [], rows: [], stands: [], far: [], drift: { rate: 6, what: [] }, dust: '#fff0cf',
  },

  beach: {
    model: 'land-beach', grade: GRADES.day, y: HEIGHTS.beach,
    air: air('beach', 0, { from: [-5, 9, 4], colour: '#fff0cc', power: 3.9 }, 1.05, { colour: '#cdeff7', towardsSun: '#f4fdff', near: 26, far: 135, height: 14 }),
    ground: { base: 'sand', baseNormal: 'sand_n', path: 'sand', pathNormal: 'sand_n', wild: 'meadow', scale: { base: 5.2, path: 3.6, wild: 3.2 }, tint: '#fdf3e4', pathTint: '#f4e2c4', wildTint: '#e6ecb0', share: (x, z) => (offRoad(x, z) > 0 ? wild(8, 17, 0.95)(x, z) : 0) },
    horizon: [{ distance: 168, height: 13, colour: '#a6d9e6', foot: '#d3f0f5' }, { distance: 150, height: 6, colour: '#8fd0c4', foot: '#c8ece8' }],
    liquid: { kind: 'water', colours: { deep: '#1596b8', shallow: '#6fe0d2', bright: '#ffffff' }, level: -0.62, x: lines([-170, -50, 20], [-50, -18, 4], [-18, -3, 0.75]) },
    grass: { count: 1500, blade: 0.42, root: '#a8a45c', tip: ['#c8cf7c', '#e6e2a4'], tall: (x, z) => (offRoad(x, z) > 4.6 ? 0.3 + 0.75 * wave(x * 4, z, 37) + 0.5 * smooth(6, 12, offRoad(x, z)) : -1) },
    scatter: [
      { parts: ['palm-a', 'palm-b'], count: 120, off: [5.2, 30], close: 1.4, size: [0.85, 1.35], room: 1.7, side: 1 },
      { parts: ['palm-b', 'palm-a'], count: 9, off: [4.4, 5.4], size: [0.8, 1], room: 1.7, side: -1 },
      { parts: ['parasol-a', 'parasol-b'], count: 26, off: [4.6, 8], size: [0.9, 1.05], room: 1.9 },
      { parts: ['ball', 'shell', 'starfish', 'starfish', 'shell'], count: 130, off: [2.9, 6.5], size: [0.9, 1.7], room: 0.35, sink: 0.01 },
      { parts: ['board-a', 'board-b'], count: 22, off: [3.7, 6], size: [0.95, 1.1], room: 0.7, side: 1, turn: 'road' },
      { parts: ['stone-a', 'stone-b'], count: 60, off: [6.5, 24], size: [0.6, 1.8], room: 1.2, sink: 0.2, side: -1 },
      { parts: ['stone-a'], count: 14, off: [5, 20], size: [0.6, 1.1], room: 1.2, sink: 0.2, side: 1 },
      { parts: ['boat'], count: 9, off: [22, 60], size: [1.3, 2.2], side: -1, y: () => -0.75 },
    ],
    rows: [],
    stands: [
      { part: 'hut-a', z: -38, off: 7.6, room: 3 }, { part: 'hut-b', z: -42.5, off: 7.9, room: 3 }, { part: 'hut-a', z: -47, off: 7.7, room: 3 },
      { part: 'boat', z: -92, off: -6.4, y: -0.4, turn: 0.9, size: 1.15, room: 3 }, { part: 'hut-b', z: -150, off: 7.5, room: 3 }, { part: 'hut-a', z: -154.5, off: 7.9, room: 3 }, { part: 'boat', z: -205, off: 6.8, turn: 2.6, room: 3 },
    ],
    far: [], drift: { rate: 4, what: [dust, { sprite: 'feather', light: false, colour: '#ffffff', size: 0.16, life: 4, speed: 0.3, push: [0.8, -0.2, 0.2], swirl: 1.1, spin: 1.5, alpha: 0.9 }] }, dust: '#ffeec6',
  },

  snow: {
    model: 'land-snow', grade: GRADES.cold, y: HEIGHTS.snow,
    air: air('snow', 0, { from: [-6, 7.5, 4], colour: '#fff0da', power: 3.3 }, 0.92, { colour: '#dbe8f7', towardsSun: '#ffffff', near: 20, far: 110, height: 16 }),
    ground: { base: 'snow', baseNormal: 'snow_n', path: 'snow', pathNormal: 'snow_n', wild: 'snow', scale: { base: 6, path: 3, wild: 7 }, tint: '#f4f8ff', pathTint: '#bcd3ee', wildTint: '#e2ecfb', share: wild(9, 22, 0.55) },
    horizon: [
      { distance: 168, height: 46, colour: '#bdd3ee', foot: '#e6f0fb' },
      { distance: 142, height: 24, colour: '#a9c6e4', foot: '#dfecf9' },
      { distance: 118, height: 12, colour: '#8fb3cf', foot: '#d2e4f4', trees: true },
    ],
    scatter: [
      { parts: ['pine-a', 'pine-b', 'pine-a'], count: 620, off: [5.6, 38], close: 1.25, size: [0.8, 1.75], room: 1.35, sink: 0.1 },
      { parts: ['stone-a', 'ice-a', 'drift'], count: 130, off: [4.1, 14], close: 1.4, size: [0.7, 1.4], room: 0.9, sink: 0.12 },
    ],
    rows: [{ part: 'lamp', every: 15, off: 3.5, size: 1.15 }],
    stands: [
      { part: 'cabin', z: -34, off: 8.6, room: 3.6 }, { part: 'cabin', z: -108, off: -8.8, size: 1.1, room: 3.8 }, { part: 'cabin', z: -116, off: 9.4, room: 3.6 }, { part: 'cabin', z: -190, off: 8.4, size: 1.1, room: 3.8 },
    ],
    far: [], drift: { rate: 34, high: [0.4, 5.5], what: [{ sprite: 'dust', light: false, colour: '#ffffff', size: 0.085, grow: 1, life: 4, speed: 0.25, push: [0.5, -0.75, 0.2], swirl: 0.8, alpha: 0.95 }] }, dust: '#ffffff',
  },

  candy: {
    model: 'land-candy', grade: GRADES.sweet, y: HEIGHTS.candy,
    air: air('candy', 0, { from: [-5, 9, 5], colour: '#fff0e0', power: 3.5 }, 1.02, { colour: '#fbdcec', towardsSun: '#fff6ee', near: 22, far: 125, height: 14 }),
    ground: { base: 'icing', baseNormal: 'snow_n', path: 'biscuit', pathNormal: 'sand_n', wild: 'icing', scale: { base: 7, path: 3.4, wild: 8 }, tint: '#fab6d2', pathTint: '#eee0d4', wildTint: '#8fe6c8', share: (x, z) => 0.95 * smooth(0.0, 0.5, wave(x * 1.5, z, 9)) * smooth(4, 7, Math.abs(offRoad(x, z))) },
    horizon: [
      { distance: 168, height: 34, colour: '#e6b8e6', foot: '#fbdcf0' },
      { distance: 142, height: 21, colour: '#f3a9cd', foot: '#ffd9e8' },
      { distance: 118, height: 12, colour: '#a8e0d2', foot: '#dff6ea' },
    ],
    scatter: [
      { parts: ['lolly-a', 'lolly-b', 'scoops-a', 'scoops-b', 'lolly-a'], count: 330, off: [5.8, 36], close: 1.2, size: [0.8, 1.6], room: 1.8, sink: 0.05, turn: 'road' },
      { parts: ['drop-a', 'drop-b', 'drop-c', 'drop-d'], count: 420, off: [2.95, 13], close: 1.7, size: [0.5, 1.5], room: 0.4, sink: 0.08 },
      { parts: ['donut'], count: 26, off: [4.6, 12], size: [0.8, 1.6], room: 1.2, sink: 0.25, turn: 'road' },
    ],
    rows: [{ part: 'cane', every: 4.6154, off: 3.15, size: 0.82, ok: (z, side) => Math.sin(z * TURN * 7 + side) > -0.35 }],
    stands: [
      { part: 'cupcake-a', z: -30, off: 8.2, size: 1.1, room: 3 }, { part: 'cupcake-b', z: -40, off: -8.4, size: 1.2, room: 3 }, { part: 'cupcake-b', z: -112, off: 8.6, size: 1.25, room: 3 }, { part: 'cupcake-a', z: -121, off: -8, room: 3 }, { part: 'cupcake-a', z: -196, off: -8.6, size: 1.3, room: 3 },
    ],
    far: [], drift: { rate: 9, what: [{ sprite: 'petal', light: false, colour: ['#ff8fb8', '#8fe0c8', '#ffe07a', '#b79cf0', '#8ad4f5'], size: 0.09, grow: 1, life: 3.5, speed: 0.25, push: [0.4, -0.45, 0.1], spin: 4, swirl: 0.8 }] }, dust: '#ffe9d2',
  },

  night: {
    model: 'land-night', dark: true, grade: GRADES.night, y: HEIGHTS.night, shine: 1.35,
    air: air('night', 0, { from: [5, 8, 4], colour: '#a9c8ff', power: 1.7 }, 0.92, { colour: '#24506e', towardsSun: '#4f86a8', near: 13, far: 78, height: 10 }),
    ground: { base: 'moss', baseNormal: 'grass_n', path: 'nightpath', pathNormal: 'forest_n', wild: 'forest', scale: { base: 3.2, path: 3.6, wild: 3.4 }, tint: '#ffffff', pathTint: '#f2ecff', wildTint: '#9aa6d8', share: wild(6, 15, 0.8) },
    horizon: [
      { distance: 160, height: 28, colour: '#2a5878', foot: '#3a6f8e' },
      { distance: 128, height: 19, colour: '#1f4a68', foot: '#2f6482', trees: true },
      { distance: 104, height: 13, colour: '#183d58', foot: '#285a76', trees: true },
    ],
    stars: { count: 420, colours: ['#ffffff', '#cfe4ff', '#ffeec0', '#bff0e6'] },
    grass: { count: 3400, blade: 0.24, root: '#1c4c50', tip: ['#3a8a78', '#74c8a4'], tall: (x, z) => smooth(2.4, 6, Math.abs(offRoad(x, z))) * 0.5 + 0.55 + 0.3 * wave(x * 6, z, 45) },
    scatter: [
      { parts: ['tree-a', 'tree-b'], count: 520, off: [6.2, 36], close: 1.2, size: [0.95, 1.7], room: 1.7, sink: 0.05 },
      { parts: ['shroom-a', 'shroom-b'], count: 150, off: [4.3, 17], close: 1.5, size: [0.6, 1.5], room: 1.2, sink: 0.05 },
      { parts: ['shroom-c', 'glowflower', 'glowflower', 'fern'], count: 520, off: [2.95, 10], close: 1.6, size: [0.8, 1.7], room: 0.35, sink: 0.02 },
    ],
    rows: [{ part: 'lamp', every: 20, off: 3.4, size: 1.1, sides: [1] }],
    stands: [], far: [],
    drift: { rate: 13, high: [0.3, 2.8], what: [{ sprite: 'glow', colour: ['#e6ff9a', '#baffd8', '#fff2a0'], size: 0.17, grow: 1, life: 3.4, speed: 0.35, push: [0, 0.1, 0], swirl: 1.4, drag: 0.3, alpha: 0.95 }] }, dust: '#8fb8c8',
  },

  mine: {
    model: 'land-mine', dark: true, grade: GRADES.night, y: HEIGHTS.mine, shine: 1.2,
    air: air('cave', 0, { from: [-4, 9, 5], colour: '#ffdcb8', power: 2.1 }, 1.55, { colour: '#4a3f86', towardsSun: '#6a58a8', near: 12, far: 88, height: 60 }),
    ground: { base: 'cave', baseNormal: 'dirt_n', path: 'cave', pathNormal: 'dirt_n', wild: 'caverock', scale: { base: 3.6, path: 2.9, wild: 4 }, tint: '#ffffff', pathTint: '#ffdfc0', wildTint: '#ffffff', share: (x, z) => smooth(caveWide(z) - 3, caveWide(z) - 1, Math.abs(offRoad(x, z))), half: 16 },
    horizon: [], cave: { tint: '#ffffff' },
    scatter: [
      { parts: ['gem-a', 'gem-b', 'gem-c'], count: 420, off: [3.4, 12], close: 1.1, size: [0.7, 1.5], room: 0.75, sink: 0.05, ok: (x, z) => Math.abs(offRoad(x, z)) < caveWide(z) - 0.6 },
      { parts: ['gem-a', 'gem-b'], count: 90, off: [6, 12], size: [1.8, 3.4], room: 0.6, sink: 0.05, ok: (x, z) => hall(z) > 0.4 && Math.abs(offRoad(x, z)) < caveWide(z) - 1 },
      { parts: ['spike-a', 'stone-a', 'stone-a'], count: 260, off: [3.7, 12], size: [0.6, 1.3], room: 0.9, sink: 0.12, ok: (x, z) => Math.abs(offRoad(x, z)) < caveWide(z) - 0.4 },
      { parts: ['spike-top', 'gem-top', 'spike-top'], count: 300, off: [0, 10], size: [0.7, 1.9], room: 0.8, y: (x, z) => caveHigh(z) * 0.95 * Math.sqrt(Math.max(0, 1 - (offRoad(x, z) / caveWide(z)) ** 2)), ok: (x, z) => Math.abs(offRoad(x, z)) < caveWide(z) * 0.8 },
      { parts: ['tub'], count: 14, off: [4, 5.2], size: [1, 1.1], room: 1.2, turn: 'road' },
    ],
    rows: [
      { part: 'frame', every: 12, off: 0, size: 1.12, ok: (z) => hall(z) < 0.25 },
      { part: 'lamp', every: 9.6, off: 3.3, size: 1.1, ok: (z) => hall(z) > 0.2 },
      { part: 'rail', every: 4.138, off: 2.75, sides: [1], size: 1, ok: (z) => hall(z) > 0.05 },
    ],
    stands: [], far: [],
    drift: { rate: 8, high: [0.4, 4], what: [{ sprite: 'spark', colour: ['#a8f0ff', '#ffb8f0', '#c8b0ff'], size: 0.16, grow: 1, life: 2.6, speed: 0.15, push: [0, 0.12, 0], swirl: 0.5, alpha: 0.9 }, { ...dust, colour: '#b8a4e8', alpha: 0.5 }] }, dust: '#b8a4d8',
  },

  canyon: {
    model: 'land-canyon', grade: GRADES.warm, y: HEIGHTS.canyon,
    air: air('canyon', 0, { from: [-6, 7.5, 4], colour: '#ffe0b0', power: 4 }, 0.98, { colour: '#f3dcc4', towardsSun: '#fff2dc', near: 26, far: 135, height: 22 }),
    ground: { base: 'redsand', baseNormal: 'sand_n', path: 'sand', pathNormal: 'sand_n', wild: 'redrock', scale: { base: 4.8, path: 4, wild: 6 }, tint: '#e2dcd6', pathTint: '#eee4da', wildTint: '#dcd4d0', share: (x, z) => 0.5 * smooth(8, 14, Math.abs(offRoad(x, z))) * (0.4 + wave(x * 2, z, 11)), cliffs: true, cells: 24 },
    horizon: [
      { distance: 168, height: 38, colour: '#e6b088', foot: '#f8dcb8' },
      { distance: 142, height: 24, colour: '#d99468', foot: '#f4cfa4' },
      { distance: 120, height: 13, colour: '#cc7c50', foot: '#eebd90' },
    ],
    grass: { count: 700, blade: 0.4, root: '#a88448', tip: ['#d8b860', '#f0dc94'], tall: (x, z) => (Math.abs(offRoad(x, z)) > 3.1 ? 0.1 + 0.9 * wave(x * 5, z, 39) : -1) },
    scatter: [
      { parts: ['mesa-c', 'mesa-a', 'mesa-b'], count: 46, off: [22, 44], size: [0.9, 1.7], room: 3.2, sink: 0.3 },
      { parts: ['cactus-a', 'cactus-b', 'cactus-a'], count: 130, off: [4.2, 9], size: [0.75, 1.45], room: 0.9, sink: 0.05 },
      { parts: ['stone-a'], count: 170, off: [3.7, 24], close: 1.4, size: [0.45, 1.6], room: 0.8, sink: 0.15 },
      { parts: ['grass', 'weed', 'grass', 'grass'], count: 240, off: [3.1, 9], close: 1.3, size: [0.6, 1.1], room: 0.5, sink: 0.02 },
    ],
    rows: [],
    stands: [{ part: 'arch', z: -58, off: 0, room: 5, size: 1.15 }, { part: 'arch', z: -172, off: 0, room: 5, size: 1.05, turn: Math.PI }],
    far: [], drift: { rate: 6, what: [{ ...dust, colour: '#ffe2b4' }] }, dust: '#f3cb98',
  },

  roofs: {
    model: 'land-roofs', grade: GRADES.warm, y: HEIGHTS.roofs, shine: 1.25,
    air: air('roofs', 0, { from: [-7, 6, -3], colour: '#ffc48a', power: 3.6 }, 1.12, { colour: '#dc9aa4', towardsSun: '#ffd49c', near: 16, far: 92, height: 12 }),
    ground: { base: 'cobble', baseNormal: 'cobble_n', path: 'rooftile', pathNormal: 'rooftile_n', wild: 'plaster', scale: { base: 3.6, path: 3.1, wild: 4 }, tint: '#a884a8', pathTint: '#8d8496', wildTint: '#f2d6c0', share: () => 0, way: (x, z) => (Math.abs(offRoad(x, z)) < 4.02 ? 1 : 0), cliffs: true, bend: true, cells: 32 },
    horizon: [
      { distance: 168, height: 30, colour: '#b884ae', foot: '#e8aca4' },
      { distance: 138, height: 13, colour: '#a06c9c', foot: '#d6959c' },
    ],
    scatter: [
      { parts: ['house-a', 'house-b', 'house-c', 'house-d'], count: 1100, off: [7.2, 46], close: 1.15, size: [0.95, 1.5], room: 2.15, turn: 'road', y: (x, z, random) => -1.5 + random() * 2 + smooth(8, 34, Math.abs(offRoad(x, z))) * 1.6 },
      { parts: ['pot'], count: 70, off: [3, 3.25], size: [0.65, 0.9], room: 0.5, sink: 0 },
    ],
    rows: [
      { part: 'lamp', every: 17.143, off: 3.15, size: 0.95, sides: [-1] },
      { part: 'aerial', every: 26.667, off: 3.1, size: 1, sides: [1] },
      { part: 'dove', every: 7.5, off: 3.25, size: 1, ok: (z, side) => Math.sin(z * TURN * 13 + side * 2) > 0.2 },
    ],
    stands: [{ part: 'tower', z: -78, off: 10.5, y: -1.5, room: 4.5, size: 1.1 }, { part: 'tower', z: -196, off: -11, y: -1.8, room: 4.5, size: 1 }],
    far: [], drift: { rate: 5, what: [{ ...dust, colour: '#ffdca0' }, { sprite: 'leaf', light: false, colour: ['#ff9a6a', '#ffc27a'], size: 0.1, life: 4, speed: 0.3, push: [0.8, -0.3, 0.3], spin: 2.4, swirl: 1.1 }] }, dust: '#f0c0a0',
  },

  sky: {
    model: 'land-sky', grade: GRADES.day, y: HEIGHTS.sky,
    air: air('clouds', 0, { from: [-5, 8.5, 4], colour: '#fff2dc', power: 3.4 }, 1, { colour: '#e2f0fc', towardsSun: '#ffffff', near: 26, far: 140, height: 14 }),
    ground: { base: 'cloud', baseNormal: 'snow_n', path: 'cloud', pathNormal: 'snow_n', wild: 'cloud', scale: { base: 8, path: 5, wild: 9 }, tint: '#e6f0ff', pathTint: '#ffeaf2', wildTint: '#d6e6ff', share: (x, z) => smooth(4, 9, Math.abs(offRoad(x, z))), bend: true, cells: 24 },
    horizon: [{ distance: 168, height: 22, colour: '#ffffff', foot: '#dcecfb' }, { distance: 140, height: 12, colour: '#f2f8ff', foot: '#d4e6f8' }],
    scatter: [
      { parts: ['cloud-c', 'cloud-a', 'cloud-b'], count: 90, off: [15, 46], size: [0.8, 2], room: 3, y: (_x, _z, random) => -3.4 + random() * 3 + (random() < 0.3 ? 9 : 0) },
      { parts: ['cloud-b', 'cloud-a'], count: 44, off: [6, 12], size: [0.45, 0.8], room: 1.6, y: (_x, _z, random) => -2.7 + random() * 0.8 },
      { parts: ['island-a', 'island-b'], count: 44, off: [8.5, 40], close: 1.3, size: [0.8, 1.9], room: 3.6, y: (_x, _z, random) => -1.6 + random() * 5 },
    ],
    rows: [],
    stands: [{ part: 'rainbow', z: -66, off: 0, y: -0.4, size: 1.1 }, { part: 'rainbow', z: -186, off: 0, y: -0.4, size: 1.1 }, { part: 'castle', z: -120, off: 19, y: 0.6, turn: -0.6, size: 1.35 }, { part: 'castle', z: -20, off: -24, y: 2.6, turn: 0.6, size: 1.5 }],
    far: [], drift: { rate: 8, what: [{ sprite: 'feather', light: false, colour: ['#ffffff', '#ffe4f0', '#dcecff'], size: 0.2, life: 4, speed: 0.3, push: [0.5, -0.3, 0.3], swirl: 1.2, spin: 1.6, alpha: 0.95 }, { sprite: 'spark', colour: '#fff4b0', size: 0.18, life: 2, speed: 0.2, alpha: 0.8 }] }, dust: '#ffffff',
  },

  lava: {
    model: 'land-lava', grade: GRADES.fire, y: HEIGHTS.lava, shine: 1.3,
    air: air('lava', 0, { from: [-5, 6.5, -4], colour: '#ffb27a', power: 2.9 }, 1.32, { colour: '#8a4246', towardsSun: '#f0884c', near: 14, far: 96, height: 14 }),
    ground: { base: 'ash', baseNormal: 'dirt_n', path: 'ash', pathNormal: 'dirt_n', wild: 'basalt', scale: { base: 3.6, path: 3, wild: 5 }, tint: '#c8a0a0', pathTint: '#ffd9c0', wildTint: '#e8c0c0', share: (x, z) => smooth(3, 5, Math.abs(offRoad(x, z))), cliffs: true, cells: 24 },
    horizon: [
      { distance: 168, height: 40, colour: '#7a3440', foot: '#c8603c' },
      { distance: 140, height: 23, colour: '#5c2836', foot: '#a84a38' },
      { distance: 118, height: 12, colour: '#43202e', foot: '#863a34' },
    ],
    liquid: { kind: 'lava', colours: { deep: '#3a1614', shallow: '#f23c08', bright: '#ffb02e' }, level: -0.72, x: lines([-48, -16, 4], [-16, 16, 1], [16, 48, 4]) },
    scatter: [
      { parts: ['columns-b', 'columns-a'], count: 190, off: [7.5, 40], close: 1.2, size: [0.8, 1.7], room: 1.8, sink: 0.2, ok: (x, z) => HEIGHTS.lava(x, z) > -0.2 },
      { parts: ['burnt', 'stone-a', 'vent'], count: 230, off: [4, 26], size: [0.7, 1.4], room: 0.9, sink: 0.1, ok: (x, z) => HEIGHTS.lava(x, z) > -0.35 },
      { parts: ['stone-a'], count: 190, off: [3.2, 9], size: [0.35, 0.9], room: 0.6, sink: 0.1 },
      { parts: ['fern', 'fern', 'nest'], count: 90, off: [3, 4.2], size: [0.7, 1.1], room: 0.7, sink: 0.02, ok: (x, z) => HEIGHTS.lava(x, z) > -0.45 },
    ],
    rows: [],
    stands: [{ part: 'dino', z: -52, off: 11, y: -0.9, turn: -0.9, room: 4 }, { part: 'dino', z: -128, off: -11.5, y: -0.9, turn: 0.8, size: 1.15, room: 4 }, { part: 'dino', z: -206, off: 12, y: -0.9, turn: -1.5, size: 0.9, room: 4 }],
    far: [{ part: 'volcano', at: [34, -3, -118], size: 3.4 }, { part: 'volcano', at: [-62, -4, -124], size: 2.5, turn: 2 }],
    drift: { rate: 15, high: [0.1, 3], what: [{ sprite: 'spark', colour: ['#ffb03a', '#ff6a1e', '#ffd87a'], size: 0.13, grow: 0.5, life: 2.4, speed: 0.3, push: [0.2, 1, 0.1], swirl: 1.6 }, { sprite: 'dust', light: false, colour: '#6a5054', size: 0.09, life: 3.5, speed: 0.2, push: [0.3, -0.2, 0.1], swirl: 0.7, alpha: 0.8 }] }, dust: '#a88080',
  },

  moon: {
    model: 'land-moon', grade: GRADES.night, y: HEIGHTS.moon, shine: 1.2,
    air: air('space', 0, { from: [-7, 6.5, 3], colour: '#fff2e0', power: 3.6 }, 1.05, { colour: '#5458a4', towardsSun: '#8a8cd8', near: 34, far: 190, height: 12 }),
    ground: { base: 'moon', baseNormal: 'moon_n', path: 'moon', pathNormal: 'moon_n', wild: 'moon', scale: { base: 7, path: 4, wild: 9 }, tint: '#c2c6f2', pathTint: '#fff0e2', wildTint: '#a2a8e2', share: wild(9, 22, 0.7), cells: 24 },
    horizon: [{ distance: 160, height: 22, colour: '#6468b4', foot: '#7c80c8' }, { distance: 126, height: 11, colour: '#7a7ec4', foot: '#9094d4' }],
    stars: { count: 900, colours: ['#ffffff', '#cfd8ff', '#ffe2b8', '#ffc4e0'] },
    scatter: [
      { parts: ['stone-c', 'stone-b', 'stone-a'], count: 230, off: [4.6, 38], close: 1.1, size: [0.5, 1.7], room: 1.3, sink: 0.15 },
      { parts: ['crater'], count: 90, off: [4.2, 20], size: [0.6, 1.5], room: 1.4, sink: 0.05 },
      { parts: ['gem'], count: 120, off: [3.5, 16], close: 1.4, size: [0.6, 1.5], room: 0.8, sink: 0.05 },
      { parts: ['flag'], count: 14, off: [3.4, 7], size: [0.9, 1.1], room: 0.8 },
    ],
    rows: [],
    stands: [{ part: 'dome', z: -30, off: 8.6, room: 4, size: 1.2 }, { part: 'dome', z: -37.5, off: 11, room: 3.5 }, { part: 'rocket', z: -86, off: -9, room: 3.5, size: 1.1 }, { part: 'dome', z: -150, off: -9, room: 4, size: 1.25 }, { part: 'rocket', z: -212, off: 9.5, room: 3.5 }],
    far: [{ part: 'planet', at: [-50, 27, -138], size: 1.25, turn: 0.4, spins: 0.02 }, { part: 'ufo', at: [9, 7.5, -26], size: 0.9, floats: 1, spins: 0.9 }],
    drift: { rate: 5, high: [0.4, 4], what: [{ sprite: 'spark', colour: ['#ffffff', '#c8d0ff', '#ffe0a8'], size: 0.13, life: 2.4, speed: 0.1, alpha: 0.9 }] }, dust: '#d0d2f4',
  },
};

