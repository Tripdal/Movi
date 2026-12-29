import { describe, expect, test } from 'vitest';
import { ARMS } from '../src/dev/syntheticBody';
import { handOnScreen } from '../src/engine/handCursor';
import { SmoothPoint } from '../src/engine/smoothPoint';
import { play } from './helpers';

const HEIGHT = 1080;
const PICTURE = 1 / 60;
const rms = (values: number[]) => Math.sqrt(values.reduce((sum, v) => sum + v * v, 0) / values.length);

/** The place of the light in each picture (60 per second), for a hand seen by a noisy camera with 25 frames per second. */
function light(wristX: (t: number) => number): number[] {
  const seen: { t: number; x: number; y: number }[] = [];
  play(10, (t) => ({ rightWrist: { ...ARMS.up(1), x: wristX(t), y: 0.3, z: 0.2 } }), {
    fps: 25,
    noise: 0.003,
    onState: (t, { state }) => seen.push({ t, ...handOnScreen(state.hands.right, 'right') }),
  });
  const point = new SmoothPoint();
  const xs: number[] = [];
  for (let t = 0, i = 0; t < 9.9; t += PICTURE) {
    while (seen[i + 1] && seen[i + 1]!.t <= t) i++;
    point.follow(PICTURE, seen[i]!);
    if (t > 2) xs.push(point.at.x * (16 / 9) * HEIGHT);
  }
  return xs;
}

describe('a light that follows the hand', () => {
  test('hardly trembles over a hand that keeps still', () => {
    const xs = light(() => 0.3);
    expect(rms(xs.slice(1).map((x, i) => x - xs[i]!))).toBeLessThan(0.8);
  });

  test('glides between the camera frames instead of jumping', () => {
    const xs = light((t) => 0.3 + 0.6 * Math.sin(t * 2.2));
    expect(rms(xs.slice(2).map((x, i) => x - 2 * xs[i + 1]! + xs[i]!))).toBeLessThan(3);
  });

  test('is at the hand soon after a quick move, and does not swing past it', () => {
    const point = new SmoothPoint();
    point.follow(PICTURE, { x: 0.2, y: 0.5 });
    let most = 0;
    for (let t = 0; t < 0.2; t += PICTURE) most = Math.max(most, point.follow(PICTURE, { x: 0.8, y: 0.5 }).x);
    expect(point.at.x).toBeGreaterThan(0.74);
    for (let t = 0; t < 1; t += PICTURE) most = Math.max(most, point.follow(PICTURE, { x: 0.8, y: 0.5 }).x);
    expect(most).toBeLessThan(0.81);
  });

  test('starts at the hand, and also after it was gone', () => {
    const point = new SmoothPoint();
    expect(point.follow(PICTURE, { x: 0.7, y: 0.2 })).toEqual({ x: 0.7, y: 0.2 });
    point.reset();
    expect(point.follow(PICTURE, { x: 0.1, y: 0.9 })).toEqual({ x: 0.1, y: 0.9 });
  });

  test('survives a long pause between two pictures', () => {
    const point = new SmoothPoint();
    point.follow(PICTURE, { x: 0, y: 0 });
    expect(point.follow(2, { x: 1, y: 1 }).x).toBeCloseTo(1, 1);
  });
});
