/**
 * Time between two pictures. `step` moves the game and is short, so nothing jumps after a pause. `real` is for waiting on
 * a person. Neither is ever negative: after a long load the browser may name a time that lies before the last one.
 */
export function frameTime(now: number, last: number): { ms: number; step: number; real: number } {
  const ms = Math.max(0, now - last);
  return { ms, step: Math.min(0.1, ms / 1000), real: Math.min(0.5, ms / 1000) };
}
