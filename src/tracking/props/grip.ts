import type { Spot } from './pixels';

/** Middle finger, ring finger and little finger: [knuckle, middle joint, tip] in the MediaPipe hand model. */
const FINGERS = [[9, 10, 12], [13, 14, 16], [17, 18, 20]] as const;

/** True for a fist and for a pointing finger. The index finger and the thumb do not matter. */
export function isClosed(hand: readonly Spot[]): boolean {
  const wrist = hand[0]!;
  const far = (i: number) => Math.hypot(hand[i]!.x - wrist.x, hand[i]!.y - wrist.y);
  const curled = FINGERS.filter(([knuckle, , tip]) => far(tip) < far(knuckle) * 1.22).length;
  return curled >= 2;
}
