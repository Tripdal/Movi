import { seeded } from '../../../engine/scatter';
import type { Difficulty } from '../../../engine/game';

/** The path has three lanes. The child stands in the middle one. */
export type Lane = -1 | 0 | 1;
export const LANES: readonly Lane[] = [-1, 0, 1];

export type HurdleKind = 'log' | 'bar' | 'bonker' | 'cart' | 'swing';
export type Answer = 'jump' | 'duck' | 'aside';
export interface Hurdle {
  id: number;
  /** Metres from the start. */
  at: number;
  kind: HurdleKind;
  answer: Answer;
  /** Lanes that are blocked for somebody who does nothing. */
  lanes: readonly Lane[];
}

/** `path` is picked up by running, `high` with a raised hand, `left` and `right` with an arm stretched out. */
export type Place = 'path' | 'high' | 'left' | 'right';
export interface Coin {
  id: number;
  at: number;
  lane: Lane;
  place: Place;
  /** Extra height in metres, for coins that fly over a log. */
  arc: number;
}
export interface Course {
  length: number;
  hurdles: Hurdle[];
  coins: Coin[];
}

export const ANSWERS: Record<HurdleKind, Answer> = { log: 'jump', bar: 'duck', bonker: 'aside', cart: 'aside', swing: 'aside' };

/** `slowest` and `fastest` in metres per second, `gap` = seconds between two hurdles when a child runs as fast as it can. */
export const COURSE: Record<Difficulty, { slowest: number; fastest: number; gap: number; length: number }> = {
  small: { slowest: 3.4, fastest: 5.4, gap: 4.4, length: 620 },
  medium: { slowest: 4.4, fastest: 7, gap: 3.2, length: 820 },
  big: { slowest: 5.6, fastest: 8.6, gap: 2.4, length: 1010 },
};

/** How busy the course is: a warm-up, a fast middle and a calm end. 1 is the busiest. */
export const bustle = (share: number): number => (share < 0.25 ? 0.68 : share < 0.32 ? 0.84 : share < 0.84 ? 1 : 0.64);

const hurdleLanes = (kind: HurdleKind, random: () => number): readonly Lane[] => {
  if (ANSWERS[kind] !== 'aside') return LANES;
  if (kind === 'bonker') return [0];
  return random() < 0.5 ? [-1, 0] : [0, 1];
};

/** The same seed always gives the same course. */
export function createCourse(difficulty: Difficulty, seed: number): Course {
  const random = seeded(seed * 977 + 13);
  const { fastest, gap, length } = COURSE[difficulty];
  const hurdles: Hurdle[] = [];
  // Every kind is met once before the mix begins.
  const lesson: HurdleKind[] = ['log', 'bar', 'bonker', random() < 0.5 ? 'cart' : 'swing'];
  lesson.push(lesson[3] === 'cart' ? 'swing' : 'cart');
  let bag: HurdleKind[] = [];
  let last: HurdleKind | null = null;
  const draw = (): HurdleKind => {
    const known = lesson.shift();
    if (known) return known;
    if (bag.length === 0) bag = ['log', 'log', 'bar', 'bar', 'bonker', 'cart', 'swing'];
    // The same thing never comes twice in a row, unless nothing else is left.
    const others = bag.filter((k) => k !== last);
    const from = others.length > 0 ? others : bag;
    const kind = from[Math.floor(random() * from.length)]!;
    bag.splice(bag.indexOf(kind), 1);
    return kind;
  };
  for (let at = fastest * 5.5; at < length - fastest * 4; ) {
    const kind = draw();
    hurdles.push({ id: hurdles.length, at, kind, answer: ANSWERS[kind], lanes: hurdleLanes(kind, random) });
    last = kind;
    at += (gap * fastest * (1 + random() * 0.22)) / bustle(at / length);
  }
  return { length, hurdles, coins: layCoins(hurdles, length, random) };
}

function layCoins(hurdles: Hurdle[], length: number, random: () => number): Coin[] {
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
