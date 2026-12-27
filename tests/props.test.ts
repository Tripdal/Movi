import { describe, expect, test } from 'vitest';
import { Picture } from '../src/dev/syntheticPicture';
import { isClosed } from '../src/tracking/props/grip';
import { findBlade } from '../src/tracking/props/blade';
import { findLight } from '../src/tracking/props/light';
import { random } from './helpers';

const SKIN: [number, number, number] = [205, 160, 130];
/** Torso length in pixels of these cut-outs. */
const UNIT = 40;

describe('light wand', () => {
  const scene = (seed = 1, background?: [number, number, number]) => new Picture(64, 64, random(seed), background).disc(32, 32, 5, SKIN);

  test.each([
    ['white', [255, 255, 250], [210, 220, 255]],
    ['blue', [235, 250, 255], [40, 110, 255]],
    ['red', [255, 235, 225], [255, 50, 40]],
    ['green', [235, 255, 235], [50, 255, 90]],
  ] as const)('finds a %s light next to the hand', (_name, core, glow) => {
    for (let seed = 1; seed < 12; seed++) {
      const [x, y] = [32 + 11 * Math.cos(seed), 32 + 11 * Math.sin(seed)];
      const picture = scene(seed).disc(x, y, 2, [...glow], 6).disc(x, y, 2.2, [...core], 1).noise();
      const light = findLight(picture, { x: 32, y: 32 }, UNIT);
      expect(light, `seed ${seed}`).not.toBeNull();
      expect(Math.hypot(light!.at.x - x, light!.at.y - y)).toBeLessThan(2);
    }
  });

  test('no light means no light, also in front of a white wall, a window or a white T-shirt', () => {
    for (let seed = 1; seed < 12; seed++) {
      expect(findLight(scene(seed).noise(), { x: 32, y: 32 }, UNIT)).toBeNull();
      expect(findLight(scene(seed, [225, 225, 220]).noise(), { x: 32, y: 32 }, UNIT)).toBeNull();
      const window = scene(seed).line(50, 0, 50, 64, 22, [255, 255, 255]).disc(32, 32, 5, SKIN).noise();
      expect(findLight(window, { x: 32, y: 32 }, UNIT)).toBeNull();
      const shirt = scene(seed).disc(32, 50, 14, [238, 238, 240]).noise();
      expect(findLight(shirt, { x: 32, y: 32 }, UNIT)).toBeNull();
    }
  });

  test('a lamp far from the hand is ignored', () => {
    expect(findLight(scene().disc(4, 4, 2.2, [255, 255, 255], 2).noise(), { x: 32, y: 32 }, UNIT)).toBeNull();
  });
});

describe('toy sword', () => {
  const COLOURS: Record<string, [[number, number, number], number]> = {
    green: [[60, 235, 90], 130],
    blue: [[70, 130, 250], 220],
    red: [[245, 60, 60], 0],
    orange: [[250, 130, 30], 27],
  };
  const angleOff = (a: { hilt: { x: number; y: number }; tip: { x: number; y: number } }, angle: number) => {
    const found = Math.atan2(a.tip.y - a.hilt.y, a.tip.x - a.hilt.x);
    return Math.abs(Math.atan2(Math.sin(found - angle), Math.cos(found - angle)));
  };
  const scene = (seed: number, angle: number, colour: [number, number, number], blur = 1) => {
    const picture = new Picture(96, 96, random(seed)).line(48, 48, 48 - 24 * Math.cos(angle + 0.5), 48 - 24 * Math.sin(angle + 0.5), 7, SKIN);
    const steps = blur;
    for (let i = 0; i < steps; i++) {
      const a = angle + (i / steps - 0.5) * (steps - 1) * 0.12;
      picture.line(48 + 4 * Math.cos(a), 48 + 4 * Math.sin(a), 48 + 42 * Math.cos(a), 48 + 42 * Math.sin(a), 4, colour, steps === 1 ? 1 : 1.6 / steps);
    }
    return picture.disc(48, 48, 5, SKIN).noise();
  };

  test.each(Object.entries(COLOURS))('a %s blade: angle within 6 degrees, from the hand to the tip', (_name, [colour, hue]) => {
    for (let seed = 1; seed < 14; seed++) {
      const angle = seed * 0.55;
      const blade = findBlade(scene(seed, angle, colour), { x: 48, y: 48 }, UNIT, hue);
      expect(blade, `seed ${seed}`).not.toBeNull();
      expect(angleOff(blade!, angle)).toBeLessThan(0.105);
      expect(Math.hypot(blade!.hilt.x - 48, blade!.hilt.y - 48)).toBeLessThan(12);
    }
  });

  test('finds out the colour by itself', () => {
    for (const [colour, hue] of Object.values(COLOURS)) {
      const blade = findBlade(scene(3, 1, colour), { x: 48, y: 48 }, UNIT, null);
      expect(blade).not.toBeNull();
      expect(Math.abs(((blade!.hue - hue + 540) % 360) - 180)).toBeLessThan(15);
    }
  });

  test('a strongly blurred blade is not trusted, instead of giving a wrong angle', () => {
    let wrong = 0;
    for (let seed = 1; seed < 20; seed++) {
      const angle = seed * 0.33;
      const blade = findBlade(scene(seed, angle, COLOURS.green![0], 9), { x: 48, y: 48 }, UNIT, 130);
      if (blade && blade.confidence > 0.5 && angleOff(blade, angle) > 0.35) wrong++;
    }
    expect(wrong).toBe(0);
  });

  test('no sword: skin, a green sofa or a red shirt are not swords', () => {
    for (let seed = 1; seed < 12; seed++) {
      const at = { x: 48, y: 48 };
      const arm = new Picture(96, 96, random(seed)).line(48, 48, 80, 70, 8, SKIN).noise();
      expect(findBlade(arm, at, UNIT, null)).toBeNull();
      const sofa = new Picture(96, 96, random(seed)).line(0, 80, 96, 80, 34, [50, 200, 80]).noise();
      expect(findBlade(sofa, at, UNIT, 130)).toBeNull();
      const shirt = new Picture(96, 96, random(seed)).disc(48, 62, 20, [230, 50, 50]).noise();
      expect(findBlade(shirt, at, UNIT, 0)).toBeNull();
    }
  });
});

describe('closed hand', () => {
  /** 21 points of a hand seen from the front. `curl` 0 is flat, 1 a fist. */
  const hand = (curl: (finger: number) => number) => {
    const points = [{ x: 0, y: 0 }];
    for (let f = 0; f < 5; f++) {
      const a = -0.9 + f * 0.36;
      const lengths = f === 0 ? [0.35, 0.3, 0.25, 0.2] : [0.95, 0.42, 0.26, 0.22];
      let [x, y, turn] = [0, 0, 0];
      lengths.forEach((l, k) => {
        if (k > 0) turn += curl(f) * 1.5;
        const c = Math.cos(turn);
        x += Math.sin(a) * l * c;
        y -= Math.cos(a) * l * c;
        points.push({ x, y });
      });
    }
    return points;
  };
  test('fist and pointing finger draw, an open hand does not', () => {
    expect(isClosed(hand(() => 1))).toBe(true);
    expect(isClosed(hand((f) => (f === 1 ? 0 : 1)))).toBe(true);
    expect(isClosed(hand(() => 0))).toBe(false);
    expect(isClosed(hand(() => 0.2))).toBe(false);
  });
});
