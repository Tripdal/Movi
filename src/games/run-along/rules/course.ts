import { seeded } from '../../../engine/scatter';
import type { Difficulty } from '../../../engine/game';
import { LEVELS, type LevelId, type PartKind } from './levels';

/** The path has three lanes. The child stands in the middle one. */
export type Lane = -1 | 0 | 1;
export const LANES: readonly Lane[] = [-1, 0, 1];

/**
 * The first five exist everywhere, only their looks change with the place. The others belong to one level:
 * a wave, jelly to jump on, a crystal wall to break with a swing, a lake of lava with one safe stone.
 */
export type HurdleKind = 'log' | 'bar' | 'bonker' | 'cart' | 'swing' | 'wave' | 'jelly' | 'wall' | 'lava';
export type Answer = 'jump' | 'duck' | 'aside' | 'smash';
export interface Hurdle {
  id: number;
  /** Metres from the start. */
  at: number;
  kind: HurdleKind;
  answer: Answer;
  /** Lanes that are blocked for somebody who does nothing. */
  lanes: readonly Lane[];
}

/**
 * `path` is picked up by running, `high` with a raised hand, `left` and `right` with an arm stretched out, `air` only
 * while flying and `glow` only while there is light.
 */
export type Place = 'path' | 'high' | 'left' | 'right' | 'air' | 'glow';
export interface Coin {
  id: number;
  at: number;
  lane: Lane;
  place: Place;
  /** Extra height in metres, for coins that fly over a log. */
  arc: number;
}
/** A stretch of the way where the idea of the level takes over. */
export interface Part {
  kind: PartKind;
  from: number;
  to: number;
}
export interface Course {
  length: number;
  hurdles: Hurdle[];
  coins: Coin[];
  parts: Part[];
}

export const ANSWERS: Record<HurdleKind, Answer> = { log: 'jump', bar: 'duck', bonker: 'aside', cart: 'aside', swing: 'aside', wave: 'jump', jelly: 'jump', wall: 'smash', lava: 'aside' };

/** `slowest` and `fastest` in metres per second, `gap` = seconds between two hurdles when a child runs as fast as it can. */
export const COURSE: Record<Difficulty, { slowest: number; fastest: number; gap: number; length: number }> = {
  small: { slowest: 3.4, fastest: 5.4, gap: 4.4, length: 620 },
  medium: { slowest: 4.4, fastest: 7, gap: 3.2, length: 820 },
  big: { slowest: 5.6, fastest: 8.6, gap: 2.4, length: 1010 },
};

/** The child chooses how fast the hero runs. The time between two hurdles changes much less than the speed. */
export type Speed = 'slow' | 'medium' | 'fast';
export const SPEEDS: Record<Speed, { speed: number; gap: number }> = {
  slow: { speed: 0.72, gap: 1.18 },
  medium: { speed: 1, gap: 1 },
  fast: { speed: 1.38, gap: 0.86 },
};
export function courseSpeed(difficulty: Difficulty, speed: Speed): (typeof COURSE)[Difficulty] {
  const { slowest, fastest, gap, length } = COURSE[difficulty];
  const { speed: k, gap: g } = SPEEDS[speed];
  return { slowest: slowest * k, fastest: fastest * k, gap: gap * g, length: Math.round(length * k) };
}

/** Seconds between the hurdles of a quick chain, and the length of the long stretches in seconds. */
export const PARTS: Record<Difficulty, { chain: number; long: number }> = {
  small: { chain: 2.5, long: 11 },
  medium: { chain: 1.9, long: 12 },
  big: { chain: 1.55, long: 13 },
};
/** Where the three special stretches begin, as shares of the way. */
const PLACES = [0.2, 0.47, 0.74];

/** How busy the course is: a warm-up, a fast middle and a calm end. 1 is the busiest. */
export const bustle = (share: number): number => (share < 0.25 ? 0.68 : share < 0.32 ? 0.84 : share < 0.84 ? 1 : 0.64);

const hurdleLanes = (kind: HurdleKind, random: () => number): readonly Lane[] => {
  if (ANSWERS[kind] !== 'aside') return LANES;
  if (kind === 'bonker') return [0];
  return random() < 0.5 ? [-1, 0] : [0, 1];
};

/** The same seed always gives the same course. */
export function createCourse(difficulty: Difficulty, seed: number, level: LevelId = 'meadow', speed: Speed = 'medium'): Course {
  const random = seeded(seed * 977 + 13);
  const { idea, lesson: first, mix, length: share } = LEVELS[level];
  const { fastest, gap, length: usual } = courseSpeed(difficulty, speed);
  const length = Math.round(usual * share);
  const hurdles: Hurdle[] = [];
  const parts: Part[] = [];
  const special: Coin[] = [];
  // Every kind is met once before the mix begins.
  const lesson: HurdleKind[] = [...first];
  if (lesson.length === 0) {
    lesson.push('log', 'bar', 'bonker', random() < 0.5 ? 'cart' : 'swing');
    lesson.push(lesson[3] === 'cart' ? 'swing' : 'cart');
  }
  let bag: HurdleKind[] = [];
  let last: HurdleKind | null = null;
  const draw = (): HurdleKind => {
    const known = lesson.shift();
    if (known) return known;
    if (bag.length === 0) bag = [...mix];
    // The same thing never comes twice in a row, unless nothing else is left.
    const others = bag.filter((k) => k !== last);
    const from = others.length > 0 ? others : bag;
    const kind = from[Math.floor(random() * from.length)]!;
    bag.splice(bag.indexOf(kind), 1);
    return kind;
  };
  const put = (at: number, kind: HurdleKind, lanes = hurdleLanes(kind, random)) => hurdles.push({ id: hurdles.length, at, kind, answer: ANSWERS[kind], lanes });
  const starts = idea ? PLACES.map((p) => p * length) : [];
  const rest = Math.max(gap, PARTS[difficulty].chain * 1.2) * fastest;
  for (let at = fastest * 5.5; at < length - fastest * 4; ) {
    if (idea && at >= starts[0]!) {
      starts.shift();
      const part = layPart(idea, parts.length, at, { difficulty, fastest, random, put, coin: (coin) => special.push({ id: 0, ...coin }) });
      parts.push(part);
      at = part.to + rest;
      last = null;
      continue;
    }
    const kind = draw();
    put(at, kind);
    last = kind;
    at += (gap * fastest * (1 + random() * 0.22)) / bustle(at / length);
  }
  const coins = [...layCoins(hurdles, parts, length, random), ...special].sort((a, b) => a.at - b.at).map((coin, id) => ({ ...coin, id }));
  return { length, hurdles, coins, parts };
}

interface Tools {
  difficulty: Difficulty;
  fastest: number;
  random: () => number;
  put: (at: number, kind: HurdleKind, lanes?: readonly Lane[]) => void;
  coin: (coin: Omit<Coin, 'id'>) => void;
}

/** Steps for the feet: j = jump, d = duck. One dance for each of the three times, and each is a little harder. */
const DANCES = [['jjd', 'jdj'], ['jjdj', 'jdjd'], ['jdjjd', 'jjdjd']];

/** One special stretch. It starts at `from` and says itself how long it is. */
function layPart(kind: PartKind, round: number, from: number, { difficulty, fastest, random, put, coin }: Tools): Part {
  const { chain, long } = PARTS[difficulty];
  const beat = chain * fastest;
  /** Coins on a soft line from lane to lane, which shows where to steer. */
  const slalom = (a: number, b: number, place: Place, turns: number) => {
    const start = random() * 6;
    for (let at = a; at <= b; at += 2.2 * Math.max(1, fastest / 7)) {
      const lane = Math.round(Math.sin(start + ((at - a) / (b - a)) * turns * Math.PI)) as Lane;
      coin({ at, lane, place, arc: 0 });
    }
  };
  switch (kind) {
    case 'waves': {
      const count = 3 + round;
      for (let i = 0; i < count; i++) {
        put(from + i * beat, 'wave');
        for (let k = -1; k <= 1; k++) coin({ at: from + i * beat + 0.3 + k * 1.1, lane: 0, place: 'path', arc: k === 0 ? 0.95 : 0.6 });
      }
      return { kind, from: from - beat * 0.9, to: from + (count - 1) * beat };
    }
    case 'dance': {
      const steps = DANCES[round]![Math.floor(random() * 2)]!;
      [...steps].forEach((step, i) => put(from + i * beat, step === 'j' ? 'log' : 'bar'));
      return { kind, from: from - beat * 0.9, to: from + (steps.length - 1) * beat + 1 };
    }
    case 'stones': {
      const count = 4;
      let safe: Lane = round === 1 ? 0 : random() < 0.5 ? -1 : 1;
      for (let i = 0; i < count; i++) {
        put(from + i * beat * 1.15, 'lava', LANES.filter((l) => l !== safe));
        for (let k = -1; k <= 1; k++) coin({ at: from + i * beat * 1.15 + k * 0.9, lane: safe, place: 'path', arc: 0 });
        const others = LANES.filter((l) => l !== safe);
        // Each time all three lanes are used, the fourth stone is free to choose.
        safe = i === 0 && safe !== 0 ? 0 : others[Math.floor(random() * others.length)]!;
      }
      return { kind, from: from - beat * 0.9, to: from + (count - 1) * beat * 1.15 + 1 };
    }
    case 'jelly': {
      const flight = FLIGHT.jelly * fastest;
      const every = flight + beat;
      for (let i = 0; i < 2; i++) {
        put(from + i * every, 'jelly');
        slalom(from + i * every + flight * 0.24, from + i * every + flight * 0.76, 'air', 1.2);
      }
      return { kind, from: from - beat * 0.9, to: from + every + flight };
    }
    case 'smash': {
      const count = 2 + Math.min(1, round);
      for (let i = 0; i < count; i++) put(from + i * beat * 1.25, 'wall');
      return { kind, from: from - beat * 0.9, to: from + (count - 1) * beat * 1.25 + 1 };
    }
    case 'sledge': {
      // Hurdles on the way down come at the same rate, but the sledge is faster.
      const end = from + long * fastest * SLEDGE;
      const step = Math.max(beat * 1.2, fastest * 2.4) * SLEDGE;
      let bough = false;
      for (let at = from + fastest * 3.2; at < end - fastest * 2.5; at += step) {
        const lanes = bough ? LANES : hurdleLanes('cart', random);
        put(at, bough ? 'bar' : 'cart', lanes);
        const lane = LANES.find((l) => !lanes.includes(l)) ?? 0;
        for (let k = -2; k <= 1; k++) coin({ at: at + k * 1.9, lane, place: 'path', arc: 0 });
        bough = !bough && random() < 0.6;
      }
      return { kind, from, to: end };
    }
    case 'chase': {
      const end = from + long * fastest * 0.9;
      for (let at = from + fastest * 2; at < end - 4; at += 2.4) coin({ at, lane: 0, place: 'path', arc: 0 });
      return { kind, from, to: end };
    }
    case 'glide': {
      const end = from + long * fastest;
      slalom(from + fastest * 2.4, end - fastest * 1.2, 'air', 3 + round);
      return { kind, from, to: end };
    }
    case 'treasure': {
      const end = from + long * 0.8 * fastest;
      slalom(from, end, 'glow', 2 + round);
      return { kind, from, to: end };
    }
    case 'leap': {
      const flight = FLIGHT.leap * fastest;
      const count = 3;
      for (let i = 0; i < count; i++) {
        const at = from + i * (flight + beat * 0.7);
        put(at, 'log');
        for (let k = 0; k < 5; k++) coin({ at: at + flight * (0.16 + k * 0.13), lane: 0, place: 'air', arc: Math.sin((0.16 + k * 0.13) * Math.PI) - 1 });
      }
      return { kind, from: from - beat * 0.9, to: from + count * (flight + beat * 0.7) - beat * 0.7 };
    }
  }
}

/** Seconds in the air after jelly and after a jump on the moon. */
export const FLIGHT = { jelly: 2.8, leap: 1.6 };
/** How much faster than running a sledge is. */
export const SLEDGE = 1.35;

function layCoins(hurdles: Hurdle[], parts: Part[], length: number, random: () => number): Coin[] {
  const coins: Coin[] = [];
  const add = (at: number, lane: Lane, place: Place, arc = 0) => coins.push({ id: coins.length, at, lane, place, arc });
  const reach: Place[] = ['high', 'left', 'right'];
  const swaps = random() < 0.5;
  if (swaps) reach.push(reach.shift()!);
  const stops = [...hurdles.map((h) => h.at), length + 4];
  let from = 6;
  stops.forEach((to, i) => {
    const next = hurdles[i];
    const middle = (from + to) / 2;
    // The special stretches bring their own coins.
    if (parts.some((p) => to > p.from && from < p.to)) {
      from = to;
      return;
    }
    // Every second stretch asks for a hand, the others show the way to the free lane.
    if (i % 2 === 1) {
      const place = reach[((i - 1) / 2) % 3]!;
      for (let k = -1; k <= 1; k++) add(middle + k * 1.5, 0, place);
    } else {
      const free = next?.answer === 'aside' ? LANES.filter((l) => !next.lanes.includes(l)) : [0 as Lane];
      const lane = free[Math.floor(random() * free.length)]!;
      for (let k = -2; k <= 2; k++) add(middle + k * 1.5, lane, 'path');
    }
    // A bow of coins over every other log rewards the jump.
    if (next?.kind === 'log' && i % 3 !== 1) for (let k = -1; k <= 1; k++) add(to + 0.3 + k * 1.1, 0, 'path', k === 0 ? 0.95 : 0.6);
    from = to;
  });
  return coins;
}
