import type { Difficulty } from '../../../engine/game';
import { Kindness } from '../../../engine/kindness';
import { seeded } from '../../../engine/scatter';
import { FEARS, SPELLS, STARTER, type EnemyKind, type Spell, type SpellId } from './spells';

/** What the player does right now. */
export interface BodyNow {
  /** Side step, -1 to 1. */
  lane: number;
  crouch: number;
  lift: number;
}

export interface Enemy {
  id: number;
  kind: EnemyKind;
  life: number;
  /** Metres to the side and ahead of the player. */
  x: number;
  ahead: number;
  fears: SpellId;
  /** Seconds until it stands in its place. */
  arriving: number;
  /** Seconds during which it is dizzy and cannot attack. */
  dizzy: number;
}

export type AttackKind = 'ball' | 'roll' | 'swoop' | 'sweep' | 'splash';

export interface Attack {
  kind: AttackKind;
  from: Enemy;
  /** Where it will land, in metres to the side. */
  x: number;
  total: number;
  /** Seconds until it lands. */
  left: number;
  answer: 'duck' | 'aside';
}

export type BattleEvent =
  | { type: 'arrive'; enemy: Enemy }
  | { type: 'cast'; spell: Spell; targets: Enemy[] }
  | { type: 'resting'; spell: Spell }
  | { type: 'hit'; enemy: Enemy; spell: Spell | null; strong: boolean }
  | { type: 'pop'; enemy: Enemy }
  | { type: 'attack'; attack: Attack }
  | { type: 'avoided'; attack: Attack; by: 'duck' | 'aside' | 'shield' }
  | { type: 'splat'; attack: Attack }
  | { type: 'won' };

interface Rules {
  /** Seconds between the announcement and the hit. */
  warn: number;
  /** Seconds between two attacks. */
  pause: number;
  crouch: number;
  /** Metres to step aside. */
  aside: number;
  /** Share of the damage that a wrong spell does. */
  tickle: number;
  boss: number;
}

export const RULES: Record<Difficulty, Rules> = {
  small: { warn: 2.8, pause: 4.6, crouch: 0.22, aside: 0.3, tickle: 0.5, boss: 4 },
  medium: { warn: 2.1, pause: 3.2, crouch: 0.32, aside: 0.4, tickle: 0.34, boss: 6 },
  big: { warn: 1.5, pause: 2.1, crouch: 0.4, aside: 0.5, tickle: 0.25, boss: 8 },
};

const ATTACKS: Record<EnemyKind, AttackKind[]> = { bucket: ['ball'], straw: ['roll'], umbrella: ['swoop'], boss: ['sweep', 'splash'] };
const DUCKED: AttackKind[] = ['swoop', 'sweep'];
/** A clear side step moves the hero this many metres. */
export const STEP = 1.1;
/** A movement that ended this long ago still counts, and one that comes this much too late does too. Cameras are slow. */
const EARLY = 0.45;
const LATE = 0.14;
const AT_ONCE = 3;
/** Nobody stands exactly in the middle: the hero would hide them. */
const SLOTS = [1.05, -1.15, 2.9];
const ARRIVE = 1.1;

export interface BattleOptions {
  wave: EnemyKind[];
  difficulty: Difficulty;
  seed: number;
  kindness?: Kindness;
  /** The spells that are ready. The boss only asks for these. */
  spells?: SpellId[];
}

/** One stop of a quest: who stands where, who is hit, and when an attack lands. Knows nothing about pictures. */
export class Battle {
  readonly enemies: Enemy[] = [];
  attack: Attack | null = null;
  /** Seconds of protection that are left. */
  shield = 0;
  won = false;
  protected readonly rules: Rules;
  protected readonly random: () => number;
  protected readonly kindness: Kindness;
  private readonly waiting: EnemyKind[];
  private readonly wishes: SpellId[];
  private readonly rests = new Map<SpellId, number>();
  private readonly flying: { left: number; spell: Spell; targets: Enemy[] }[] = [];
  private nextAttack: number;
  private nextArrival = 0.2;
  private ids = 0;
  private turn = 0;
  private safe: { by: 'duck' | 'aside'; ago: number } | null = null;

  constructor({ wave, difficulty, seed, kindness = new Kindness(), spells = STARTER }: BattleOptions) {
    this.rules = RULES[difficulty];
    this.kindness = kindness;
    this.random = seeded(seed);
    this.waiting = [...wave];
    this.wishes = spells.filter((id) => SPELLS[id].reach !== 'self');
    this.nextAttack = this.rules.pause + 1.5;
  }

  /** 0 = ready, 1 = just used. */
  rest(id: SpellId): number {
    return (this.rests.get(id) ?? 0) / SPELLS[id].rest;
  }

  cast(id: SpellId): BattleEvent[] {
    const spell = SPELLS[id];
    if (this.rest(id) > 0) return [{ type: 'resting', spell }];
    this.rests.set(id, spell.rest);
    if (spell.reach === 'self') {
      this.shield = spell.guards!;
      return [{ type: 'cast', spell, targets: [] }];
    }
    const near = this.enemies.filter((e) => e.arriving < 0.4 && e.life > 0);
    const targets = spell.reach === 'all' ? near : near.sort((a, b) => Number(b.fears === id) - Number(a.fears === id) || a.ahead - b.ahead).slice(0, 1);
    this.flying.push({ left: spell.flight, spell, targets });
    return [{ type: 'cast', spell, targets }];
  }

  update(dt: number, body: BodyNow): BattleEvent[] {
    const events: BattleEvent[] = [];
    this.shield = Math.max(0, this.shield - dt);
    for (const [id, left] of this.rests) this.rests.set(id, Math.max(0, left - dt));
    this.arrive(dt, events);
    for (const e of this.enemies) e.dizzy = Math.max(0, e.dizzy - dt);
    for (const shot of this.flying) {
      shot.left -= dt;
      if (shot.left <= 0) for (const enemy of shot.targets) this.hit(enemy, shot.spell, events);
    }
    this.flying.splice(0, Infinity, ...this.flying.filter((s) => s.left > 0));
    this.fight(dt, body, events);
    if (!this.won && this.waiting.length === 0 && this.enemies.length === 0) {
      this.won = true;
      this.attack = null;
      events.push({ type: 'won' });
    }
    return events;
  }

  private arrive(dt: number, events: BattleEvent[]): void {
    for (const e of this.enemies) e.arriving = Math.max(0, e.arriving - dt);
    this.nextArrival -= dt;
    if (this.waiting.length === 0 || this.enemies.length >= AT_ONCE || this.nextArrival > 0) return;
    const kind = this.waiting.shift()!;
    const boss = kind === 'boss';
    const slot = SLOTS.find((x) => !this.enemies.some((e) => Math.abs(e.x - x) < 0.9)) ?? 0;
    const enemy: Enemy = {
      id: this.ids++, kind, life: boss ? this.rules.boss : 1, x: boss ? 0 : slot + (this.random() - 0.5) * 0.4, ahead: boss ? 6.6 : 4.5 + this.random() * 0.6 + (slot === 0 ? 0.7 : 0),
      fears: boss ? this.wish(null) : FEARS[kind], arriving: ARRIVE, dizzy: 0,
    };
    this.nextArrival = 0.55;
    this.enemies.push(enemy);
    events.push({ type: 'arrive', enemy });
  }

  private wish(last: SpellId | null): SpellId {
    const others = this.wishes.filter((s) => s !== last && this.rest(s) < 0.2);
    return others[Math.floor(this.random() * others.length)] ?? this.wishes.find((s) => s !== last) ?? this.wishes[0]!;
  }

  private hit(enemy: Enemy, spell: Spell, events: BattleEvent[]): void {
    if (enemy.life <= 0) return;
    const strong = spell.id === enemy.fears || (spell.reach === 'all' && enemy.kind !== 'boss');
    enemy.life -= strong ? 1 : this.rules.tickle;
    enemy.dizzy = strong ? 1.6 : 0.8;
    events.push({ type: 'hit', enemy, spell, strong });
    if (strong) this.kindness.success();
    if (enemy.life > 0.01) {
      if (enemy.kind === 'boss' && strong) enemy.fears = this.wish(enemy.fears);
      return;
    }
    enemy.life = 0;
    this.enemies.splice(this.enemies.indexOf(enemy), 1);
    if (this.attack?.from === enemy) {
      this.attack = null;
      this.nextAttack = this.rules.pause * 0.7;
    }
    events.push({ type: 'pop', enemy });
  }

  private fight(dt: number, body: BodyNow, events: BattleEvent[]): void {
    const { attack, rules } = this;
    if (!attack) {
      this.nextAttack -= dt;
      const able = this.enemies.filter((e) => e.arriving === 0 && e.dizzy === 0);
      if (this.nextAttack > 0 || able.length === 0) return;
      const from = able[this.turn++ % able.length]!;
      const kinds = ATTACKS[from.kind];
      const kind = kinds[this.turn % kinds.length]!;
      const total = rules.warn * this.kindness.time;
      this.attack = { kind, from, x: Math.max(-1, Math.min(1, body.lane)) * STEP, total, left: total, answer: DUCKED.includes(kind) ? 'duck' : 'aside' };
      this.safe = null;
      events.push({ type: 'attack', attack: this.attack });
      return;
    }
    attack.left -= dt;
    const avoiding = attack.answer === 'duck' ? body.crouch > rules.crouch : Math.abs(body.lane * STEP - attack.x) > rules.aside;
    if (avoiding) this.safe = { by: attack.answer, ago: 0 };
    else if (this.safe) this.safe.ago += dt;
    if (attack.left > -LATE) return;
    this.attack = null;
    this.nextAttack = rules.pause * (0.8 + this.random() * 0.4) * Math.sqrt(this.kindness.time);
    const by = this.shield > 0 ? 'shield' : this.safe && this.safe.ago < EARLY + LATE ? this.safe.by : null;
    if (by) {
      this.kindness.success();
      events.push({ type: 'avoided', attack, by });
    } else {
      this.kindness.miss();
      events.push({ type: 'splat', attack });
    }
  }
}
