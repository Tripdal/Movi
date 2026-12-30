import { describe, expect, test } from 'vitest';
import { HoldTimer } from '../src/engine/holdTimer';
import { translate, type Language } from '../src/engine/i18n';
import { benchmark, pixelRatio, QUALITY, QualityController, type QualityLevel, type TrackingLoad } from '../src/engine/quality';
import { createStore, type StorageLike } from '../src/engine/storage';
import { BreakClock } from '../src/engine/breakClock';
import cs from '../src/i18n/cs.json';
import en from '../src/i18n/en.json';

function memory(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data = { ...initial };
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
}

describe('storage', () => {
  const defaults = { volume: 0.8, name: 'none' };
  const open = (storage: StorageLike) => createStore({ key: 'k', version: 2, defaults, storage });

  test('starts with the defaults', () => expect(open(memory()).get()).toEqual(defaults));

  test('remembers a change', () => {
    const storage = memory();
    open(storage).set({ volume: 0.2 });
    expect(open(storage).get()).toEqual({ volume: 0.2, name: 'none' });
  });

  test.each(['', '{', 'null', '[]', '42', '{"version":2}', '{"version":2,"data":null}'])(
    'survives corrupt data: %s',
    (text) => expect(open(memory({ k: text })).get()).toEqual(defaults),
  );

  test('drops only the fields that have the wrong type', () => {
    const text = JSON.stringify({ version: 2, data: { volume: 'loud', name: 'Ema', extra: 1 } });
    expect(open(memory({ k: text })).get()).toEqual({ volume: 0.8, name: 'Ema' });
  });

  test('migrates older data', () => {
    const storage = memory({ k: JSON.stringify({ version: 1, data: { loudness: 0.5 } }) });
    const store = createStore({
      key: 'k',
      version: 2,
      defaults,
      storage,
      migrate: (data) => ({ volume: data.loudness }),
    });
    expect(store.get().volume).toBe(0.5);
  });

  test('works when the browser forbids storage', () => {
    const blocked: StorageLike = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    const store = open(blocked);
    store.set({ volume: 0.1 });
    expect(store.get().volume).toBe(0.1);
  });
});

describe('translations', () => {
  test('Czech and English have the same keys', () => {
    expect(Object.keys(cs).sort()).toEqual(Object.keys(en).sort());
  });
  test('no text is empty', () => {
    for (const text of [...Object.values(cs), ...Object.values(en)]) expect(text.trim()).not.toBe('');
  });
  test('fills in values', () => {
    expect(translate({ hello: 'Hi {name}!' }, 'hello', { name: 'Ema' })).toBe('Hi Ema!');
  });
  test('shows the key when a text is missing', () => expect(translate({}, 'nope')).toBe('nope'));
  test('languages', () => {
    const languages: Language[] = ['en', 'cs'];
    expect(languages).toHaveLength(2);
  });
});

describe('hold to press', () => {
  test('presses after about a second on the same button', () => {
    const timer = new HoldTimer<string>(1);
    let pressed = null;
    let time = 0;
    while (!pressed && time < 5) {
      pressed = timer.update('play', 0.05).pressed;
      time += 0.05;
    }
    expect(pressed).toBe('play');
    expect(time).toBeCloseTo(1, 1);
  });

  test('presses only once until the hand leaves the button', () => {
    const timer = new HoldTimer<string>(1);
    let count = 0;
    for (let i = 0; i < 100; i++) if (timer.update('play', 0.05).pressed) count++;
    expect(count).toBe(1);
    for (let i = 0; i < 20; i++) timer.update(null, 0.05);
    for (let i = 0; i < 30; i++) if (timer.update('play', 0.05).pressed) count++;
    expect(count).toBe(2);
  });

  test('a short wobble off the button does not start again from zero', () => {
    const timer = new HoldTimer<string>(1);
    for (let i = 0; i < 14; i++) timer.update('play', 0.05);
    for (let i = 0; i < 2; i++) timer.update(null, 0.05);
    expect(timer.update('play', 0.05).progress).toBeGreaterThan(0.4);
  });

  test('a button that appears under a resting hand waits until the hand moves', () => {
    const timer = new HoldTimer<string>(1);
    const here = { x: 0.5, y: 0.5 };
    timer.update('place', 1, here);
    // The next menu opens and one of its buttons is exactly where the hand still is.
    for (let i = 0; i < 30; i++) expect(timer.update('speed', 0.1, { x: 0.5 + (i % 2) * 0.02, y: 0.5 }).pressed).toBeNull();
    timer.update('speed', 0.1, { x: 0.6, y: 0.5 });
    expect(timer.update('speed', 1, here).pressed).toBe('speed');
  });
  test('a hand that is already up when the menu opens has to move first', () => {
    const timer = new HoldTimer<string>(1);
    timer.settle({ x: 0.5, y: 0.5 });
    expect(timer.update('place', 1, { x: 0.52, y: 0.5 }).pressed).toBeNull();
    expect(timer.update('place', 1, { x: 0.3, y: 0.5 }).pressed).toBe('place');
  });
  test('a hand that was taken down may press the same place again', () => {
    const timer = new HoldTimer<string>(1);
    timer.update('place', 1, { x: 0.5, y: 0.5 });
    timer.update(null, 1);
    expect(timer.update('speed', 1, { x: 0.5, y: 0.5 }).pressed).toBe('speed');
  });
  test('moving to another button starts again', () => {
    const timer = new HoldTimer<string>(1);
    for (let i = 0; i < 15; i++) timer.update('play', 0.05);
    expect(timer.update('stop', 0.05).progress).toBeLessThan(0.1);
  });
});

describe('quality', () => {
  const calm: TrackingLoad = { fps: 30, busy: 0.4 };
  const starved = (fps: number): TrackingLoad => ({ fps, busy: 0.95 });
  const run = (controller: QualityController, seconds: number, frameMs: number, tracking: TrackingLoad | null = calm) => {
    for (let t = 0; t < seconds * 1000; t += frameMs) controller.frame(frameMs, tracking);
  };
  test('stays when everything is smooth', () => {
    const c = new QualityController('high');
    run(c, 20, 16.7);
    expect(c.level).toBe('high');
    expect(c.turns).toBe(false);
  });
  test('goes down step by step on a slow device', () => {
    const c = new QualityController('high');
    run(c, 4, 40);
    expect(c.level).toBe('medium');
    run(c, 10, 40);
    expect(c.level).toBe('low');
  });
  test('goes down when tracking suffers, although the picture is smooth', () => {
    const c = new QualityController('medium');
    run(c, 4, 16.7, starved(18));
    expect(c.level).toBe('low');
  });
  test('below the lowest level it still gives tracking more room: first fewer pixels, then fewer pictures', () => {
    const c = new QualityController('low');
    const size = () => 1280 * 720 * pixelRatio(c.settings, 1280, 720, 1) ** 2;
    const before = size();
    run(c, 4, 16.7, starved(18));
    expect(size()).toBeLessThan(before * 0.6);
    expect(c.turns).toBe(false);
    expect(c.exhausted).toBe(false);
    run(c, 4, 16.7, starved(18));
    expect(c.turns).toBe(true);
    expect(c.exhausted).toBe(true);
  });
  test('a camera that is slow in the dark is no reason to spoil the picture', () => {
    const c = new QualityController('high');
    run(c, 20, 16.7, { fps: 14, busy: 0.3 });
    expect(c.level).toBe('high');
  });
  test('when tracking hardly gets a turn, nobody waits through every level', () => {
    const c = new QualityController('high');
    run(c, 4, 16.7, starved(4));
    expect(c.level).toBe('low');
  });
  test('ignores one long hiccup such as a hidden tab', () => {
    const c = new QualityController('high');
    run(c, 2, 16.7);
    c.frame(9000, calm);
    run(c, 4, 16.7);
    expect(c.level).toBe('high');
  });
  test('a computer that needs more than half a second for every picture is helped as well', () => {
    const c = new QualityController('high');
    run(c, 8, 650);
    expect(c.level).toBe('low');
  });
  test('a level chosen by hand is never changed, but tracking still gets its turn', () => {
    const c = new QualityController('high', false);
    run(c, 20, 60);
    expect([c.level, c.turns]).toEqual(['high', false]);
    run(c, 4, 16.7, starved(10));
    expect(c.level).toBe('high');
    expect(c.turns).toBe(true);
  });
  test('fewer pictures are only drawn for the sake of tracking', () => {
    const c = new QualityController('low');
    run(c, 30, 40);
    expect(c.turns).toBe(false);
  });
});

describe('taking turns with the detector', () => {
  test('normally every picture is drawn', () => {
    expect(new QualityController('low').mayDraw(16, false)).toBe(true);
  });
  test('when tracking starves, one picture is drawn for every pose, but the game never stands still', () => {
    const c = new QualityController('low', true, 4);
    expect(c.mayDraw(16, false)).toBe(false);
    expect(c.mayDraw(16, true)).toBe(true);
    expect(c.mayDraw(120, false)).toBe(true);
  });
});

describe('resolution', () => {
  test('a small window is drawn as sharp as the level allows', () => {
    expect(pixelRatio(QUALITY.high, 1280, 720, 2)).toBe(2);
    expect(pixelRatio(QUALITY.high, 1280, 720, 1)).toBe(1);
  });
  test('a 4K television does not cost more than the level allows', () => {
    for (const level of ['low', 'medium', 'high'] as const) {
      const ratio = pixelRatio(QUALITY[level], 3840, 2160, 1);
      expect(3840 * 2160 * ratio * ratio).toBeLessThanOrEqual(QUALITY[level].maxPixels * 1.001);
    }
    expect(QUALITY.low.maxPixels).toBeLessThan(QUALITY.medium.maxPixels);
    expect(QUALITY.medium.maxPixels).toBeLessThan(QUALITY.high.maxPixels);
  });
});

describe('break reminder', () => {
  test('comes after 15 minutes of play and then again after the next 15', () => {
    const clock = new BreakClock(15);
    let reminders = 0;
    for (let s = 0; s < 31 * 60; s++) if (clock.play(1)) reminders++;
    expect(reminders).toBe(2);
  });
  test('a long rest starts the time again', () => {
    const clock = new BreakClock(15);
    for (let s = 0; s < 14 * 60; s++) clock.play(1);
    clock.rest(6 * 60);
    let reminded = false;
    for (let s = 0; s < 5 * 60; s++) reminded ||= clock.play(1);
    expect(reminded).toBe(false);
  });
});

describe('quick benchmark before a game starts', () => {
  /** A computer that needs this many ms per picture, and longer for the first one of each level. */
  const computer = (ms: Record<QualityLevel, number>) => {
    const drawn: QualityLevel[] = [];
    let first = '';
    return {
      drawn,
      draw: (level: QualityLevel) => {
        drawn.push(level);
        if (first === level) return ms[level];
        first = level;
        return ms[level] * 20;
      },
    };
  };

  test('a fast computer keeps the best level, although the first picture is slow', () => {
    expect(benchmark('high', computer({ high: 6, medium: 4, low: 2 }).draw)).toBe('high');
  });
  test('a weaker computer gets the first level that leaves time for the tracking', () => {
    expect(benchmark('high', computer({ high: 30, medium: 7, low: 5 }).draw)).toBe('medium');
    expect(benchmark('high', computer({ high: 40, medium: 22, low: 12 }).draw)).toBe('low');
  });
  test('a level that would take most of the time away from the tracking is too heavy', () => {
    expect(benchmark('high', computer({ high: 12, medium: 6, low: 3 }).draw)).toBe('medium');
  });
  test('it never goes above the level it starts from', () => {
    expect(benchmark('medium', computer({ high: 1, medium: 1, low: 1 }).draw)).toBe('medium');
  });
  test('a very slow computer is not kept busy', () => {
    const slow = computer({ high: 900, medium: 500, low: 200 });
    expect(benchmark('high', slow.draw)).toBe('low');
    expect(slow.drawn.length).toBeLessThanOrEqual(2);
  });
  test('one hiccup does not count', () => {
    let n = 0;
    expect(benchmark('high', () => (n++ === 2 ? 80 : 7))).toBe('high');
  });
});
