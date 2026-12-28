export type Face = 'smile' | 'happy' | 'oh' | 'chew' | 'lick' | 'joy' | 'sleep' | 'smirk';

/** Which face a pet makes. A short reaction (`show`) comes first, then sleep, then the joy of being stroked. */
export const faceNow = (now: { show: Face | null; bliss: number; asleep: boolean; mood: Face }): Face =>
  now.show ?? (now.asleep ? 'sleep' : now.bliss > 0.35 ? 'joy' : now.mood);
