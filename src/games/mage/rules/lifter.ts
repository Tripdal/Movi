import type { Difficulty } from '../../../engine/game';

/** A thing that can be moved by telekinesis. Places are in metres on an upright plane in front of the player. */
export interface Loose {
  id: string;
  x: number;
  y: number;
  goal: { x: number; y: number };
  done: boolean;
  /** Half of its size as the player sees it, so a long beam can be caught at its end. */
  half?: { x: number; y: number };
}

export interface LiftHand {
  x: number;
  y: number;
  /** Null when the camera cannot tell. A closed hand grabs at once, but nobody has to close it. */
  closed: boolean | null;
}

export type LiftEvent = { type: 'lift' | 'place' | 'drop'; thing: Loose };

const REACH: Record<Difficulty, { grab: number; snap: number; hold: number }> = {
  small: { grab: 1.0, snap: 1.15, hold: 0.4 },
  medium: { grab: 0.72, snap: 0.8, hold: 0.45 },
  big: { grab: 0.55, snap: 0.55, hold: 0.45 },
};
const FORGET = 1.2;
const PATIENCE = 0.7;

/** Resting a hand on a thing lifts it. It then follows the hand and jumps into its place when it comes near. */
export class Lifter {
  held: Loose | null = null;
  /** 0 to 1, how much of the waiting time has passed for the thing under the hand. */
  progress = 0;
  hovered: Loose | null = null;
  private lost = 0;

  constructor(readonly things: Loose[], private readonly difficulty: Difficulty) {}

  update(dt: number, hands: LiftHand[]): LiftEvent[] {
    const reach = REACH[this.difficulty];
    const { held } = this;
    if (held) {
      const hand = nearest(hands, held);
      if (!hand) {
        this.lost += dt;
        if (this.lost < FORGET) return [];
        this.held = null;
        return [{ type: 'drop', thing: held }];
      }
      this.lost = 0;
      const k = 1 - Math.exp(-dt * 11);
      held.x += (hand.x - held.x) * k;
      held.y += (hand.y - held.y) * k;
      if (Math.hypot(held.x - held.goal.x, held.y - held.goal.y) > reach.snap) return [];
      Object.assign(held, { x: held.goal.x, y: held.goal.y, done: true });
      this.held = null;
      this.progress = 0;
      return [{ type: 'place', thing: held }];
    }
    let best: { thing: Loose; hand: LiftHand; far: number } | null = null;
    for (const thing of this.things) {
      if (thing.done) continue;
      for (const hand of hands) {
        const far = Math.hypot(Math.max(0, Math.abs(hand.x - thing.x) - (thing.half?.x ?? 0)), Math.max(0, Math.abs(hand.y - thing.y) - (thing.half?.y ?? 0)));
        if (far < reach.grab && (!best || far < best.far)) best = { thing, hand, far };
      }
    }
    if (best?.thing !== this.hovered) this.progress = 0;
    this.hovered = best?.thing ?? null;
    if (!best) return [];
    this.progress = Math.min(1, this.progress + (dt / reach.hold) * (best.hand.closed ? 3 : 1));
    if (this.progress < 1) return [];
    this.held = best.thing;
    this.lost = 0;
    return [{ type: 'lift', thing: best.thing }];
  }
}

export type LiftStep = 'raise' | 'lift' | 'carry';

/** What the player should do next. A hand that is lost for a moment changes nothing. */
export class LiftGuide {
  private unseen = Infinity;

  update(dt: number, seen: boolean, held: boolean): LiftStep {
    this.unseen = seen ? 0 : this.unseen + dt;
    if (held) return 'carry';
    return this.unseen > PATIENCE ? 'raise' : 'lift';
  }
}

function nearest(hands: LiftHand[], thing: Loose): LiftHand | null {
  let best: LiftHand | null = null;
  for (const h of hands) if (!best || Math.hypot(h.x - thing.x, h.y - thing.y) < Math.hypot(best.x - thing.x, best.y - thing.y)) best = h;
  return best;
}
