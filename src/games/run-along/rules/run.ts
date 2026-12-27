import type { Difficulty } from '../../../engine/game';
import { Kindness } from '../../../engine/kindness';
import { bustle, COURSE, createCourse, type Coin, type Course, type Hurdle } from './course';

/** What the child does right now. Lengths of hands and jump are in torso lengths, from the middle of the shoulders. */
export interface RunBody {
  /** -1 left, 0 middle, 1 right, and everything in between. */
  lane: number;
  crouch: number;
  lift: number;
  /** How hard the child runs on the spot, 0..1. */
  pace: number;
  hands: { x: number; y: number }[];
}

export type RunEvent =
  | { type: 'announce'; hurdle: Hurdle }
  | { type: 'clear'; hurdle: Hurdle }
  | { type: 'bonk'; hurdle: Hurdle; lost: number }
  | { type: 'coin'; coin: Coin }
  | { type: 'finish' };

interface Level {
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
} satisfies Record<Difficulty, Level> & Record<string, unknown>;

export interface RunOptions {
  difficulty: Difficulty;
  seed: number;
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
  private readonly level: Level;
  private readonly kindness: Kindness;
  private t = 0;
  private index = 0;
  /** Hurdles before this one belong to an earlier part of the run. */
  first = 0;
  private announced = -1;
  private coinIndex = 0;
  private slowUntil = -1;
  private last = { jump: -9, duck: -9 };

  constructor(private readonly options: RunOptions) {
    this.course = createCourse(options.difficulty, options.seed);
    this.level = RULES[options.difficulty];
    this.kindness = options.kindness ?? new Kindness();
    this.distance = options.from ?? 0;
    if (!this.distance) return;
    const ready = this.distance + COURSE[options.difficulty].fastest * 3.5;
    const { hurdles, coins } = this.course;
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
    if (body.crouch > this.level.crouch) this.last.duck = this.t;

    const { slowest, fastest } = COURSE[this.options.difficulty];
    const pace = Math.min(1, Math.max(0, body.pace));
    const kind = 1 + (this.kindness.time - 1) * 0.3;
    const phase = 0.82 + 0.18 * Math.max(0, (bustle(this.distance / this.course.length) - 0.68) / 0.32);
    const stumble = this.t < this.slowUntil ? RULES.bonk.speed : 1;
    const wish = ((slowest + (fastest - slowest) * pace) * phase * stumble) / kind;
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
    if (Math.abs(body.lane - lane) > (place === 'path' ? 0.55 : reach)) return false;
    if (place === 'path') return true;
    if (place === 'high') return body.hands.some((h) => h.y > high);
    return body.hands.some((h) => (place === 'left' ? -h.x : h.x) > side);
  }

  private judge(body: RunBody, events: RunEvent[]): void {
    const hurdle = this.next;
    if (!hurdle) return;
    const left = (hurdle.at - this.distance) / Math.max(this.speed, 0.5);
    if (this.announced < hurdle.id && left <= this.level.notice * this.kindness.time) {
      this.announced = hurdle.id;
      events.push({ type: 'announce', hurdle });
    }
    if (left > 0) return;
    const good = this.passes(hurdle, body);
    if (!good && -left < this.level.late * this.kindness.time) return;
    this.index++;
    if (good) {
      this.cleared++;
      this.kindness.success();
      events.push({ type: 'clear', hurdle });
      return;
    }
    const lost = Math.min(this.coins, this.level.lost);
    this.coins -= lost;
    this.bonks++;
    this.slowUntil = this.t + RULES.bonk.seconds;
    this.kindness.miss();
    events.push({ type: 'bonk', hurdle, lost });
  }

  private passes({ answer, lanes }: Hurdle, body: RunBody): boolean {
    const early = this.level.early * this.kindness.time;
    if (answer === 'jump') return this.t - this.last.jump < early;
    if (answer === 'duck') return this.t - this.last.duck < early;
    return lanes.every((l) => Math.abs(body.lane - l) >= this.level.width);
  }
}
