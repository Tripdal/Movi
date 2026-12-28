import type { Difficulty } from '../../../engine/game';
import type { GestureIcon } from '../../../engine/icons';
import { TREATS, type Treat } from './pets';

/** Speeds of hands are in torso lengths per second. */
export const CARE = {
  /** Seconds of stroking until the pet is happy. */
  stroke: { small: 3.6, medium: 4.6, big: 5.4 } satisfies Record<Difficulty, number>,
  /** A resting hand counts this much, a hand with this speed counts fully. */
  resting: 0.3,
  gentle: 0.45,
  /** A ball flies when the hand is this fast, after it was held for a moment. */
  throwSpeed: 2.4,
  heldFor: 0.35,
  garden: { x: 1.9, near: -0.5, far: -3.6 },
  throws: { small: 2, medium: 3, big: 4 } satisfies Record<Difficulty, number>,
  /** Seconds of rubbing for one spot of mud. */
  spot: 1,
  spots: { small: 3, medium: 4, big: 6 } satisfies Record<Difficulty, number>,
  bubbles: { small: 7, medium: 12, big: 18 } satisfies Record<Difficulty, number>,
  hides: { small: 2, medium: 3, big: 4 } satisfies Record<Difficulty, number>,
  tricks: { small: 3, medium: 4, big: 5 } satisfies Record<Difficulty, number>,
};

const effort = (speed: number) => CARE.resting + (1 - CARE.resting) * Math.min(1, speed / CARE.gentle);

/** How much of the heart one second of stroking fills. */
export const strokeGain = (speed: number, difficulty: Difficulty): number => effort(speed) / CARE.stroke[difficulty];

/** Three snacks to choose from. */
export function tray(likes: Treat, random: () => number): Treat[] {
  const others = TREATS.filter((t) => t !== likes);
  const first = others.splice(Math.floor(random() * others.length), 1)[0]!;
  const second = others[Math.floor(random() * others.length)]!;
  const offer = [first, second];
  offer.splice(Math.floor(random() * 3), 0, likes);
  return offer;
}
export const tastes = (treat: Treat, likes: Treat, difficulty: Difficulty): boolean => difficulty === 'small' || treat === likes;

/** Notices when a hand with a ball in it is thrown forwards, up or to the side. */
export class Flick {
  private held = 0;

  /** Call on every frame while the ball is in the hand. Returns true at the moment it flies. */
  update(dt: number, hand: { vx: number; vy: number; speed: number }): boolean {
    this.held += dt;
    if (this.held < CARE.heldFor || hand.speed < CARE.throwSpeed) return false;
    this.held = 0;
    return true;
  }
}

/** Where a thrown ball comes down. */
export function landing(vx: number, speed: number): { x: number; z: number } {
  const { x, near, far } = CARE.garden;
  const power = Math.min(1, Math.max(0, (speed - CARE.throwSpeed) / 5));
  return { x: x * Math.tanh(vx / 3), z: near - 0.7 + (far + 0.9 - near) * power };
}

export type Move = Extract<GestureIcon, 'jump' | 'duckStart' | 'handsUp' | 'dodgeLeft' | 'dodgeRight'>;
export const MOVES: readonly Move[] = ['jump', 'duckStart', 'handsUp', 'dodgeLeft', 'dodgeRight'];

/** "Copy me": the child leads. New moves count, and so does a move that is loved and repeated. */
export class Tricks {
  readonly seen = new Set<Move>();
  private times = 0;
  readonly goal: number;

  constructor(difficulty: Difficulty) {
    this.goal = CARE.tricks[difficulty];
  }

  /** Returns true for a move that was not done before. */
  do(move: Move): boolean {
    this.times++;
    const fresh = !this.seen.has(move);
    this.seen.add(move);
    return fresh;
  }
  get finished(): boolean {
    return this.seen.size >= this.goal || this.times >= this.goal * 2;
  }
}

/** What is left of each spot, from 1 to 0. */
export class MudSpots {
  readonly left: number[];

  constructor(count: number) {
    this.left = Array<number>(count).fill(1);
  }

  /** Returns true at the moment a spot disappears. */
  wipe(i: number, speed: number, dt: number): boolean {
    const before = this.left[i] ?? 0;
    if (before === 0) return false;
    this.left[i] = Math.max(0, before - (effort(speed) * dt) / CARE.spot);
    return this.left[i] === 0;
  }
  get clean(): boolean {
    return this.left.every((l) => l === 0);
  }
}

export const HIDEOUTS = 3;
export function nextHideout(last: number | null, random: () => number): number {
  const free = Array.from({ length: HIDEOUTS }, (_, i) => i).filter((i) => i !== last);
  return free[Math.floor(random() * free.length)]!;
}
