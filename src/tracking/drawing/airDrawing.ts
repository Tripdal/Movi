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
  /**
   * Lowest height where a line begins, measured from the shoulders. Hanging hands are at about -1. A line that has begun
   * may go lower: the bottom of a large letter is where the hand hangs.
   */
  floor: -0.72,
  start: 1.3,
  /** The hand stands still while it stays within this distance. */
  stillness: 0.085,
  /** A stop this long ends a line that already looks like a clear shape. */
  shortStop: 0.12,
  /** After a stop this long the line may also begin or end here. */
  longStop: 0.3,
  /** After this long a less clear shape is good enough. Longer than people wait in the corners. */
  unclear: 0.5,
  /** After this long nothing more will come. */
  over: 0.9,
  clear: 0.62,
  minLength: 1.1,
  minSize: 0.32,
  maxSeconds: 7,
  /**
   * The hand comes up, waits, draws and sinks again, and nobody says which part is the drawing. So the shape may begin
   * anywhere: every `step` along the way, at most `reach` seconds back. Leaving out a whole line costs `skip`.
   */
  search: { step: 0.12, reach: 4.5, skip: 0.2 },
  /** A hand that is hidden for longer has gone. */
  hidden: 0.3,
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

/**
 * When a bright spot counts as a light in the hand. A lamp on the wall stays where it is while the hand moves on, a light
 * in the hand moves along. `way`: the hand has to move this far to tell, `loose`: how much of that the light may lag behind.
 */
const PROOF = { seconds: 1.2, way: 0.45, loose: 0.3 };

/** Watches bright spots near one hand and says whether they belong to it. */
class LightProof {
  private seen: { t: number; hand: Point; light: Point }[] = [];
  held = false;

  next(hand: Point, light: Point | null, t: number): boolean {
    const { seen } = this;
    if (light) seen.push({ t, hand: { x: hand.x, y: hand.y }, light });
    while (seen.length > 0 && t - seen[0]!.t > PROOF.seconds) seen.shift();
    if (!light || seen.length < 4) return this.held;
    const spread = (value: (s: (typeof seen)[number]) => number) => {
      const all = seen.map(value);
      return Math.max(...all) - Math.min(...all);
    };
    const way = Math.hypot(spread((s) => s.hand.x), spread((s) => s.hand.y));
    if (way < PROOF.way) return this.held;
    this.held = Math.hypot(spread((s) => s.light.x - s.hand.x), spread((s) => s.light.y - s.hand.y)) < way * PROOF.loose;
    return this.held;
  }
}

interface Stroke {
  points: (Point & { t: number })[];
  penLost: number;
  /** Where the hand has been during the last moments. */
  recent: (Point & { t: number })[];
  /** Where the shape may begin or end: at stops, and where the hand comes up or sinks. Times. */
  marks: number[];
  resting: boolean;
  hidden: number;
  /** How much the hand has moved lately. */
  effort: number;
  /** When the line was last compared with the shapes. */
  looked: number;
}

/** Only raising or lowering an arm. Nobody wanted to draw, so nobody has to hear that it was wrong. */
function plain(points: Point[]): boolean {
  const way = points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - points[i]!.x, p.y - points[i]!.y), 0);
  const [xs, ys] = [points.map((p) => p.x), points.map((p) => p.y)];
  return way < 1.7 * Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
}

export class AirDrawing implements DrawingInput {
  enabled = false;
  strategy: DrawingStrategy = 'auto';
  shapes: readonly string[] = [];
  hand: Side = 'right';
  last: Match | null = null;
  /** Each hand has its own line. A hand that only twitches must not keep the other one from drawing. */
  private strokes: Record<Side, Stroke | null> = { left: null, right: null };
  /** From the hand to the light it holds. Eased, so the line never jumps when the light comes or goes. */
  private lamp: Record<Side, { x: number; y: number; dark: number }> = { left: { x: 0, y: 0, dark: 1 }, right: { x: 0, y: 0, dark: 1 } };
  private readonly proof: Record<Side, LightProof> = { left: new LightProof(), right: new LightProof() };
  /** The last moments before a line begins, so its first corner is not cut off. */
  private before: Record<Side, (Point & { t: number })[]> = { left: [], right: [] };

  /** Looking for a light costs time in every picture. While there is none, a few looks per second are enough. */
  wantsLight = true;
  private lookedAt = -Infinity;

  get line(): readonly Point[] {
    return this.strokes[this.hand]?.points ?? [];
  }

  reset(): void {
    this.strokes = { left: null, right: null };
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
      if (this.strokes.left || this.strokes.right || this.before.left.length > 0) this.reset();
      return;
    }
    for (const side of ['left', 'right'] as const) {
      const hand = hands[side];
      const at = this.strategy === 'grip' ? hand : this.withLight(hand, light?.side === side ? light : null, side, t, dt);
      const past = this.before[side];
      if (hand.visible) past.push({ x: at.x, y: at.y, t });
      else past.length = 0;
      while (past.length > 0 && t - past[0]!.t > 0.13) past.shift();
      const pen =
        this.strategy === 'grip' ? extras?.grips?.[side] === 'closed'
        : this.strategy === 'light' ? light?.side === side
        : hand.visible && hand.y > DRAWING.floor && hand.speed > DRAWING.start;
      if (!this.strokes[side] && pen && hand.visible) this.begin(side, t);
      const stroke = this.strokes[side];
      if (stroke) this.follow(stroke, side, hand, at, pen, t, dt, emit);
    }
    this.choose(dt);
    this.wantsLight = this.strategy === 'light' || this.proof.left.held || this.proof.right.held || t - this.lookedAt > 0.18;
    if (this.wantsLight) this.lookedAt = t;
  }

  /** Shows the line of the hand that has moved further lately. */
  private choose(dt: number): void {
    const { left, right } = this.strokes;
    for (const stroke of [left, right]) if (stroke) stroke.effort *= Math.exp(-dt / 1.5);
    const other = this.hand === 'left' ? 'right' : 'left';
    const [mine, theirs] = [this.strokes[this.hand]?.effort ?? -1, this.strokes[other]?.effort ?? -1];
    if (theirs > 0 && theirs > mine * 1.5) this.hand = other;
  }

  private withLight(hand: Readonly<HandState>, spot: Point | null, side: Side, t: number, dt: number): Point {
    const light = this.proof[side].next(hand, spot, t) ? spot : null;
    const lamp = this.lamp[side];
    lamp.dark = light ? 0 : lamp.dark + dt;
    // Between two lines nobody sees a jump, and the new line has to begin exactly at the light.
    const k = light && !this.strokes[side] ? 1 : 1 - Math.exp(-dt / 0.07);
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
    // Movement is noticed a little late, a closed hand or a light almost at once.
    const early = this.strategy === 'auto' ? 0.13 : 0.07;
    const points = this.before[side].filter((p) => p.t < t && p.t >= t - early && p.y > DRAWING.floor);
    this.strokes[side] = { points, penLost: 0, recent: [], marks: [], resting: false, hidden: 0, effort: 0.01, looked: 0 };
    if (!this.strokes[this.hand]) this.hand = side;
  }

  private follow(
    stroke: Stroke,
    side: Side,
    hand: Readonly<HandState>,
    at: Point,
    pen: boolean,
    t: number,
    dt: number,
    emit: (event: PlayerEvent) => void,
  ): void {
    const { points } = stroke;
    const auto = this.strategy === 'auto';
    if (hand.visible) {
      const last = points.at(-1);
      if (last) stroke.effort += Math.hypot(at.x - last.x, at.y - last.y);
      if (last && last.y > DRAWING.floor !== at.y > DRAWING.floor) stroke.marks.push(last.t);
      if (!last || Math.hypot(at.x - last.x, at.y - last.y) > 0.012) points.push({ x: at.x, y: at.y, t });
    }
    while (points.length > 0 && t - points[0]!.t > DRAWING.maxSeconds) points.shift();
    if (!auto) {
      stroke.penLost = pen ? 0 : stroke.penLost + dt;
      if (stroke.penLost > DRAWING.bridge) this.finish(side, points.filter((p) => p.t <= t - stroke.penLost + 0.07), t, emit);
      return;
    }
    const { recent } = stroke;
    stroke.hidden = hand.visible ? 0 : stroke.hidden + dt;
    if (hand.visible) recent.push({ x: hand.x, y: hand.y, t });
    while (recent.length > 0 && t - recent[0]!.t > DRAWING.over + 0.05) recent.shift();
    // Positions tell more than speeds, because a noisy picture makes a resting hand look fast.
    let still = 0;
    for (let i = recent.length - 1; i >= 0; i--) {
      const p = recent[i]!;
      if (Math.hypot(p.x - hand.x, p.y - hand.y) > DRAWING.stillness * (1 + Math.min(0.35, t - p.t))) break;
      still = t - p.t;
    }
    const over = still >= DRAWING.over || stroke.hidden > DRAWING.hidden;
    // Looking takes some milliseconds, so not more often than anybody would notice.
    if ((still >= DRAWING.shortStop && t - stroke.looked > 0.09) || over) {
      stroke.looked = t;
      const best = this.best(stroke, t - still);
      const needed = over || still >= DRAWING.unclear ? 0 : DRAWING.clear;
      if (best?.match.shape && best.match.confidence >= needed) return this.finish(side, best.points, t, emit, best.match);
    }
    if (over) return this.finish(side, points, t, emit);
    if (still >= DRAWING.longStop && !stroke.resting) stroke.marks.push(t - still);
    stroke.resting = still >= DRAWING.longStop;
  }

  /** The clearest shape that ends about now. Whatever came before it was the way to its beginning. */
  private best({ points, marks }: Stroke, stopped: number): { match: Match; points: Point[] } | null {
    if (points.length === 0) return null;
    const { step, reach, skip } = DRAWING.search;
    const now = points.at(-1)!.t;
    const rest = marks.filter((m) => m < now - 0.2).at(-1) ?? 0;
    // The hand may have sunk a little after the last line.
    const ends = new Set([now, stopped, ...marks.filter((m) => now - m < 1)].map((t) => points.findLastIndex((p) => p.t <= t)));
    let best: { match: Match; points: Point[] } | null = null;
    for (const end of ends) {
      let way = 0;
      let tried = Infinity;
      const total = points.slice(1, end + 1).reduce((sum, p, i) => sum + Math.hypot(p.x - points[i]!.x, p.y - points[i]!.y), 0);
      for (let from = 0; from < end - 4; from++) {
        const p = points[from]!;
        const next = points[from + 1]!;
        const resting = Math.abs(p.t - rest) < 0.05;
        if (now - p.t <= reach && (from === 0 || resting || tried >= step)) {
          tried = 0;
          const part = points.slice(from, end + 1);
          if (this.worthLooking(part)) {
            // After a stop nothing has been left out: that is where people begin.
            const match = recognise(part, this.shapes, from === 0 || resting, resting ? 0 : (way / Math.max(total, 1e-6)) * skip);
            if (match.shape && (!best || match.confidence > best.match.confidence)) best = { match, points: part };
          }
        }
        const length = Math.hypot(next.x - p.x, next.y - p.y);
        way += length;
        tried += length;
      }
    }
    return best;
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

  private finish(side: Side, points: Point[], t: number, emit: (event: PlayerEvent) => void, known?: Match): void {
    this.strokes[side] = null;
    if (!this.worthLooking(points)) return;
    const match = known ?? recognise(points, this.shapes);
    if (!match.shape && this.strategy === 'auto' && plain(points)) return;
    this.last = match;
    if (match.shape) {
      this.hand = side;
      this.strokes = { left: null, right: null };
    }
    emit({ type: 'drawn', t: t * 1000, hand: side, shape: match.shape, confidence: match.confidence, line: points.map(({ x, y }) => ({ x, y })) });
  }
}
