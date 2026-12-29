import type { Difficulty } from '../../../engine/game';
import { Kindness } from '../../../engine/kindness';
import { bustle, courseSpeed, createCourse, FLIGHT, SLEDGE, type Coin, type Course, type Hurdle, type Part, type Speed } from './course';
import { LEVELS, type Level, type LevelId } from './levels';

/** What the child does right now. Lengths of hands and jump are in torso lengths, from the middle of the shoulders. */
export interface RunBody {
  /** -1 left, 0 middle, 1 right, and everything in between. */
  lane: number;
  crouch: number;
  lift: number;
  /** How hard the child runs on the spot, 0..1. */
  pace: number;
  hands: { x: number; y: number }[];
  /** An arm has just swung hard. */
  swing?: boolean;
}

export type RunEvent =
  | { type: 'announce'; hurdle: Hurdle }
  | { type: 'clear'; hurdle: Hurdle }
  | { type: 'bonk'; hurdle: Hurdle; lost: number }
  | { type: 'coin'; coin: Coin }
  /** Something nice was not used. It costs nothing. */
  | { type: 'skip'; hurdle: Hurdle }
  | { type: 'smash'; hurdle: Hurdle; won: number }
  | { type: 'fly'; kind: 'jelly' | 'leap' }
  | { type: 'part'; part: Part }
  | { type: 'partEnd'; part: Part }
  | { type: 'escape'; won: number }
  | { type: 'caught'; lost: number }
  | { type: 'perfect'; won: number }
  | { type: 'finish' };

interface Rules {
  /** Seconds between the announcement and the hurdle. */
  notice: number;
  /** A jump or a duck counts if it happened at most this many seconds before the hurdle … */
  early: number;
  /** … or this many seconds after it, because the camera needs a moment to see it. */
  late: number;
  crouch: number;
  /** How close to a blocked lane still hurts, in lanes. */
  width: number;
  lost: number;
}

/** First guesses. They have to be set again after watching real children. */
export const RULES = {
  small: { notice: 3.1, early: 0.7, late: 0.18, crouch: 0.25, width: 0.32, lost: 2 },
  medium: { notice: 2.3, early: 0.5, late: 0.15, crouch: 0.35, width: 0.4, lost: 3 },
  big: { notice: 1.7, early: 0.38, late: 0.12, crouch: 0.45, width: 0.47, lost: 4 },
  lift: 0.05,
  /** Part of the speed that is left right after a bonk, and how long that lasts. */
  bonk: { speed: 0.5, seconds: 0.9 },
  hand: { high: 0.45, side: 0.72, reach: 0.9 },
  /** Arms are wings when both hands are this far out and not lower than this. */
  wings: { out: 0.62, low: -0.45, rise: 1.5, sink: 0.8 },
  /** Light per second while a hand is up, and how fast it fades. Hidden coins come from `enough` on. */
  light: { rise: 2.4, fade: 0.14, enough: 0.32 },
  /** The boulder rolls as fast as a child that runs with `pace`. It needs about `seconds` to reach one that stands still. */
  chase: { pace: 0.42, seconds: 5.5, start: 0.25, lost: 3, won: 5 },
  smash: 3,
  perfect: 5,
} satisfies Record<Difficulty, Rules> & Record<string, unknown>;

export interface RunOptions {
  difficulty: Difficulty;
  seed: number;
  level?: LevelId;
  speed?: Speed;
  kindness?: Kindness;
  /** Metres that have been run before a break. */
  from?: number;
}

/** The whole game without a single picture: where the hero is, what comes next and what it cost. */
export class Run {
  readonly course: Course;
  distance = 0;
  speed = 0;
  coins = 0;
  cleared = 0;
  bonks = 0;
  finished = false;
  /** The special stretch that the hero is in. */
  part: Part | null = null;
  /** Height of a long flight, 0..1. A normal hop is not part of the rules. */
  air = 0;
  /** Light in a raised hand, 0..1. */
  light = 0;
  /** How close the boulder is, 0..1. */
  danger = 0;
  readonly level: Level & { id: LevelId };
  readonly pace: ReturnType<typeof courseSpeed>;
  private readonly rules: Rules;
  private readonly kindness: Kindness;
  private t = 0;
  private index = 0;
  /** Hurdles before this one belong to an earlier part of the run. */
  first = 0;
  private announced = -1;
  private coinIndex = 0;
  private slowUntil = -1;
  private last = { jump: -9, duck: -9, swing: -9 };
  private flight: { t: number; seconds: number } | null = null;
  private wasUp = false;
  private caught = false;
  private slips = 0;

  constructor(options: RunOptions) {
    const { difficulty, seed, level = 'meadow', speed = 'medium' } = options;
    this.course = createCourse(difficulty, seed, level, speed);
    this.level = { id: level, ...LEVELS[level] };
    this.pace = courseSpeed(difficulty, speed);
    this.rules = RULES[difficulty];
    this.kindness = options.kindness ?? new Kindness();
    this.distance = options.from ?? 0;
    if (!this.distance) return;
    const { hurdles, coins, parts } = this.course;
    // Nobody wakes up in the middle of a special stretch.
    const inside = parts.find((p) => this.distance >= p.from - 1 && this.distance <= p.to);
    if (inside) this.distance = Math.max(0, inside.from - this.pace.fastest * 3.6);
    const ready = this.distance + this.pace.fastest * 3.5;
    this.index = this.first = hurdles.filter((h) => h.at < ready).length;
    this.coinIndex = coins.filter((c) => c.at < this.distance).length;
  }

  /** The hurdle that has not been decided yet. */
  get next(): Hurdle | null {
    return this.course.hurdles[this.index] ?? null;
  }

  /** One star for arriving, one for half of the coins or hurdles, one for nearly all hurdles. */
  get stars(): 1 | 2 | 3 {
    const share = this.cleared / Math.max(1, this.course.hurdles.length - this.first);
    return share >= 0.85 ? 3 : share >= 0.5 || this.coins >= this.course.coins.length / 2 ? 2 : 1;
  }

  update(dt: number, body: RunBody): RunEvent[] {
    if (this.finished) return [];
    const events: RunEvent[] = [];
    this.t += dt;
    if (body.lift > RULES.lift) this.last.jump = this.t;
    if (body.crouch > this.rules.crouch) this.last.duck = this.t;
    if (body.swing) this.last.swing = this.t;
    this.special(dt, body, events);

    const { slowest, fastest } = this.pace;
    const pace = Math.min(1, Math.max(0, body.pace));
    const kind = 1 + (this.kindness.time - 1) * 0.3;
    const phase = 0.82 + 0.18 * Math.max(0, (bustle(this.distance / this.course.length) - 0.68) / 0.32);
    const stumble = this.t < this.slowUntil ? RULES.bonk.speed : 1;
    // Nobody has to run on a sledge or in the air.
    const carried = this.flight ? 1 : this.part?.kind === 'sledge' ? SLEDGE : this.part?.kind === 'glide' ? 1 : 0;
    const wish = ((carried > 0 ? fastest * carried : (slowest + (fastest - slowest) * pace) * phase) * stumble) / kind;
    this.speed += (wish - this.speed) * Math.min(1, dt * (stumble < 1 ? 9 : 2.2));
    this.distance += this.speed * dt;

    this.collect(body, events);
    this.judge(body, events);
    if (this.distance >= this.course.length) {
      this.finished = true;
      events.push({ type: 'finish' });
    }
    return events;
  }

  private collect(body: RunBody, events: RunEvent[]): void {
    const { coins } = this.course;
    while (this.coinIndex < coins.length && coins[this.coinIndex]!.at <= this.distance) {
      const coin = coins[this.coinIndex++]!;
      if (!this.reaches(coin, body)) continue;
      this.coins++;
      events.push({ type: 'coin', coin });
    }
  }

  private reaches({ place, lane }: Coin, body: RunBody): boolean {
    const { high, side, reach } = RULES.hand;
    // Fireflies come to the light by themselves.
    if (place === 'glow') return this.light > RULES.light.enough;
    if (Math.abs(body.lane - lane) > (place === 'path' || place === 'air' ? 0.55 : reach)) return false;
    if (place === 'path') return true;
    if (place === 'air') return this.air > 0.3;
    if (place === 'high') return body.hands.some((h) => h.y > high);
    return body.hands.some((h) => (place === 'left' ? -h.x : h.x) > side);
  }

  private judge(body: RunBody, events: RunEvent[]): void {
    const hurdle = this.next;
    if (!hurdle) return;
    const left = (hurdle.at - this.distance) / Math.max(this.speed, 0.5);
    if (this.announced < hurdle.id && left <= this.rules.notice * this.kindness.time) {
      this.announced = hurdle.id;
      events.push({ type: 'announce', hurdle });
    }
    if (left > 0) return;
    const good = this.passes(hurdle, body);
    if (!good && -left < this.rules.late * this.kindness.time) return;
    this.index++;
    if (good) {
      this.cleared++;
      this.kindness.success();
      events.push({ type: 'clear', hurdle });
      if (hurdle.kind === 'jelly') this.fly('jelly', events);
      if (hurdle.answer === 'smash') {
        this.coins += RULES.smash;
        events.push({ type: 'smash', hurdle, won: RULES.smash });
      }
      return;
    }
    // Jelly is a gift. Who runs around it only misses the flight.
    if (hurdle.kind === 'jelly') {
      events.push({ type: 'skip', hurdle });
      return;
    }
    this.slips++;
    this.stumble(this.rules.lost, (lost) => events.push({ type: 'bonk', hurdle, lost }));
  }

  private stumble(most: number, tell: (lost: number) => void): void {
    const lost = Math.min(this.coins, most);
    this.coins -= lost;
    this.bonks++;
    this.slowUntil = this.t + RULES.bonk.seconds;
    this.kindness.miss();
    tell(lost);
  }

  private fly(kind: 'jelly' | 'leap', events: RunEvent[]): void {
    this.flight = { t: 0, seconds: FLIGHT[kind] };
    events.push({ type: 'fly', kind });
  }

  /** What is different in this level: flying, light and the boulder. */
  private special(dt: number, body: RunBody, events: RunEvent[]): void {
    const now = this.course.parts.find((p) => this.distance >= p.from && this.distance < p.to) ?? null;
    if (now !== this.part) {
      if (this.part) this.leave(this.part, events);
      this.part = now;
      if (now) {
        this.slips = 0;
        this.caught = false;
        this.danger = now.kind === 'chase' ? RULES.chase.start : 0;
        events.push({ type: 'part', part: now });
      }
    }

    // On the moon every jump is a long one.
    const up = body.lift > RULES.lift;
    if (this.level.idea === 'leap' && up && !this.wasUp && !this.flight) this.fly('leap', events);
    this.wasUp = up;
    if (this.flight) {
      this.flight.t += dt;
      const share = this.flight.t / this.flight.seconds;
      this.air = share >= 1 ? 0 : Math.sin(share * Math.PI) ** 0.8;
      if (share >= 1) this.flight = null;
    } else if (now?.kind === 'glide' && spread(body)) {
      this.air += (1 - this.air) * Math.min(1, dt * RULES.wings.rise);
    } else {
      this.air = Math.max(0, this.air - dt * RULES.wings.sink);
    }

    const { rise, fade } = RULES.light;
    const lit = this.level.idea === 'treasure' && body.hands.some((h) => h.y > RULES.hand.high);
    this.light = Math.min(1, Math.max(0, this.light + dt * (lit ? rise : -fade)));

    if (now?.kind === 'chase' && !this.caught) {
      const { pace, seconds, start, lost } = RULES.chase;
      const drift = (pace - Math.min(1, body.pace)) / pace;
      this.danger = Math.max(0, this.danger + ((1 - start) / (seconds * this.kindness.time)) * dt * drift);
      if (this.danger >= 1) {
        this.caught = true;
        this.stumble(lost, (gone) => events.push({ type: 'caught', lost: gone }));
      }
    }
  }

  private leave(part: Part, events: RunEvent[]): void {
    const win = (won: number) => {
      this.coins += won;
      return won;
    };
    events.push({ type: 'partEnd', part });
    if (part.kind === 'chase' && !this.caught) events.push({ type: 'escape', won: win(RULES.chase.won) });
    if (part.kind === 'dance' && this.slips === 0) events.push({ type: 'perfect', won: win(RULES.perfect) });
  }

  private passes({ answer, lanes }: Hurdle, body: RunBody): boolean {
    const early = this.rules.early * this.kindness.time;
    if (answer === 'jump') return this.t - this.last.jump < early || (this.flight !== null && this.air > 0.2);
    if (answer === 'smash') return this.t - this.last.swing < early * 1.4;
    if (answer === 'duck') return this.t - this.last.duck < early;
    return lanes.every((l) => Math.abs(body.lane - l) >= this.rules.width);
  }
}

/** Both arms out to the sides, like wings. */
export function spread({ hands }: Pick<RunBody, 'hands'>): boolean {
  const { out, low } = RULES.wings;
  return [-1, 1].every((s) => hands.some((h) => h.x * s > out && h.y > low));
}
