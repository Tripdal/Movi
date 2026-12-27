import { describe, expect, test } from 'vitest';
import { drawInAir, OUTLINES } from '../src/dev/airShapes';
import { recognise, type Point } from '../src/tracking/drawing/recogniser';
import { random } from './helpers';

const BASIC = ['circle', 'zigzag', 'triangle', 'spiral', 'vee'];

function drawn(shape: string, seed: number, mess: number, size = 1): Point[] {
  const rand = random(seed);
  const stroke = drawInAir(shape, rand, mess);
  return Array.from({ length: Math.ceil(stroke.seconds * 30) + 1 }, (_, i) => {
    const [x, y] = stroke.at(i / 30);
    return { x: x * size + 3 + (rand() - 0.5) * 0.03, y: y * size - 7 + (rand() - 0.5) * 0.03 };
  });
}

/** Share of right answers for each shape, with everything that went wrong. */
function confusion(shapes: string[], mess: number, each = 60) {
  const wrong: Record<string, number> = {};
  const right: Record<string, number> = {};
  for (const shape of shapes) {
    let good = 0;
    for (let i = 0; i < each; i++) {
      const { shape: found } = recognise(drawn(shape, i * 31 + shape.length * 7 + shape.charCodeAt(0), mess), shapes);
      if (found === shape) good++;
      else wrong[`${shape} → ${found}`] = (wrong[`${shape} → ${found}`] ?? 0) + 1;
    }
    right[shape] = good / each;
  }
  return { right, wrong };
}

describe('recognising shapes', () => {
  test('an exact drawing is found with high confidence, at any size and place', () => {
    for (const shape of BASIC) {
      for (const size of [0.2, 5]) {
        const line = OUTLINES[shape]!.line.map(([x, y]) => ({ x: x * size + 9, y: y * size }));
        const match = recognise(line, BASIC);
        expect(match.shape, shape).toBe(shape);
        expect(match.confidence, shape).toBeGreaterThan(0.6);
      }
    }
  });

  test('typical child drawings: at least 95 % right for each of the five first spells', () => {
    const { right, wrong } = confusion(BASIC, 1);
    expect(Math.min(...Object.values(right)), JSON.stringify({ right, wrong })).toBeGreaterThanOrEqual(0.95);
  });

  test('wild drawings of a small child: at least 80 % right, and hardly ever a wrong spell', () => {
    const { right, wrong } = confusion(BASIC, 1.6);
    expect(Math.min(...Object.values(right)), JSON.stringify({ right, wrong })).toBeGreaterThanOrEqual(0.8);
    const mistaken = Object.entries(wrong).filter(([k]) => !k.endsWith('null')).reduce((sum, [, n]) => sum + n, 0);
    expect(mistaken / (60 * BASIC.length), JSON.stringify(wrong)).toBeLessThan(0.05);
  });

  test('any five shapes of the spellbook can be equipped together', { timeout: 15_000 }, () => {
    const all = Object.keys(OUTLINES);
    const rand = random(77);
    const totals: Record<string, [good: number, all: number]> = {};
    const wrong: Record<string, number> = {};
    for (let round = 0; round < 25; round++) {
      const five = [...all].map((s) => [rand(), s] as const).sort((a, b) => a[0] - b[0]).slice(0, 5).map((x) => x[1]);
      const result = confusion(five, 1, 12);
      for (const shape of five) {
        const total = (totals[shape] ??= [0, 0]);
        total[0] += result.right[shape]! * 12;
        total[1] += 12;
      }
      for (const [k, n] of Object.entries(result.wrong)) wrong[k] = (wrong[k] ?? 0) + n;
    }
    const worst = Math.min(...Object.values(totals).map(([good, n]) => good / n));
    expect(worst, JSON.stringify({ totals, wrong })).toBeGreaterThanOrEqual(0.85);
  });

  test('only equipped shapes are considered', () => {
    const match = recognise(drawn('circle', 4, 0.5), ['zigzag', 'vee']);
    expect(match.shape).toBeNull();
    expect(match.scores.map((s) => s.shape).sort()).toEqual(['vee', 'zigzag']);
  });

  test('straight lines and scribbles are not spells', () => {
    const line = Array.from({ length: 20 }, (_, i) => ({ x: i * 0.1, y: i * 0.03 }));
    expect(recognise(line, BASIC).shape).toBeNull();
    let taken = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const rand = random(seed);
      const waves = Array.from({ length: 4 }, () => [rand() - 0.5, rand() * 3 + 0.5, rand() * 6, rand() - 0.5, rand() * 3 + 0.5, rand() * 6]);
      const scribble = Array.from({ length: 45 }, (_, i) => {
        const s = (i / 45) * 6;
        return waves.reduce((p, [a, f, q, b, g, r]) => ({ x: p.x + a! * Math.sin(f! * s + q!), y: p.y + b! * Math.sin(g! * s + r!) }), { x: 0, y: 0 });
      });
      if (recognise(scribble, BASIC).shape) taken++;
    }
    expect(taken).toBeLessThan(15);
  });

  test('raising the hand before and lowering it after the shape does not matter', () => {
    let good = 0;
    const each = 40;
    for (const shape of BASIC) {
      for (let i = 0; i < each; i++) {
        const line = drawn(shape, i + 900, 0.8);
        const [a, b] = [line[0]!, line.at(-1)!];
        const lead = Array.from({ length: 5 }, (_, k) => ({ x: a.x + 0.25 - k * 0.05, y: a.y - 0.75 + k * 0.15 }));
        const tail = Array.from({ length: 4 }, (_, k) => ({ x: b.x + k * 0.03, y: b.y - k * 0.13 }));
        if (recognise([...lead, ...line, ...tail], BASIC).shape === shape) good++;
      }
    }
    expect(good / (each * BASIC.length)).toBeGreaterThan(0.9);
  });
});
