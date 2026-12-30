import { describe, expect, test } from 'vitest';
import { drawInAir } from '../src/dev/airShapes';
import { ARMS, type Vec3 } from '../src/dev/syntheticBody';
import type { DrawingStrategy } from '../src/tracking/drawing/airDrawing';
import type { PlayerTracker } from '../src/tracking/playerTracker';
import { play, pulse, random, running, smooth, type PlayOptions } from './helpers';

const BASIC = ['circle', 'zigzag', 'triangle', 'spiral', 'vee'];
const mix = (a: Vec3, b: Vec3, k: number): Vec3 => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k });

/** Raises the right hand, draws one shape after the other with short stops, and lowers the hand. */
function drawSeries(shapes: string[], { seed = 1, mess = 0.9, pause = 0.35, raise = 0.4, speed = 5 } = {}) {
  const rand = random(seed);
  const parts = shapes.map((shape) => ({ shape, stroke: drawInAir(shape, rand, mess, speed, 0.42) }));
  const place = ([x, y]: [number, number]): Vec3 => ({ x: x * 0.42 - 0.12, y: y * 0.42 - 0.12, z: 0.55 });
  const steps: { from: number; to: number; at: (t: number) => Vec3; drawing: boolean }[] = [];
  let t = 1;
  let hand = ARMS.down(1);
  const move = (target: Vec3, seconds: number) => {
    const [from, start] = [hand, t];
    steps.push({ from: t, to: t + seconds, drawing: false, at: (now) => mix(from, target, smooth(start, start + seconds, now)) });
    hand = target;
    t += seconds;
  };
  const wait = (seconds: number) => {
    const at = hand;
    steps.push({ from: t, to: t + seconds, drawing: false, at: () => at });
    t += seconds;
  };
  parts.forEach(({ stroke }, i) => {
    move(place(stroke.at(0)), i === 0 ? raise : 0.28);
    if (i === 0) wait(0.12);
    const start = t;
    steps.push({ from: t, to: t + stroke.seconds, drawing: true, at: (now) => place(stroke.at(now - start)) });
    t += stroke.seconds;
    hand = place(stroke.at(stroke.seconds));
    wait(pause);
  });
  move(ARMS.down(1), 0.4);
  const find = (now: number) => steps.find((s) => now >= s.from && now < s.to);
  return {
    seconds: t + 1,
    motion: (now: number) => ({ rightWrist: find(now)?.at(now) ?? ARMS.down(1) }),
    drawing: (now: number) => find(now)?.drawing ?? false,
  };
}

const enable = (strategy: DrawingStrategy, shapes = BASIC) => (tracker: PlayerTracker) => {
  Object.assign(tracker.drawing, { enabled: true, strategy, shapes });
};

function spells(series: ReturnType<typeof drawSeries>, strategy: DrawingStrategy, who: PlayOptions = {}) {
  const { events } = play(series.seconds, series.motion, {
    ...who,
    setup: enable(strategy),
    extras: (t, marks) =>
      strategy === 'grip'
        ? { grips: { left: 'open', right: series.drawing(t) ? 'closed' : 'open' } }
        : strategy === 'light' && series.drawing(t)
          ? { light: { side: 'right', at: { x: marks[20]!.x, y: marks[20]!.y }, colour: '#40a0ff' } }
          : undefined,
  });
  return events.flatMap((e) => (e.type === 'drawn' ? [e.shape] : []));
}

const PLAYERS: [string, PlayOptions][] = [
  ['4-year-old', { height: 1.03, distance: 1.9 }],
  ['7-year-old', { height: 1.24, distance: 2.2 }],
  ['10-year-old, legs hidden', { height: 1.4, distance: 1.9, hideLegs: true }],
  ['7-year-old, noisy picture', { height: 1.24, distance: 2.4, noise: 0.005 }],
  ['7-year-old at only 15 fps', { height: 1.24, distance: 2.2, fps: 15 }],
];

describe.each(['auto', 'grip', 'light'] as const)('drawing in the air, strategy %s', (strategy) => {
  test.each(PLAYERS)('%s: at least 9 of 10 spells in a quick chain', (_name, who) => {
    let good = 0;
    let wrong = 0;
    const wanted = 50;
    const log: string[] = [];
    for (let seed = 1; seed <= wanted / 5; seed++) {
      const found = spells(drawSeries(BASIC, { seed: seed * 17 }), strategy, who);
      const hits = found.filter((s) => s !== null);
      // Counted in order, so a missing or an extra one costs points.
      let k = 0;
      for (const shape of BASIC) {
        const at = hits.indexOf(shape, k);
        if (at >= 0) {
          good++;
          wrong += at - k;
          k = at + 1;
        }
      }
      wrong += hits.length - k;
      log.push(found.join(','));
    }
    expect(good / wanted, log.join('\n')).toBeGreaterThanOrEqual(0.9);
    expect(wrong, log.join('\n')).toBeLessThanOrEqual(3);
  });
});

describe('drawing in the air', () => {
  test.each(['auto', 'grip'] as const)('the shapes from the spellbook work as well, strategy %s', (strategy) => {
    const more = ['caret', 'eight', 'heart', 'snake', 'square'];
    for (const shape of more) {
      let good = 0;
      for (let seed = 1; seed <= 20; seed++) {
        const s = drawSeries([shape], { seed, mess: 0.8 });
        const { events } = play(s.seconds, s.motion, { setup: enable(strategy, more), extras: (t) => ({ grips: { left: 'open', right: s.drawing(t) ? 'closed' : 'open' } }) });
        if (events.some((e) => e.type === 'drawn' && e.shape === shape)) good++;
      }
      expect(good, shape).toBeGreaterThanOrEqual(16);
    }
  });

  test('the spell comes within half a second after the last line', () => {
    const series = drawSeries(['circle'], { seed: 5, pause: 1 });
    let end = 0;
    let at = 0;
    play(series.seconds, series.motion, {
      setup: (tracker) => {
        enable('auto')(tracker);
        tracker.onEvent((e) => {
          if (e.type === 'drawn') at = e.t / 1000;
        });
      },
      onState: (t) => {
        if (series.drawing(t)) end = t;
      },
    });
    expect(at).toBeGreaterThan(end - 0.1);
    expect(at - end).toBeLessThan(0.5);
  });

  test('running, jumping, ducking and side steps do not cast spells', () => {
    const { events } = play(
      24,
      (t) => ({
        ...(t < 8 ? running(t, 3, 0.05) : {}),
        ...(t < 8 ? { leftWrist: { x: -0.1, y: -0.5 + 0.25 * Math.sin(t * 9), z: 0.4 }, rightWrist: { x: 0.1, y: -0.5 - 0.25 * Math.sin(t * 9), z: 0.4 } } : {}),
        squat: 0.9 * pulse(t, 10, 12, 0.3),
        x: 0.4 * pulse(t, 14, 16, 0.3),
        ...(t > 18 && t < 21 ? { leftWrist: ARMS.up(-1), rightWrist: ARMS.up(1) } : {}),
      }),
      { setup: enable('auto') },
    );
    expect(events.filter((e) => e.type === 'drawn' && e.shape !== null)).toEqual([]);
  });

  test('nothing is drawn while the game has not asked for it', () => {
    const series = drawSeries(['circle', 'vee']);
    const { names, tracker } = play(series.seconds, series.motion);
    expect(names).not.toContain('drawn');
    expect(tracker.drawing.line).toEqual([]);
  });

  test('the line can be shown while the hand is moving', () => {
    const series = drawSeries(['triangle'], { seed: 3 });
    let longest = 0;
    play(series.seconds, series.motion, {
      setup: enable('auto'),
      onState: (_t, tracker) => (longest = Math.max(longest, tracker.drawing.line.length)),
    });
    expect(longest).toBeGreaterThan(12);
  });
});

/**
 * Drawing the way a grown-up in a living room really did it (measured in a recording): large and slow, down to the hips,
 * with short stops in the corners, ten pictures per second and lamps in the background.
 */
describe('drawing in a real living room', () => {
  type Way = [x: number, y: number, stop?: number][];
  const SHAPES: Record<string, Way> = {
    zigzag: [[-0.2, 0.85], [1.1, 0.65], [-0.15, -0.75], [0.95, -0.9]],
    triangle: [[0.45, 0.85], [1.1, -0.85], [-0.3, -0.85], [0.42, 0.8]],
    vee: [[-0.2, 0.75], [0.4, -0.85], [1.05, 0.75]],
    circle: Array.from({ length: 25 }, (_, i): [number, number] => [0.45 + 0.7 * Math.sin((i / 24) * 2 * Math.PI), 0.75 * Math.cos((i / 24) * 2 * Math.PI)]),
  };
  const REST: [number, number] = [0.85, -0.95];

  /** Several times: raise the hand, wait, draw, let it sink. `corner` is how long the hand stops in every corner. */
  function series(shape: string, { times = 6, corner = 0.12, speed = 2.6, seed = 1 } = {}) {
    const rand = random(seed);
    const keys: { t: number; x: number; y: number }[] = [{ t: 0, x: REST[0], y: REST[1] }];
    const go = (x: number, y: number, pace: number) => {
      const last = keys.at(-1)!;
      keys.push({ t: last.t + Math.hypot(x - last.x, y - last.y) / pace, x, y });
    };
    const stop = (seconds: number) => keys.push({ ...keys.at(-1)!, t: keys.at(-1)!.t + seconds });
    stop(1);
    for (let n = 0; n < times; n++) {
      const way = SHAPES[shape]!;
      const wobble = () => (rand() - 0.5) * 0.16;
      way.forEach(([x, y], i) => {
        go(x + wobble() * (shape === 'circle' ? 0.2 : 1), y + wobble() * (shape === 'circle' ? 0.2 : 1), i === 0 ? 4 : speed);
        if (i === 0) stop(0.45);
        else if (i < way.length - 1 && shape !== 'circle') stop(corner);
      });
      stop(0.4);
      go(...REST, 3);
      stop(0.8 + rand() * 0.3);
    }
    const at = (t: number) => {
      const i = Math.max(1, keys.findIndex((k) => k.t >= t));
      const [a, b] = [keys[i - 1]!, keys[i] ?? keys.at(-1)!];
      const k = b.t > a.t ? smooth(a.t, b.t, t) : 1;
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
    };
    // Relative to the shoulder instead of the middle between both.
    return { seconds: keys.at(-1)!.t + 1, motion: (t: number) => ({ rightWrist: { x: at(t).x - 0.36, y: at(t).y, z: 0.45 } }) };
  }

  /** A lamp on the wall behind the player. The camera takes it for a light in the hand whenever the hand passes by. */
  const lamps = (...places: [number, number][]): PlayOptions['extras'] => (_t, marks) => {
    const T = Math.abs(marks[23]!.y - marks[11]!.y);
    const middle = { x: (marks[11]!.x + marks[12]!.x) / 2, y: (marks[11]!.y + marks[12]!.y) / 2 };
    for (const [x, y] of places) {
      const at = { x: middle.x - (x * T) / (16 / 9), y: middle.y - y * T };
      if (Math.hypot((at.x - marks[20]!.x) * (16 / 9), at.y - marks[20]!.y) < 0.62 * T) return { light: { side: 'right', at, colour: '#ffffff' } };
    }
    return undefined;
  };

  const count = (shape: string, options: Parameters<typeof series>[1], who: PlayOptions) => {
    const s = series(shape, options);
    const { events } = play(s.seconds, s.motion, { height: 1.6, distance: 2.6, fps: 15, setup: enable('auto'), ...who });
    const found = events.flatMap((e) => (e.type === 'drawn' ? [e.shape] : []));
    return { good: found.filter((f) => f === shape).length, wrong: found.filter((f) => f !== null && f !== shape).length };
  };

  test.each(Object.keys(SHAPES))('%s: large, slow and down to the hips', (shape) => {
    const { good, wrong } = count(shape, {}, {});
    expect(good).toBeGreaterThanOrEqual(5);
    expect(wrong).toBeLessThanOrEqual(1);
  });
  test.each(['zigzag', 'triangle', 'vee'])('%s: thinking for a moment in every corner', (shape) => {
    const { good, wrong } = count(shape, { corner: 0.4 }, {});
    expect(good).toBeGreaterThanOrEqual(5);
    expect(wrong).toBeLessThanOrEqual(1);
  });
  test.each(Object.keys(SHAPES))('%s: lamps in the background do not bend the line', (shape) => {
    const { good, wrong } = count(shape, {}, { extras: lamps([0.1, 1.1], [1.4, 0.2], [0.3, -0.5]) });
    expect(good).toBeGreaterThanOrEqual(5);
    expect(wrong).toBeLessThanOrEqual(1);
  });
  test.each(Object.keys(SHAPES))('%s: at ten pictures per second', (shape) => {
    const { good, wrong } = count(shape, {}, { fps: 10 });
    expect(good).toBeGreaterThanOrEqual(4);
    expect(wrong).toBeLessThanOrEqual(1);
  });
  test('raising a hand and waiting is not a failed drawing', () => {
    const { events } = play(8, (t) => ({ rightWrist: mix(ARMS.down(1), ARMS.up(1), smooth(1, 1.7, t) - smooth(5, 5.7, t)) }), { fps: 15, setup: enable('auto') });
    expect(events.filter((e) => e.type === 'drawn')).toEqual([]);
  });
  test('a twitching left hand does not keep the right one from drawing', () => {
    const s = series('zigzag', {});
    const { events } = play(s.seconds, (t) => ({ ...s.motion(t), leftWrist: { x: -0.4 + 0.12 * Math.sin(t * 5), y: -0.4 + 0.12 * Math.cos(t * 7), z: 0.4 } }), { height: 1.6, distance: 2.6, fps: 15, setup: enable('auto') });
    expect(events.filter((e) => e.type === 'drawn' && e.shape === 'zigzag').length).toBeGreaterThanOrEqual(5);
  });
  test('a light that is really in the hand still draws the line', () => {
    const s = series('zigzag', { times: 3 });
    let off = 0;
    play(s.seconds, s.motion, {
      height: 1.6, distance: 2.6, setup: enable('auto'),
      extras: (_t, marks) => ({ light: { side: 'right', at: { x: marks[20]!.x, y: marks[20]!.y - 0.05 }, colour: '#40a0ff' } }),
      onState: (t, tracker) => {
        const end = tracker.drawing.line.at(-1);
        if (t > 4 && end) off = Math.max(off, end.y - tracker.state.hands.right.y);
      },
    });
    expect(off).toBeGreaterThan(0.12);
  });
});
