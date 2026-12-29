import { describe, expect, test } from 'vitest';
import { Kindness } from '../src/engine/kindness';
import { Battle, type BattleEvent, type BodyNow } from '../src/games/mage/rules/battle';
import { LiftGuide, Lifter, type Loose } from '../src/games/mage/rules/lifter';
import { atHand, feared, QUEST, SPELLS, spellOf, STARTER, type SpellId } from '../src/games/mage/rules/spells';
import { BUILDINGS, nextPiece, pay, place, spellbook, type VillageState } from '../src/games/mage/rules/village';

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
        x.cast(boss.fears as SpellId);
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

  test('touching the end of a long beam is enough, not only its middle', () => {
    const beam = { ...piece(), half: { x: 1.2, y: 0.15 } };
    expect(move(new Lifter([beam], 'big'), [[1.5, 0, 0.8]])).toContain('lift');
    expect(move(new Lifter([piece()], 'big'), [[1.5, 0, 0.8]])).toEqual([]);
  });

  test('the guide says what to do next: raise a hand, reach the thing, carry it', () => {
    const guide = new LiftGuide();
    expect(guide.update(1, false, false)).toBe('raise');
    expect(guide.update(0.1, true, false)).toBe('lift');
    expect(guide.update(0.1, true, true)).toBe('carry');
  });

  test('a hand that is lost for a moment does not change the guide', () => {
    const guide = new LiftGuide();
    guide.update(0.1, true, false);
    expect(guide.update(0.3, false, false)).toBe('lift');
    expect(guide.update(0.6, false, false)).toBe('raise');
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

describe('more spells', () => {
  const PICKS: SpellId[] = ['ice', 'vines', 'slow', 'heart', 'wall'];

  test('a mage always has something to fight with, whatever was saved or chosen', () => {
    expect(atHand(STARTER, ['wind', 'fire'])).toEqual(['fire', 'wind']);
    // Spells that are not known, or none at all.
    expect(atHand(STARTER, ['ice', 'heart'])).toEqual(STARTER);
    expect(atHand(STARTER, [])).toEqual(STARTER);
    // Only spells that protect: one that fights comes along.
    expect(atHand([...STARTER, 'heart', 'wall'], ['shield', 'heart', 'wall'])).toEqual(['shield', 'heart', 'wall', 'fire']);
  });

  test('finished houses open pages of the spellbook', () => {
    const pieces = (id: string) => BUILDINGS.find((b) => b.id === id)!.pieces.map((p) => `${id}-${p}`);
    const village = (built: string[]): VillageState => ({ built, pieces: 0, quests: 0 });
    expect(spellbook(village([]))).toEqual(STARTER);
    const one = spellbook(village(pieces('houseA')));
    expect(one.length).toBeGreaterThan(5);
    expect(spellbook(village([...pieces('houseA'), ...pieces('houseB')])).sort()).toEqual([...STARTER, ...PICKS].sort());
  });

  test('whatever five spells are taken along, every enemy can be answered with one of them', () => {
    for (const equipped of [STARTER, PICKS, ['shield', 'wall', 'heart', 'slow', 'ice'], ['shield', 'wall', 'heart', 'slow', 'meteor']] as SpellId[][]) {
      for (const kind of ['straw', 'bucket', 'umbrella'] as const) {
        const answer = feared(kind, equipped);
        expect(equipped).toContain(answer);
        expect(SPELLS[answer].reach).not.toBe('self');
      }
      const b = battle(['straw', 'bucket', 'umbrella', 'boss'], { spells: equipped });
      expect(run(b, 90, (_, x) => void (x.enemies[0] && x.cast(x.enemies[0].fears as SpellId))).count('won')).toBe(1);
    }
  });

  test('the side to step to is chosen once and does not change while the player moves', () => {
    const sides = new Set<number>();
    const b = battle(['bucket']);
    let one: unknown = null;
    run(b, 20, (_, x) => {
      if (x.attack && (one ??= x.attack) === x.attack) sides.add(x.attack.side);
      return { lane: x.attack ? 1 - x.attack.left / x.attack.total : 0 };
    });
    expect([...sides]).toEqual([1]);
  });

  test('slow time stretches an attack', () => {
    const time = (slow: boolean) => {
      const b = battle(['bucket']);
      const { events } = run(b, 16, (_, x) => void (slow && x.attack && x.cast('slow')));
      return events.find((e) => e.type === 'splat')!.at - events.find((e) => e.type === 'attack')!.at;
    };
    expect(time(true)).toBeGreaterThan(time(false) * 1.6);
  });

  test('the stone wall protects longer than the shield', () => {
    const b = battle(['bucket']);
    b.cast('wall');
    expect(b.shield).toBeGreaterThan(SPELLS.shield.guards!);
  });
});

describe('sword', () => {
  const sword = (wave: Parameters<typeof battle>[0], more: Parameters<typeof battle>[1] = {}) => battle(wave, { style: 'sword', ...more });

  test('enemies come close enough to be hit', () => {
    const b = sword(['bucket']);
    run(b, 2);
    expect(b.enemies[0]!.ahead).toBeLessThan(3);
  });

  test('the swing from the open side pops, another one only tickles', () => {
    for (const [kind, right, wrong] of [['bucket', 'left', 'down'], ['straw', 'down', 'right'], ['umbrella', 'up', 'left']] as const) {
      const good = sword([kind]);
      run(good, 2);
      expect(good.strike(right).map((e) => e.type)).toEqual(expect.arrayContaining(['hit', 'pop']));
      const bad = sword([kind]);
      run(bad, 2);
      expect(bad.strike(wrong).find((e) => e.type === 'hit')).toMatchObject({ strong: false });
    }
  });

  test('small children may swing in any direction', () => {
    const b = sword(['bucket'], { difficulty: 'small' });
    run(b, 2);
    expect(b.strike('down').some((e) => e.type === 'pop')).toBe(true);
  });

  test('a swing into the air hits nobody', () => {
    expect(sword(['bucket']).strike('left')).toEqual([]);
  });

  test('a ball is stopped by the raised sword and hit back by a swing in time', () => {
    const guard = run(sword(['bucket']), 30, (_, b) => ({ guard: !!b.attack }));
    expect(guard.count('splat')).toBe(0);
    expect(guard.events.find((e) => e.type === 'avoided')).toMatchObject({ by: 'blade' });
    const b = sword(['bucket']);
    const events: BattleEvent[] = [];
    run(b, 12, (_, x) => void (x.attack && x.attack.left < 0.3 && events.push(...x.strike('down'))));
    expect(events.map((e) => e.type)).toEqual(expect.arrayContaining(['avoided', 'hit']));
    expect(events.find((e) => e.type === 'hit')).toMatchObject({ strong: true });
  });

  test('the raised sword does not help against an attack from above the head', () => {
    expect(run(sword(['umbrella']), 20, () => ({ guard: true })).count('splat')).toBeGreaterThan(0);
  });

  test('good hits charge the sword, and the next swing reaches everyone', () => {
    const b = sword(Array.from({ length: 8 }, () => 'straw' as const));
    for (let i = 0; i < 4; i++) {
      run(b, 2.2, () => ({ guard: true, crouch: 0.9 }));
      b.strike('down');
    }
    expect(b.charge).toBe(1);
    run(b, 2.5, () => ({ guard: true, crouch: 0.9 }));
    const here = b.enemies.length;
    expect(here).toBeGreaterThan(1);
    const events = b.strike('left');
    expect(events[0]!.type).toBe('wave');
    expect(events.filter((e) => e.type === 'pop')).toHaveLength(here);
    expect(b.charge).toBe(0);
  });
});

describe('shadow', () => {
  const shadow = (wave: Parameters<typeof battle>[0], more: Parameters<typeof battle>[1] = {}) => battle(wave, { style: 'shadow', ...more });

  test('a dagger flies to the enemy in front of the player', () => {
    const b = shadow(['bucket', 'straw']);
    run(b, 3);
    const right = b.enemies.reduce((a, e) => (e.x > a.x ? e : a));
    b.throwDagger(0.9);
    const { events } = run(b, 1);
    expect(events.find((e) => e.type === 'pop')).toMatchObject({ enemy: right });
  });

  test('who hides is not seen, who stands is', () => {
    const hide = run(shadow(['straw']), 40, (_, b) => ({ crouch: b.attack?.kind === 'gaze' ? 0.8 : 0, lane: b.attack && b.attack.kind !== 'gaze' ? (b.attack.x > 0 ? -0.9 : 0.9) : 0 }));
    expect(hide.events.some((e) => e.type === 'attack' && e.attack.kind === 'gaze')).toBe(true);
    expect(hide.count('splat')).toBe(0);
    const stand = run(shadow(['straw']), 20);
    expect(stand.events.some((e) => e.type === 'splat' && e.attack.kind === 'gaze')).toBe(true);
  });

  test('daggers bounce off while they are looking', () => {
    const b = shadow(['straw']);
    let bounced = false;
    run(b, 20, () => {
      if (b.attack?.kind === 'gaze' && b.attack.left < 0.3 && !bounced) bounced = b.throwDagger(0).some((e) => e.type === 'bounce');
      return { crouch: 0.8 };
    });
    expect(bounced).toBe(true);
    expect(b.enemies).toHaveLength(1);
  });
});
