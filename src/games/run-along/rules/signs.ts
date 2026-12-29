import type { GestureIcon } from '../../../engine/icons';
import { LANES, type Hurdle, type Lane } from './course';

export interface Sign {
  icon: GestureIcon;
  /** Where on the way the child should be. */
  lane: Lane;
  /** Key of the text that is said. */
  word: 'jump' | 'duck' | 'smash' | 'left' | 'right' | 'middle';
}

/** What to show for a hurdle when the child stands at `lane` (-1 left to 1 right). */
export function signFor({ id, answer, lanes }: Pick<Hurdle, 'id' | 'answer' | 'lanes'>, lane: number): Sign {
  if (answer === 'jump') return { icon: 'jump', lane: 0, word: 'jump' };
  if (answer === 'duck') return { icon: 'duckStart', lane: 0, word: 'duck' };
  if (answer === 'smash') return { icon: 'swing', lane: 0, word: 'smash' };
  // Several lanes may be free. Then the shorter way counts, and in the middle both take turns.
  const lean = Math.abs(lane) < 0.1 ? (id % 2 ? -0.1 : 0.1) : 0;
  const free = LANES.filter((l) => !lanes.includes(l)).sort((a, b) => Math.abs(a - lane - lean) - Math.abs(b - lane - lean))[0] ?? 0;
  if (Math.abs(free - lane) < 0.3) return { icon: 'still', lane: free, word: free < 0 ? 'left' : free > 0 ? 'right' : 'middle' };
  return { icon: free < lane ? 'dodgeLeft' : 'dodgeRight', lane: free, word: free < 0 ? 'left' : free > 0 ? 'right' : 'middle' };
}
