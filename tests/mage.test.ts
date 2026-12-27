import { describe, expect, test } from 'vitest';
import { Kindness } from '../src/engine/kindness';
import { Battle, type BattleEvent, type BodyNow } from '../src/games/mage/rules/battle';
import { Lifter, type Loose } from '../src/games/mage/rules/lifter';
import { QUEST, SPELLS, spellOf, STARTER } from '../src/games/mage/rules/spells';
import { BUILDINGS, nextPiece, pay, place, type VillageState } from '../src/games/mage/rules/village';

const STILL: BodyNow = { lane: 0, crouch: 0, lift: 0 };
type Doing = (t: number, battle: Battle) => Partial<BodyNow> | undefined;

function run(battle: Battle, seconds: number, doing: Doing = () => undefined, fps = 60) {
  const events: (BattleEvent & { at: number })[] = [];
  for (let t = 0; t < seconds; t += 1 / fps) {
    const now = { ...STILL, ...(doing(t, battle) ?? {}) };
    for (const e of battle.update(1 / fps, now)) events.push({ ...e, at: t });
  }
  return { events, count: (type: BattleEvent['type']) => events.filter((e) => e.type === type).length };
}
const battle = (wave: ConstructorParameters<typeof Battle>[0]['wave'], more: Partial<ConstructorParameters<typeof Battle>[0]> = {}) =>
  new Battle({ wave, difficulty: 'medium', seed: 3, ...more });

describe('kindness', () => {
  test('gives more time after two misses in a row and takes it back slowly', () => {
    const k = new Kindness();
    k.miss();
    expect(k.time).toBe(1);
    k.miss();
    expect(k.time).toBeGreaterThan(1.15);
    for (let i = 0; i < 20; i++) k.miss();
    expect(k.time).toBeLessThanOrEqual(1.8);
    for (let i = 0; i < 30; i++) k.success();
    expect(k.time).toBe(1);
  });
});

describe('spells', () => {
  test('every spell has its own shape and colour, and five are ready from the start', () => {
    const all = Object.values(SPELLS);
    expect(new Set(all.map((s) => s.shape)).size).toBe(all.length);
    expect(STARTER).toEqual(['shield', 'lightning', 'fire', 'meteor', 'wind']);
    expect(spellOf('triangle')!.id).toBe('fire');
    expect(spellOf('nothing')).toBeNull();
  });
});

describe('battle', () => {
  test('the right spell pops an enemy, a wrong one only tickles', () => {
    const right = battle(['straw']);
    run(right, 2);
    expect(right.cast('fire').map((e) => e.type)).toContain('cast');
    expect(run(right, 1.5).count('pop')).toBe(1);
    expect(right.won).toBe(true);

    const wrong = battle(['straw']);
    run(wrong, 2);
    wrong.cast('wind');
    const { events } = run(wrong, 1.5);
    expect(events.find((e) => e.type === 'hit')).toMatchObject({ strong: false });
    expect(wrong.won).toBe(false);
  });

  test('any spell wins in the end, so nobody is stuck', () => {
    const b = battle(['bucket']);
    const { count } = run(b, 25, (t, x) => void (t > 2 && x.cast('wind')));
    expect(count('pop')).toBe(1);
  });

  test('a spell looks for the enemy that fears it', () => {
    const b = battle(['bucket', 'straw', 'umbrella']);
    run(b, 2.5);
    b.cast('wind');
    const { events } = run(b, 1.5);
    const popped = events.find((e) => e.type === 'pop');
    expect(popped && 'enemy' in popped && popped.enemy.kind).toBe('umbrella');
  });

  test('the meteor reaches everyone, and needs a long rest afterwards', () => {
    const b = battle(['bucket', 'straw', 'umbrella']);
    run(b, 2.5);
    b.cast('meteor');
    expect(run(b, 2.5).count('pop')).toBe(3);
    expect(b.rest('meteor')).toBeGreaterThan(0.3);
    expect(b.cast('meteor').map((e) => e.type)).toEqual(['resting']);
  });

  test('every attack is announced with enough time, and more for small children', () => {
    for (const [difficulty, least] of [['small', 2.4], ['medium', 1.7], ['big', 1.2]] as const) {
      const { events } = run(battle(['bucket', 'straw', 'umbrella'], { difficulty }), 40);
      const starts = events.filter((e) => e.type === 'attack');
      const ends = events.filter((e) => e.type === 'splat' || e.type === 'avoided');
      expect(ends.length).toBeGreaterThan(2);
      ends.forEach((e, i) => expect(e.at - starts[i]!.at).toBeGreaterThan(least));
      // One at a time, with a pause in between.
      starts.slice(1).forEach((s, i) => expect(s.at - ends[i]!.at).toBeGreaterThan(1));
    }
  });

  test('stepping aside, ducking and the shield protect, standing still does not', () => {
    const dodge = run(battle(['bucket']), 30, (_, b) => ({ lane: b.attack && b.attack.x > -0.2 ? -0.8 : 0.8 }));
    expect(dodge.count('splat')).toBe(0);
    expect(dodge.count('avoided')).toBeGreaterThan(2);

    const duck = run(battle(['umbrella']), 30, (_, b) => ({ crouch: b.attack ? 0.8 : 0 }));
    expect(duck.count('splat')).toBe(0);
    expect(duck.count('avoided')).toBeGreaterThan(2);
    expect(run(battle(['umbrella']), 30, () => ({ lane: 0.9 })).count('splat')).toBeGreaterThan(2);

    const shield = run(battle(['bucket']), 30, (_, b) => void (b.attack && b.cast('shield')));
    expect(shield.count('splat')).toBe(0);
    expect(shield.events.find((e) => e.type === 'avoided')).toMatchObject({ by: 'shield' });

    expect(run(battle(['bucket']), 30).count('splat')).toBeGreaterThan(2);
  });

  test('ducking a moment too early or too late still counts', () => {
    const b = battle(['umbrella']);
    const { count } = run(b, 12, (_, x) => ({ crouch: x.attack && x.attack.left < 0.45 && x.attack.left > 0.2 ? 0.8 : 0 }));
    expect(count('avoided')).toBeGreaterThan(0);
    expect(count('splat')).toBe(0);
  });

  test('several hits in a row give more time to react', () => {
    const kindness = new Kindness();
    const b = battle(['bucket'], { kindness });
    const { events } = run(b, 40);
    const starts = events.filter((e) => e.type === 'attack').map((e) => e.at);
    const ends = events.filter((e) => e.type === 'splat').map((e) => e.at);
    expect(ends[4]! - starts[4]!).toBeGreaterThan((ends[0]! - starts[0]!) * 1.25);
  });

  test('the boss wants a different spell each time, attacks low and high, and gives up in the end', () => {
    const b = battle(['boss'], { spells: STARTER });
    const wanted = new Set<string>();
    const { events, count } = run(b, 120, (_, x) => {
      const boss = x.enemies[0];
      if (boss) {
        wanted.add(boss.fears);
        x.cast(boss.fears);
      }
    });
    expect(count('pop')).toBe(1);
    expect(wanted.size).toBeGreaterThan(2);
    expect(wanted.has('shield')).toBe(false);
    const kinds = new Set(run(battle(['boss']), 60).events.flatMap((e) => (e.type === 'attack' ? [e.attack.kind] : [])));
    expect(kinds).toEqual(new Set(['sweep', 'splash']));
    expect(events.filter((e) => e.type === 'hit').length).toBeGreaterThan(3);
  });

  test('a new wave comes when the first is gone', () => {
    const b = battle(['straw', 'straw', 'straw', 'straw']);
    expect(b.enemies.length).toBe(0);
    run(b, 3);
    expect(b.enemies.length).toBeLessThanOrEqual(3);
    const { count } = run(b, 30, (_, x) => void x.cast('fire'));
    expect(count('arrive')).toBeGreaterThan(0);
    expect(b.won).toBe(true);
  });

  test('works the same at 15 and 144 frames per second', () => {
    const at = (fps: number) => run(battle(['bucket', 'straw']), 20, undefined, fps).count('splat');
    expect(Math.abs(at(15) - at(144))).toBeLessThanOrEqual(1);
  });
});

describe('quest', () => {
  test('has four encounters, three kinds of enemies and a boss at the end', () => {
    expect(QUEST.length).toBe(5);
    expect(QUEST.at(-1)!.wave).toEqual(['boss']);
    const kinds = new Set(QUEST.slice(0, 4).flatMap((s) => s.wave));
    expect(kinds).toEqual(new Set(['straw', 'bucket', 'umbrella']));
  });
});

describe('telekinesis', () => {
  const piece = (x = 0, y = 0): Loose => ({ id: 'log', x, y, goal: { x: 3, y: 1 }, done: false });
  /** Moves the hand along a list of points and holds each of them. */
  function move(lifter: Lifter, stops: [number, number, number][]) {
    const events: string[] = [];
    for (const [x, y, seconds] of stops) for (let t = 0; t < seconds; t += 1 / 60) events.push(...lifter.update(1 / 60, [{ x, y, closed: null }]).map((e) => e.type));
    return events;
  }

  test('resting the hand on a thing lifts it, it follows, and jumps into place when it is near', () => {
    const log = piece();
    const lifter = new Lifter([log], 'medium');
    expect(move(lifter, [[0.1, 0.1, 0.8]])).toContain('lift');
    expect(move(lifter, [[1.5, 0.5, 0.6]])).toEqual([]);
    expect(log.x).toBeCloseTo(1.5, 0);
    expect(move(lifter, [[2.7, 0.8, 0.8]])).toContain('place');
    expect(log).toMatchObject({ x: 3, y: 1, done: true });
  });

  test('passing over a thing does not lift it', () => {
    expect(move(new Lifter([piece()], 'medium'), [[0, 0, 0.1], [2, 2, 0.5]])).toEqual([]);
  });

  test('small children catch things from further away and need to aim less', () => {
    const [far, near]: [[number, number, number], [number, number, number]] = [[0.75, 0, 1], [2.2, 0.6, 1]];
    expect(move(new Lifter([piece()], 'small'), [far, near])).toEqual(['lift', 'place']);
    expect(move(new Lifter([piece()], 'big'), [far])).toEqual([]);
  });

  test('a lost hand does not drop the thing at once', () => {
    const log = piece();
    const lifter = new Lifter([log], 'medium');
    move(lifter, [[0, 0, 0.8]]);
    for (let i = 0; i < 20; i++) lifter.update(1 / 60, []);
    expect(lifter.held).toBe(log);
    for (let i = 0; i < 90; i++) lifter.update(1 / 60, []);
    expect(lifter.held).toBeNull();
  });
});

describe('village', () => {
  const start: VillageState = { built: [], pieces: 0, quests: 0 };

  test('a quest pays for one building, piece by piece', () => {
    let v = pay(start);
    expect(v.pieces).toBe(BUILDINGS[0]!.pieces.length);
    for (const piece of BUILDINGS[0]!.pieces) {
      expect(nextPiece(v)).toMatchObject({ building: BUILDINGS[0]!.id, piece });
      v = place(v);
    }
    expect(nextPiece(v)).toBeNull();
    expect(v.built.length).toBe(BUILDINGS[0]!.pieces.length);
    expect(nextPiece(pay(v))).toMatchObject({ building: BUILDINGS[1]!.id });
  });

  test('nothing is lost when the family stops halfway, and nothing breaks when all is built', () => {
    let v = place(pay(start));
    expect(nextPiece(JSON.parse(JSON.stringify(v)))).toMatchObject({ piece: BUILDINGS[0]!.pieces[1] });
    for (let i = 0; i < 40; i++) v = place(pay(v));
    expect(nextPiece(pay(v))).toBeNull();
  });
});
