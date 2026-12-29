import { describe, expect, test } from 'vitest';
import { COURSE, courseSpeed, createCourse, LANES, type Hurdle } from '../src/games/run-along/rules/course';
import { LEVELS, type LevelId } from '../src/games/run-along/rules/levels';
import { Run, type RunBody, type RunEvent } from '../src/games/run-along/rules/run';

const IDS = Object.keys(LEVELS) as LevelId[];
const KIDS = ['small', 'medium', 'big'] as const;
const SPEEDS = ['slow', 'medium', 'fast'] as const;
const STILL: RunBody = { lane: 0, crouch: 0, lift: 0, pace: 0, hands: [], swing: false };
const WINGS = [{ x: -0.95, y: 0 }, { x: 0.95, y: 0 }];
const free = (h: Hurdle) => LANES.filter((l) => !h.lanes.includes(l));

/** Runs, answers every hurdle, spreads the arms in the wind and keeps the light burning. `without` leaves one thing out. */
function perfect(run: Run, without = ''): Partial<RunBody> {
  const h = run.next;
  const left = h ? (h.at - run.distance) / Math.max(run.speed, 0.5) : Infinity;
  const part = run.part?.kind;
  const body: Partial<RunBody> = { pace: without === 'pace' ? 0 : 1 };
  if (part === 'glide' && without !== 'wings') body.hands = WINGS;
  else if (run.level.id === 'night' && without !== 'light' && run.light < 0.5) body.hands = [{ x: 0.3, y: 0.8 }];
  if (!h || left > 0.9) return body;
  if (h.answer === 'jump' && without !== 'jump') body.lift = left < 0.25 ? 0.4 : 0;
  if (h.answer === 'duck') body.crouch = 0.8;
  if (h.answer === 'aside') body.lane = free(h)[0]!;
  if (h.answer === 'smash' && without !== 'smash') body.swing = left < 0.3;
  return body;
}
function play(run: Run, does: (run: Run) => Partial<RunBody>, longest = 400) {
  const events: (RunEvent & { t: number })[] = [];
  let t = 0;
  let highest = 0;
  for (; t < longest && !run.finished; t += 1 / 60) {
    for (const e of run.update(1 / 60, { ...STILL, ...does(run) })) events.push({ ...e, t });
    highest = Math.max(highest, run.air);
  }
  return { events, t, highest, count: (type: RunEvent['type']) => events.filter((e) => e.type === type).length };
}

describe('levels', () => {
  test('there are eleven places, and each new one has its own idea', () => {
    expect(IDS).toHaveLength(11);
    const ideas = IDS.filter((id) => id !== 'meadow').map((id) => LEVELS[id].idea);
    expect(new Set(ideas).size).toBe(10);
  });

  test.each(IDS)('%s: there is always a way through and time to react, for every age and speed', (id) => {
    for (const difficulty of KIDS) for (const speed of SPEEDS) for (let seed = 0; seed < 8; seed++) {
      const { hurdles, length } = createCourse(difficulty, seed, id, speed);
      const { fastest } = courseSpeed(difficulty, speed);
      expect(hurdles.length).toBeGreaterThan(8);
      hurdles.forEach((h, i) => {
        if (h.answer === 'aside') expect(free(h).length).toBeGreaterThan(0);
        const before = hurdles[i - 1];
        // Even in a quick chain there is more than a second between two answers.
        if (before) expect((h.at - before.at) / fastest).toBeGreaterThan(difficulty === 'small' ? 1.9 : 1.2);
      });
      expect((length - hurdles.at(-1)!.at) / fastest).toBeGreaterThan(2);
    }
  });

  test.each(IDS)('%s: a child who does what is shown passes everything and gets three stars', (id) => {
    for (const difficulty of KIDS) for (const speed of SPEEDS) {
      const run = new Run({ difficulty, seed: 3, level: id, speed });
      const { count, t } = play(run, (r) => perfect(r));
      expect(count('bonk')).toBe(0);
      expect(run.stars).toBe(3);
      expect(t).toBeGreaterThan(60);
      expect(t).toBeLessThan(200);
    }
  });

  test.each(IDS)('%s: a child who does nothing still arrives', (id) => {
    const run = new Run({ difficulty: 'small', seed: 2, level: id });
    play(run, () => ({}));
    expect(run.finished).toBe(true);
    expect(run.stars).toBeGreaterThanOrEqual(1);
    expect(run.coins).toBeGreaterThanOrEqual(0);
  });

  test('a run can be continued in every level after a break', () => {
    for (const id of IDS) {
      const { length } = createCourse('medium', 3, id);
      const run = new Run({ difficulty: 'medium', seed: 3, level: id, from: length / 2 });
      expect(run.part).toBeNull();
      expect(play(run, (r) => perfect(r)).count('bonk')).toBe(0);
    }
  });
});

describe('speed', () => {
  test('slow, medium and fast really differ, but a run takes about the same time', () => {
    const [slow, medium, fast] = SPEEDS.map((speed) => {
      const run = new Run({ difficulty: 'medium', seed: 1, speed });
      let top = 0;
      const { t } = play(run, (r) => {
        top = Math.max(top, r.speed);
        return perfect(r);
      });
      return { top, t };
    }) as [{ top: number; t: number }, { top: number; t: number }, { top: number; t: number }];
    expect(medium.top / slow.top).toBeGreaterThan(1.25);
    expect(fast.top / medium.top).toBeGreaterThan(1.25);
    expect(Math.abs(fast.t / slow.t - 1)).toBeLessThan(0.15);
  });

  test('medium is the speed the game always had', () => {
    expect(courseSpeed('big', 'medium')).toEqual(COURSE.big);
  });
});

describe('ideas', () => {
  const make = (level: LevelId, difficulty: (typeof KIDS)[number] = 'medium') => new Run({ difficulty, seed: 4, level });

  test('beach: waves come in a row and have to be jumped', () => {
    const { hurdles, parts } = createCourse('medium', 4, 'beach');
    const waves = hurdles.filter((h) => h.kind === 'wave');
    expect(parts.filter((p) => p.kind === 'waves')).toHaveLength(3);
    expect(waves.length).toBeGreaterThanOrEqual(9);
    expect(waves.every((h) => h.answer === 'jump')).toBe(true);
  });

  test('snow: the sledge is faster than running and needs no running', () => {
    const [ride, walk]: [number[], number[]] = [[], []];
    play(make('snow'), (r) => {
      (r.part ? ride : walk).push(r.speed);
      return perfect(r, 'pace');
    });
    const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
    expect(mean(ride)).toBeGreaterThan(mean(walk) * 1.4);
  });

  test('candy: jumping on jelly throws the child up to coins, missing it costs nothing', () => {
    const good = play(make('candy'), (r) => perfect(r));
    expect(good.highest).toBeGreaterThan(0.9);
    expect(good.events.some((e) => e.type === 'coin' && e.coin.place === 'air')).toBe(true);
    const lazy = make('candy');
    const { events, highest } = play(lazy, (r) => perfect(r, r.next?.kind === 'jelly' ? 'jump' : ''));
    expect(highest).toBe(0);
    expect(events.some((e) => e.type === 'bonk')).toBe(false);
  });

  test('night: a raised hand makes light, light finds the hidden coins', () => {
    const hidden = (without: string) => play(make('night'), (r) => perfect(r, without)).events.filter((e) => e.type === 'coin' && e.coin.place === 'glow').length;
    expect(hidden('')).toBeGreaterThan(15);
    expect(hidden('light')).toBe(0);
  });

  test('mine: a swing breaks the crystal wall and coins fall out, no swing is a bonk', () => {
    const good = play(make('mine'), (r) => perfect(r));
    expect(good.count('smash')).toBeGreaterThan(3);
    expect(good.events.find((e) => e.type === 'smash')).toMatchObject({ won: 3 });
    expect(play(make('mine'), (r) => perfect(r, 'smash')).count('bonk')).toBeGreaterThan(0);
  });

  test('canyon: running gets away from the boulder, standing still does not', () => {
    const good = play(make('canyon'), (r) => perfect(r));
    expect(good.count('escape')).toBe(3);
    const lazy = play(make('canyon'), (r) => perfect(r, r.part ? 'pace' : ''));
    expect(lazy.count('escape')).toBe(0);
    expect(lazy.count('caught')).toBe(3);
  });

  test('roofs: a dance without a mistake brings extra coins', () => {
    expect(play(make('roofs'), (r) => perfect(r)).count('perfect')).toBe(3);
    expect(play(make('roofs'), () => ({ pace: 1 })).count('perfect')).toBe(0);
  });

  test('sky: spread arms carry the child up, and closing them lets it sink', () => {
    const good = play(make('sky'), (r) => perfect(r));
    expect(good.highest).toBeGreaterThan(0.85);
    const lazy = play(make('sky'), (r) => perfect(r, 'wings'));
    expect(lazy.highest).toBe(0);
    expect(lazy.count('bonk')).toBe(0);
  });

  test('lava: the safe stone can be on the left, on the right and in the middle', () => {
    const { hurdles } = createCourse('medium', 4, 'lava');
    const safe = hurdles.filter((h) => h.kind === 'lava').map((h) => free(h));
    expect(safe.every((s) => s.length === 1)).toBe(true);
    expect(new Set(safe.flat())).toEqual(new Set([-1, 0, 1]));
    safe.forEach((s, i) => i % 4 && expect(s[0]).not.toBe(safe[i - 1]![0]));
  });

  test('moon: every jump is a long flight', () => {
    const run = make('moon');
    let flying = 0;
    let jumped = false;
    for (let t = 0; t < 4; t += 1 / 60) {
      run.update(1 / 60, { ...STILL, lift: t > 1 && t < 1.2 ? 0.4 : 0 });
      jumped ||= t > 1;
      if (run.air > 0.1) flying += 1 / 60;
    }
    expect(jumped).toBe(true);
    expect(flying).toBeGreaterThan(1.2);
    expect(flying).toBeLessThan(2);
    expect(run.air).toBe(0);
  });
});
