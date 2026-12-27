import type { HandState, PlayerEvent, Side } from '../playerInput';
import type { FrameExtras } from '../types';
import { recognise, type Match, type Point } from './recogniser';

/**
 * How the player shows where a line begins and ends.
 * - `auto`: by moving. A quick, wide movement begins, a short stop ends. If the hand holds a light, the line follows it.
 * - `grip`: draws while the hand is closed or a finger points.
 * - `light`: draws while the light of a wand is on.
 */
export type DrawingStrategy = 'auto' | 'grip' | 'light';

/** Lengths in torso lengths, times in seconds. */
export const DRAWING = {
  /** Lowest height where drawing happens, measured from the shoulders. Hanging hands are at about -1. */
  floor: -0.72,
  start: 1.3,
  /** The hand stands still while it stays within this distance. */
  stillness: 0.085,
  /** A stop this long ends a line that already looks like a clear shape. */
  shortStop: 0.12,
  /** A stop this long always ends it. Longer than children wait in the corners. */
  longStop: 0.3,
  clear: 0.62,
  minLength: 1.1,
  minSize: 0.32,
  maxSeconds: 6,
  /** Closed hands are missed for a moment now and then. */
  bridge: 0.14,
};

export interface DrawingInput {
  enabled: boolean;
  strategy: DrawingStrategy;
  /** The shapes that count right now. At most five keeps them easy to tell apart. */
  shapes: readonly string[];
  /** The line so far, relative to the middle of the shoulders. Empty while nothing is drawn. */
  readonly line: readonly Point[];
  readonly hand: Side;
  /** What the last line looked like, for the test screen. */
  readonly last: Match | null;
}

interface Stroke {
  points: (Point & { t: number })[];
  penLost: number;
  /** Where the hand has been during the last moments. */
  recent: (Point & { t: number })[];
}

export class AirDrawing implements DrawingInput {
  enabled = false;
  strategy: DrawingStrategy = 'auto';
  shapes: readonly string[] = [];
  hand: Side = 'right';
  last: Match | null = null;
  private stroke: Stroke | null = null;
  /** The last moments before a line begins, so its first corner is not cut off. */
  /** From the hand to the light it holds. Eased, so the line never jumps when the light comes or goes. */
  private lamp: Record<Side, { x: number; y: number; dark: number }> = { left: { x: 0, y: 0, dark: 1 }, right: { x: 0, y: 0, dark: 1 } };
  private before: Record<Side, (Point & { t: number })[]> = { left: [], right: [] };

  get line(): readonly Point[] {
    return this.stroke?.points ?? [];
  }

  reset(): void {
    this.stroke = null;
    this.before = { left: [], right: [] };
  }

  /** `light` is relative to the middle of the shoulders, like the hands. */
  update(
    hands: Readonly<Record<Side, HandState>>,
    extras: FrameExtras | undefined,
    light: (Point & { side: Side }) | null,
    t: number,
    dt: number,
    emit: (event: PlayerEvent) => void,
  ): void {
    if (!this.enabled || this.shapes.length === 0) {
      if (this.stroke || this.before.left.length > 0) this.reset();
      return;
    }
    for (const side of ['left', 'right'] as const) {
      const hand = hands[side];
      const at = this.strategy === 'grip' ? hand : this.withLight(hand, light?.side === side ? light : null, side, dt);
      const past = this.before[side];
      if (hand.visible) past.push({ x: at.x, y: at.y, t });
      else past.length = 0;
      while (past.length > 0 && t - past[0]!.t > 0.13) past.shift();
      const pen =
        this.strategy === 'grip' ? extras?.grips?.[side] === 'closed'
        : this.strategy === 'light' ? light?.side === side
        : hand.visible && hand.y > DRAWING.floor && hand.speed > DRAWING.start;
      if (!this.stroke && pen && hand.visible) this.begin(side, t);
      if (this.stroke && this.hand === side) this.follow(this.stroke, hand, at, pen, t, dt, emit);
    }
  }

  private withLight(hand: Readonly<HandState>, light: Point | null, side: Side, dt: number): Point {
    const lamp = this.lamp[side];
    lamp.dark = light ? 0 : lamp.dark + dt;
    // Between two lines nobody sees a jump, and the new line has to begin exactly at the light.
    const k = light && !this.stroke ? 1 : 1 - Math.exp(-dt / 0.07);
    if (light) {
      lamp.x += (light.x - hand.x - lamp.x) * k;
      lamp.y += (light.y - hand.y - lamp.y) * k;
    } else if (lamp.dark > 0.4) {
      lamp.x -= lamp.x * k;
      lamp.y -= lamp.y * k;
    }
    return { x: hand.x + lamp.x, y: hand.y + lamp.y };
  }

  private begin(side: Side, t: number): void {
    this.hand = side;
    // Movement is noticed a little late, a closed hand or a light almost at once.
    const early = this.strategy === 'auto' ? 0.13 : 0.07;
    const points = this.before[side].filter((p) => p.t < t && p.t >= t - early && p.y > DRAWING.floor);
    this.stroke = { points, penLost: 0, recent: [] };
  }

  private follow(
    stroke: Stroke,
    hand: Readonly<HandState>,
    at: Point,
    pen: boolean,
    t: number,
    dt: number,
    emit: (event: PlayerEvent) => void,
  ): void {
    const { points } = stroke;
    const auto = this.strategy === 'auto';
    if (hand.visible && (!auto || hand.y > DRAWING.floor)) {
      const last = points.at(-1);
      if (!last || Math.hypot(at.x - last.x, at.y - last.y) > 0.012) points.push({ x: at.x, y: at.y, t });
    }
    while (points.length > 0 && t - points[0]!.t > DRAWING.maxSeconds) points.shift();
    if (!auto) {
      stroke.penLost = pen ? 0 : stroke.penLost + dt;
      if (stroke.penLost > DRAWING.bridge) this.finish(points.filter((p) => p.t <= t - stroke.penLost + 0.07), t, emit);
      return;
    }
    const left = !hand.visible || hand.y < DRAWING.floor;
    const { recent } = stroke;
    recent.push({ x: hand.x, y: hand.y, t });
    while (t - recent[0]!.t > DRAWING.longStop + 0.05) recent.shift();
    // Positions tell more than speeds, because a noisy picture makes a resting hand look fast.
    let still = 0;
    for (let i = recent.length - 1; i >= 0; i--) {
      const p = recent[i]!;
      if (Math.hypot(p.x - hand.x, p.y - hand.y) > DRAWING.stillness * (1 + (t - p.t))) break;
      still = t - p.t;
    }
    if (left || still >= DRAWING.longStop) {
      this.finish(points, t, emit);
    } else if (still >= DRAWING.shortStop && this.worthLooking(points)) {
      const match = recognise(points, this.shapes);
      if (match.shape && match.confidence >= DRAWING.clear) this.finish(points, t, emit, match);
    }
  }

  private worthLooking(points: Point[]): boolean {
    if (points.length < 6) return false;
    let length = 0;
    let [left, right, low, high] = [Infinity, -Infinity, Infinity, -Infinity];
    points.forEach((p, i) => {
      if (i > 0) length += Math.hypot(p.x - points[i - 1]!.x, p.y - points[i - 1]!.y);
      [left, right, low, high] = [Math.min(left, p.x), Math.max(right, p.x), Math.min(low, p.y), Math.max(high, p.y)];
    });
    return length >= DRAWING.minLength && Math.min(right - left, high - low) >= DRAWING.minSize;
  }

  private finish(points: Point[], t: number, emit: (event: PlayerEvent) => void, known?: Match): void {
    this.stroke = null;
    if (!this.worthLooking(points)) return;
    const match = known ?? recognise(points, this.shapes);
    this.last = match;
    emit({ type: 'drawn', t: t * 1000, hand: this.hand, shape: match.shape, confidence: match.confidence, line: points.map(({ x, y }) => ({ x, y })) });
  }
}
