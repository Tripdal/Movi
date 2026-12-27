import { describe, expect, test } from 'vitest';
import { neutralState } from '../src/tracking/playerInput';
import { AirSword, type SeenBlade } from '../src/tracking/airSword';

const DEG = Math.PI / 180;
/** An arm of a fixed length. Angles in degrees, 0 points right, 90 up. */
function arm(sword: AirSword, forearm: number, blade: Partial<SeenBlade> & { angle?: number } = {}, { speed = 0, dt = 1 / 30, x = 0.3, y = 0 } = {}) {
  const { hands } = neutralState();
  Object.assign(hands.right, { visible: true, x, y, speed });
  const elbows = { left: { x: -0.3, y: -0.5 }, right: { x: x - 0.5 * Math.cos(forearm * DEG), y: y - 0.5 * Math.sin(forearm * DEG) } };
  const seen: SeenBlade | null =
    blade.angle === undefined
      ? null
      : { side: 'right', hue: 120, confidence: 0.9, hilt: { x, y }, tip: { x: x + Math.cos(blade.angle * DEG), y: y + Math.sin(blade.angle * DEG) }, ...blade };
  sword.update(hands, elbows, seen, dt);
}
const off = (sword: AirSword, degrees: number) => Math.abs(Math.atan2(Math.sin(sword.angle - degrees * DEG), Math.cos(sword.angle - degrees * DEG))) / DEG;
const ready = () => Object.assign(new AirSword(), { enabled: true });

describe('sword in the hand', () => {
  test('without a toy the blade goes on where the forearm points', () => {
    const s = ready();
    for (let i = 0; i < 30; i++) arm(s, 60);
    expect(off(s, 60)).toBeLessThan(3);
    expect(s.source).toBe('arm');
    for (let i = 0; i < 6; i++) arm(s, 120);
    expect(off(s, 120)).toBeLessThan(12);
  });

  test('a toy sword that is seen clearly decides the angle', () => {
    const s = ready();
    for (let i = 0; i < 30; i++) arm(s, 40, { angle: 85 });
    expect(off(s, 85)).toBeLessThan(3);
    expect(s.source).toBe('blade');
  });

  test('when a fast swing blurs the toy, the arm carries the angle on without a jump', () => {
    const s = ready();
    for (let i = 0; i < 40; i++) arm(s, 40, { angle: 80 });
    let last = s.angle;
    for (let i = 0; i <= 8; i++) {
      arm(s, 40 + i * 12, i % 3 === 0 ? { angle: 0, confidence: 0.2 } : {}, { speed: 6 });
      expect(Math.abs(s.angle - last) / DEG).toBeLessThan(30);
      last = s.angle;
    }
    for (let i = 0; i < 4; i++) arm(s, 136, {}, { speed: 6 });
    expect(off(s, 176)).toBeLessThan(15);
  });

  test('an arm that points at the camera has no direction, so the last one stays', () => {
    const s = ready();
    for (let i = 0; i < 30; i++) arm(s, 70);
    const { hands } = neutralState();
    Object.assign(hands.right, { visible: true, x: 0.3, y: 0 });
    for (let i = 0; i < 30; i++) s.update(hands, { left: { x: -0.3, y: -0.5 }, right: { x: 0.28 + (i % 2) * 0.04, y: 0.01 } }, null, 1 / 30);
    expect(off(s, 70)).toBeLessThan(20);
  });

  test('the colour is learned while the toy is held still, not while something flashes past', () => {
    const s = ready();
    expect(s.wish).toBe(true);
    for (let i = 0; i < 40; i++) arm(s, 60, { angle: 60, hue: (i * 77) % 360 });
    expect(s.wish).toBe(true);
    for (let i = 0; i < 40; i++) arm(s, 60, { angle: 60 }, { speed: 4 });
    expect(s.wish).toBe(true);
    for (let i = 0; i < 12; i++) arm(s, 60, { angle: 60, hue: 118 + (i % 5) });
    expect(s.learning).toBeGreaterThan(0.2);
    expect(s.learning).toBeLessThan(1);
    for (let i = 0; i < 25; i++) arm(s, 60, { angle: 60, hue: 118 + (i % 5) });
    expect(s.wish).toBeGreaterThan(112);
    expect(s.wish).toBeLessThan(128);
    expect(s.colour).toContain('hsl(1');
    // Put away: after a while any colour may be a sword again.
    for (let i = 0; i < 30 * 9; i++) arm(s, 60);
    expect(s.wish).toBe(true);
    expect(s.colour).toBeNull();
  });

  test('it changes to the hand that swings', () => {
    const s = ready();
    for (let i = 0; i < 10; i++) arm(s, 60);
    expect(s.hand).toBe('right');
    const { hands } = neutralState();
    Object.assign(hands.right, { visible: true, x: 0.4, y: -0.9, speed: 0.2 });
    Object.assign(hands.left, { visible: true, x: -0.3, y: 0.2, speed: 4 });
    for (let i = 0; i < 4; i++) s.update(hands, { left: { x: -0.3, y: -0.3 }, right: { x: 0.4, y: -0.4 } }, null, 1 / 30);
    expect(s.hand).toBe('left');
    expect(off(s, 90)).toBeLessThan(40);
  });

  test('switched off it looks for nothing', () => {
    expect(new AirSword().wish).toBe(false);
  });
});
