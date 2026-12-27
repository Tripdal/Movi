import { describe, expect, test } from 'vitest';
import { Kindness } from '../src/engine/kindness';
import { COURSE, createCourse, LANES, type Hurdle } from '../src/games/run-along/rules/course';
import { Hop, Steering } from '../src/games/run-along/rules/moves';
import { Run, type RunBody, type RunEvent } from '../src/games/run-along/rules/run';

const LEVELS = ['small', 'medium', 'big'] as const;
const STILL: RunBody = { lane: 0, crouch: 0, lift: 0, pace: 0, hands: [] };
const free = (h: Hurdle) => LANES.filter((l) => !h.lanes.includes(l));

/** A player who does what each hurdle asks for. `skill` can leave things out. */
function play(run: Run, does: (h: Hurdle | null, left: number) => Partial<RunBody> = () => ({}), longest = 400, fps = 60) {
  const events: (RunEvent & { t: number })[] = [];
  let t = 0;
  for (; t < longest && !run.finished; t += 1 / fps) {
    const next = run.next;
    const left = next ? (next.at - run.distance) / run.speed : Infinity;
    for (const e of run.update(1 / fps, { ...STILL, ...does(next, left) })) events.push({ ...e, t });
  }
  return { events, t, count: (type: RunEvent['type']) => events.filter((e) => e.type === type).length };
}
const answer = (h: Hurdle | null, left: number): Partial<RunBody> => {
  if (!h || left > 0.9) return {};
  if (h.answer === 'jump') return { lift: left < 0.25 ? 0.4 : 0 };
  if (h.answer === 'duck') return { crouch: 0.8 };
  return { lane: free(h)[0]! };
};

describe('the course', () => {
  test('the same seed gives the same course, another seed another one', () => {
    expect(createCourse('medium', 4)).toEqual(createCourse('medium', 4));
    expect(createCourse('medium', 5).hurdles).not.toEqual(createCourse('medium', 4).hurdles);
  });

  test.each(LEVELS)('%s: there is always a way through and always time to react and to recover', (level) => {
    for (let seed = 0; seed < 60; seed++) {
      const { hurdles, length } = createCourse(level, seed);
      const { fastest, gap } = COURSE[level];
      hurdles.forEach((h, i) => {
        if (h.answer === 'aside') expect(free(h).length).toBeGreaterThan(0);
        else expect(h.lanes).toEqual(LANES);
        const before = hurdles[i - 1];
        if (!before) return;
        expect((h.at - before.at) / fastest).toBeGreaterThanOrEqual(gap - 1e-6);
      });
      expect(hurdles[0]!.at / fastest).toBeGreaterThan(4);
      expect((length - hurdles.at(-1)!.at) / fastest).toBeGreaterThan(3);
    }
  });

  test.each(LEVELS)('%s: starts with one new thing at a time and uses all five in the end', (level) => {
    for (let seed = 0; seed < 20; seed++) {
      const { hurdles } = createCourse(level, seed);
      expect(new Set(hurdles.map((h) => h.kind)).size).toBe(5);
      expect(hurdles.slice(0, 3).map((h) => h.answer)).toEqual(['jump', 'duck', 'aside']);
      // Never the same thing four times in a row, that is boring.
      for (let i = 3; i < hurdles.length; i++) expect(new Set(hurdles.slice(i - 3, i + 1).map((h) => h.kind)).size).toBeGreaterThan(1);
    }
  });

  test('the middle is denser than the warm-up and the calm end', () => {
    const { hurdles, length } = createCourse('medium', 3);
    const share = (a: number, b: number) => hurdles.filter((h) => h.at >= a * length && h.at < b * length).length / (b - a);
    expect(share(0.35, 0.8)).toBeGreaterThan(share(0, 0.25) * 1.15);
    expect(share(0.35, 0.8)).toBeGreaterThan(share(0.88, 1) * 1.15);
  });

  test('coins never lead into a hurdle, and some have to be reached with a hand', () => {
    for (let seed = 0; seed < 30; seed++) {
      const { coins, hurdles } = createCourse('medium', seed);
      expect(coins.length).toBeGreaterThan(60);
      expect(new Set(coins.map((c) => c.place))).toEqual(new Set(['path', 'high', 'left', 'right']));
      for (const c of coins) for (const h of hurdles) if (Math.abs(c.at - h.at) < 2.5 && c.place === 'path') expect(h.answer !== 'aside' || free(h).includes(c.lane)).toBe(true);
    }
  });
});

describe('the run', () => {
  test.each(LEVELS)('%s: takes between two and four minutes, however hard the child runs', (difficulty) => {
    const slow = play(new Run({ difficulty, seed: 1 }), answer);
    const fast = play(new Run({ difficulty, seed: 1 }), (h, left) => ({ ...answer(h, left), pace: 1 }));
    expect(slow.t).toBeLessThan(240);
    expect(fast.t).toBeGreaterThan(105);
    expect(slow.t).toBeGreaterThan(fast.t * 1.15);
  });

  test('it never stops, even when the child stands still and bonks into everything', () => {
    const run = new Run({ difficulty: 'medium', seed: 2 });
    let slowest = Infinity;
    for (let i = 0; i < 60 * 300 && !run.finished; i++) {
      run.update(1 / 60, STILL);
      if (i > 60) slowest = Math.min(slowest, run.speed);
    }
    expect(slowest).toBeGreaterThan(1);
    expect(run.finished).toBe(true);
    expect(run.stars).toBeGreaterThanOrEqual(1);
    expect(run.coins).toBeGreaterThanOrEqual(0);
  });

  test('the right answer gets past every hurdle', () => {
    const { count } = play(new Run({ difficulty: 'big', seed: 3 }), answer);
    expect(count('bonk')).toBe(0);
    expect(count('clear')).toBe(createCourse('big', 3).hurdles.length);
  });

  test('a jump just before the log still counts, one long before does not', () => {
    const early = (seconds: number) =>
      play(new Run({ difficulty: 'medium', seed: 1 }), (h, left) => (h?.answer === 'jump' ? { lift: left < seconds + 0.1 && left > seconds ? 0.4 : 0 } : answer(h, left))).events.find(
        (e) => (e.type === 'clear' || e.type === 'bonk') && e.hurdle.answer === 'jump',
      )!.type;
    expect(early(0.25)).toBe('clear');
    expect(early(1.2)).toBe('bonk');
  });

  test('a bonk costs a few coins and a little speed, for a moment', () => {
    const run = new Run({ difficulty: 'medium', seed: 1 });
    run.coins = 20;
    const { events } = play(run, (h, left) => (h === run.course.hurdles[0] ? {} : answer(h, left)), 60);
    const bonk = events.find((e) => e.type === 'bonk')!;
    expect(bonk).toMatchObject({ lost: 3 });
    const slow = new Run({ difficulty: 'medium', seed: 1 });
    while (!slow.update(1 / 60, STILL).some((e) => e.type === 'bonk'));
    const before = slow.speed;
    for (let i = 0; i < 30; i++) slow.update(1 / 60, STILL);
    const during = slow.speed;
    for (let i = 0; i < 150; i++) slow.update(1 / 60, STILL);
    expect(during).toBeLessThan(before);
    expect(slow.speed).toBeGreaterThan(during * 1.3);
  });

  test('every hurdle is announced early enough, and only once', () => {
    for (const [difficulty, least] of [['small', 2.4], ['medium', 1.8], ['big', 1.3]] as const) {
      const { events } = play(new Run({ difficulty, seed: 6 }), (h, left) => ({ ...answer(h, left), pace: 1 }));
      const news = events.filter((e) => e.type === 'announce');
      const ends = events.filter((e) => e.type === 'clear' || e.type === 'bonk');
      expect(news.length).toBe(ends.length);
      ends.forEach((e, i) => expect(e.t - news[i]!.t).toBeGreaterThan(least));
    }
  });

  test('a run that was interrupted goes on where it stopped, with time to get ready', () => {
    const run = new Run({ difficulty: 'medium', seed: 1, from: 500 });
    const { fastest } = COURSE.medium;
    expect(run.distance).toBe(500);
    expect(run.next!.at).toBeGreaterThan(500 + fastest * 3);
    const { count, t } = play(run, answer);
    expect(t).toBeLessThan(100);
    expect(count('bonk')).toBe(0);
    expect(run.stars).toBe(3);
    // Coins that lie behind are not picked up all at once.
    const { events } = play(new Run({ difficulty: 'medium', seed: 1, from: 500 }), answer);
    expect(events.filter((e) => e.type === 'coin' && e.coin.at < 500)).toEqual([]);
  });

  test('several bonks in a row give more time', () => {
    const kindness = new Kindness();
    const run = new Run({ difficulty: 'medium', seed: 2, kindness });
    const { events } = play(run, () => ({}), 70);
    const pairs = events.filter((e) => e.type === 'bonk').map((b, i) => b.t - events.filter((e) => e.type === 'announce')[i]!.t);
    expect(Math.max(...pairs.slice(4))).toBeGreaterThan(pairs[0]! * 1.15);
  });

  test('coins on the path are picked up by running, high ones with a raised hand, side ones with a stretched arm', () => {
    const only = (place: string, body: Partial<RunBody>) => {
      const run = new Run({ difficulty: 'medium', seed: 4 });
      const got = play(run, (h, left) => ({ ...answer(h, left), ...body, lane: 0 })).events.filter((e) => e.type === 'coin');
      return got.filter((e) => e.type === 'coin' && e.coin.place === place && e.coin.lane === 0).length;
    };
    expect(only('path', {})).toBeGreaterThan(5);
    expect(only('high', {})).toBe(0);
    expect(only('high', { hands: [{ x: 0.2, y: 0.8 }] })).toBeGreaterThan(2);
    expect(only('left', {})).toBe(0);
    expect(only('left', { hands: [{ x: -1.1, y: 0 }] })).toBeGreaterThan(2);
    expect(only('left', { hands: [{ x: 1.1, y: 0 }] })).toBe(0);
  });
});

describe('steering', () => {
  const settle = (s: Steering, laneX: number, leanX = 0, seconds = 0.6) => {
    for (let i = 0; i < seconds * 60; i++) s.update(1 / 60, { laneX, leanX, tracked: true });
    return s.lane;
  };
  test('the sway of running on the spot stays in the lane, a clear step or lean changes it', () => {
    for (const sway of [-0.3, 0.3]) expect(Math.abs(settle(new Steering(), sway, sway * 0.4))).toBeLessThan(0.2);
    expect(settle(new Steering(), -0.75)).toBeLessThan(-0.9);
    expect(settle(new Steering(), 0.75)).toBeGreaterThan(0.9);
    expect(settle(new Steering(), 0.1, 0.8)).toBeGreaterThan(0.9);
    expect(Math.abs(settle(new Steering(), 1.4, 1))).toBeLessThanOrEqual(1);
  });
  test('it does not flicker between two lanes', () => {
    const s = new Steering();
    settle(s, 0.7);
    expect(settle(s, 0.4)).toBeGreaterThan(0.8);
    expect(settle(s, 0.1)).toBeLessThan(0.2);
  });
  test('a quick hop to the side and back still counts for a moment', () => {
    const s = new Steering();
    s.dodge(-1);
    expect(settle(s, -0.2, 0, 0.4)).toBeLessThan(-0.8);
    expect(settle(s, 0, 0, 1.5)).toBeGreaterThan(-0.2);
  });
  test('it returns to the middle when nobody is there', () => {
    const s = new Steering();
    settle(s, 1);
    for (let i = 0; i < 60; i++) s.update(1 / 60, { laneX: 1, leanX: 0, tracked: false });
    expect(Math.abs(s.lane)).toBeLessThan(0.1);
  });
});

describe('the hop', () => {
  test.each([0, 0.1, 0.25, 0.45, 0.7])('a jump %s seconds before the log is high enough above it and lands afterwards', (left) => {
    const hop = new Hop();
    hop.start(left);
    let t = 0;
    let lowest = 9;
    for (; t < left + 1.2; t += 1 / 60) {
      hop.update(1 / 60);
      // The log stands where the last moment for a late jump ends, so it is reached a little after the decision.
      if (t >= Math.max(left, 0.12) && t <= left + 0.24) lowest = Math.min(lowest, hop.height);
    }
    expect(lowest).toBeGreaterThan(0.45);
    expect(hop.height).toBe(0);
  });
  test('a jump without a hurdle is a normal small jump', () => {
    const hop = new Hop();
    hop.start(null);
    let highest = 0;
    for (let i = 0; i < 60; i++) highest = Math.max(highest, (hop.update(1 / 60), hop.height));
    expect(highest).toBeGreaterThan(0.4);
    expect(hop.height).toBe(0);
  });
});
