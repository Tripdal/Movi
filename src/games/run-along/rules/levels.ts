import type { HurdleKind } from './course';

export type LevelId = 'meadow' | 'beach' | 'snow' | 'candy' | 'night' | 'mine' | 'canyon' | 'roofs' | 'sky' | 'lava' | 'moon';

/** What happens in the special stretches of a level. */
export type PartKind = 'waves' | 'sledge' | 'jelly' | 'treasure' | 'smash' | 'chase' | 'dance' | 'glide' | 'stones' | 'leap';

export interface Level {
  /** The special stretch. It comes three times. The meadow has none, that is where everybody learns. */
  idea: PartKind | null;
  /** Hurdles in the order in which they are met first, and then the mix that they are drawn from. */
  lesson: readonly HurdleKind[];
  mix: readonly HurdleKind[];
  /** Part of the usual length. */
  length: number;
}

/** In the order of the menu, from easy to wild. Every one can be chosen from the start. */
export const LEVELS: Record<LevelId, Level> = {
  meadow: { idea: null, lesson: [], mix: ['log', 'log', 'bar', 'bar', 'bonker', 'cart', 'swing'], length: 1 },
  beach: { idea: 'waves', lesson: ['log', 'bonker', 'bar', 'cart'], mix: ['log', 'bonker', 'bonker', 'bar', 'cart'], length: 0.9 },
  snow: { idea: 'sledge', lesson: ['log', 'bonker', 'bar', 'cart'], mix: ['log', 'log', 'bonker', 'bar', 'cart'], length: 1 },
  candy: { idea: 'jelly', lesson: ['log', 'bar', 'bonker', 'cart'], mix: ['log', 'bar', 'bar', 'bonker', 'cart'], length: 0.9 },
  night: { idea: 'treasure', lesson: ['log', 'bar', 'bonker', 'cart'], mix: ['log', 'bar', 'bonker', 'bonker', 'cart'], length: 1.02 },
  mine: { idea: 'smash', lesson: ['log', 'bar', 'bonker', 'cart'], mix: ['log', 'bar', 'bar', 'bonker', 'cart'], length: 0.9 },
  canyon: { idea: 'chase', lesson: ['log', 'bonker', 'bar', 'cart'], mix: ['log', 'log', 'bonker', 'bonker', 'bar', 'cart'], length: 1.05 },
  roofs: { idea: 'dance', lesson: ['log', 'bar', 'bonker', 'cart'], mix: ['log', 'log', 'bar', 'bar', 'bonker', 'cart'], length: 0.9 },
  sky: { idea: 'glide', lesson: ['log', 'bonker', 'bar', 'cart'], mix: ['log', 'bar', 'bonker', 'bonker', 'cart'], length: 1.05 },
  lava: { idea: 'stones', lesson: ['log', 'bonker', 'bar', 'cart'], mix: ['log', 'log', 'bar', 'bonker', 'cart'], length: 0.9 },
  moon: { idea: 'leap', lesson: ['log', 'bar', 'bonker', 'cart'], mix: ['log', 'log', 'log', 'bar', 'bonker', 'cart'], length: 0.9 },
};
export const LEVEL_IDS = Object.keys(LEVELS) as LevelId[];
