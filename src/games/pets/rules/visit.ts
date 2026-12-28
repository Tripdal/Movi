import type { Difficulty } from '../../../engine/game';
import { HATS, type Hat } from './pets';

export type Wish = 'stroke' | 'feed' | 'ball' | 'copy' | 'bath' | 'bubbles' | 'hide' | 'hat';
/** Wishes that make a child move a lot. A quiet one always comes in between. */
export const ACTIVE: ReadonlySet<Wish> = new Set(['ball', 'copy', 'bubbles']);

const MIDDLE: Record<Difficulty, number> = { small: 3, medium: 4, big: 6 };
/** Hats that are there from the beginning. One more comes with each visit. */
const FIRST_HATS = 2;

function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** What the pet would like to do today, from hello to goodbye. */
export function planVisit(difficulty: Difficulty, random: () => number): Wish[] {
  const wild = shuffled([...ACTIVE], random);
  const quiet: Wish[] = ['feed', ...shuffled<Wish>(['bath', 'hide'], random)];
  const middle = Array.from({ length: MIDDLE[difficulty] }, (_, i) => (i % 2 ? quiet : wild)[Math.floor(i / 2)]!);
  return ['stroke', ...middle, 'hat'];
}

export const hatsFor = (visits: number): readonly Hat[] => HATS.slice(0, FIRST_HATS + visits);
/** The present after a visit, or null when all hats are found. `visits` counts the ones before. */
export const newHat = (visits: number): Hat | null => HATS[FIRST_HATS + visits] ?? null;
