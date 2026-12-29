import type { Speed } from './course';
import { LEVEL_IDS, type LevelId } from './levels';

export interface Save {
  runs: number;
  best: number;
  /** Metres of the run that was left in the middle, so a break costs nothing. It belongs to `level` and `speed`. */
  at: number;
  level: LevelId;
  speed: Speed;
  /** The most stars of every level that has been finished. */
  stars: Partial<Record<LevelId, number>>;
}
export const FRESH: Save = { runs: 0, best: 0, at: 0, level: 'meadow', speed: 'medium', stars: {} };

export const resume = (save: Save, level: LevelId, speed: Speed): number => (save.level === level && save.speed === speed ? save.at : 0);

export const left = (level: LevelId, speed: Speed, at: number): Pick<Save, 'level' | 'speed' | 'at'> => ({ level, speed, at: at > 60 ? at : 0 });

export const finished = (save: Save, level: LevelId, stars: number, coins: number): Partial<Save> => ({
  runs: save.runs + 1, best: Math.max(save.best, coins), at: 0, stars: { ...save.stars, [level]: Math.max(save.stars[level] ?? 0, stars) },
});

/** A level for somebody who cannot decide. `random` is 0 to 1. */
export function surprise({ stars, level }: Save, random: number): LevelId {
  const others = LEVEL_IDS.filter((id) => id !== level);
  const fresh = others.filter((id) => !stars[id]);
  const from = fresh.length > 0 ? fresh : others;
  return from[Math.min(from.length - 1, Math.floor(random * from.length))]!;
}
