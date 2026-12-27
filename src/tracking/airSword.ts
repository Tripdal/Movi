import type { HandState, Side } from './playerInput';
import { hueDistance } from './props/pixels';

interface Place {
  x: number;
  y: number;
}

/** A toy sword as the camera saw it, relative to the middle of the shoulders, y up. */
export interface SeenBlade {
  side: Side;
  hilt: Place;
  tip: Place;
  hue: number;
  confidence: number;
}

/** Times in seconds, lengths in torso lengths, angles in radians. */
export const SWORD = {
  /** A blade below this confidence is blurred. The arm knows better then. */
  clear: 0.45,
  /** Shorter than this, the forearm points at the camera and has no direction. */
  minArm: 0.22,
  turn: 26,
  /** How quickly the angle between arm and blade is learned. */
  learnOffset: 7,
  learnColour: 1,
  still: 1.2,
  hue: 22,
  /** Without a sword for this long, the colour is forgotten. */
  forget: 8,
  change: 2.6,
};

export interface SwordInput {
  enabled: boolean;
  readonly hand: Side;
  /** Where the blade points: 0 = to the right, a quarter turn = up. */
  readonly angle: number;
  /** Where the angle comes from: a real toy, or only the forearm. */
  readonly source: 'blade' | 'arm';
  /** Colour of the toy, or null while there is none. */
  readonly colour: string | null;
  /** 0 to 1 while the player holds a coloured toy still. */
  readonly learning: number;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Wrist = hilt, forearm = rough direction, blade = exact direction whenever it is clear. All of it also works without a toy. */
export class AirSword implements SwordInput {
  enabled = false;
  hand: Side = 'right';
  angle = Math.PI / 2;
  source: 'blade' | 'arm' = 'arm';
  colour: string | null = null;
  learning = 0;
  private hue: number | null = null;
  private trial = 0;
  private offset = 0;
  private arm: number | null = null;
  private unseen = 0;

  /** What the camera should look for. */
  get wish(): boolean | number {
    return this.enabled && (this.hue ?? true);
  }

  reset(): void {
    this.offset = 0;
    this.arm = null;
    this.source = 'arm';
  }

  update(hands: Readonly<Record<Side, HandState>>, elbows: Readonly<Record<Side, Place>>, blade: SeenBlade | null, dt: number): void {
    const seen = blade && blade.confidence >= SWORD.clear ? blade : null;
    this.chooseHand(hands, seen);
    const hand = hands[this.hand];
    if (!hand.visible) {
      this.source = 'arm';
      return;
    }
    const elbow = elbows[this.hand];
    const [dx, dy] = [hand.x - elbow.x, hand.y - elbow.y];
    if (Math.hypot(dx, dy) > SWORD.minArm) this.arm = Math.atan2(dy, dx);
    const mine = seen?.side === this.hand ? seen : null;
    this.learn(mine, hand, dt);

    let goal = this.arm === null ? this.angle : this.arm + this.offset;
    if (mine) {
      goal = Math.atan2(mine.tip.y - mine.hilt.y, mine.tip.x - mine.hilt.x);
      if (this.arm !== null) this.offset = wrap(this.offset + wrap(goal - this.arm - this.offset) * (1 - Math.exp(-SWORD.learnOffset * dt)));
    } else if (this.unseen > 1) this.offset *= Math.exp(-2 * dt);
    this.source = mine ? 'blade' : 'arm';
    this.angle = wrap(this.angle + wrap(goal - this.angle) * (1 - Math.exp(-SWORD.turn * dt)));
  }

  private chooseHand(hands: Readonly<Record<Side, HandState>>, seen: SeenBlade | null): void {
    const other: Side = this.hand === 'right' ? 'left' : 'right';
    const [mine, theirs] = [hands[this.hand], hands[other]];
    const change = seen ? seen.side === other : theirs.visible && (!mine.visible || (theirs.speed > SWORD.change && mine.speed < 1));
    if (!change) return;
    this.hand = other;
    this.reset();
  }

  /** Only a colour that stays the same in a calm hand counts. A lamp or a T-shirt that flashes past does not. */
  private learn(blade: SeenBlade | null, hand: HandState, dt: number): void {
    this.unseen = blade ? 0 : this.unseen + dt;
    if (this.unseen > SWORD.forget) {
      this.hue = null;
      this.colour = null;
    }
    if (this.hue !== null || !blade || hand.speed > SWORD.still) {
      this.learning = Math.max(0, this.learning - dt * 2);
      return;
    }
    if (this.learning === 0 || hueDistance(blade.hue, this.trial) > SWORD.hue) {
      this.trial = blade.hue;
      this.learning = 0;
    }
    this.trial = (this.trial + ((((blade.hue - this.trial + 540) % 360) - 180) * 0.2) + 360) % 360;
    this.learning = Math.min(1, this.learning + dt / SWORD.learnColour);
    if (this.learning < 1) return;
    this.hue = this.trial;
    this.colour = `hsl(${Math.round(this.trial)} 95% 60%)`;
    this.learning = 0;
  }
}
