import { describe, expect, it } from 'vitest';
import { FRESH, finished, left, resume, surprise } from '../src/games/run-along/rules/memory';
import { LEVEL_IDS } from '../src/games/run-along/rules/levels';
import { signFor } from '../src/games/run-along/rules/signs';
import type { Hurdle } from '../src/games/run-along/rules/course';

const hurdle = (change: Partial<Hurdle>): Hurdle => ({ id: 0, at: 0, kind: 'cart', answer: 'aside', lanes: [0], ...change });

describe('which sign is shown', () => {
  it('points to the free lane, also when that is the middle one', () => {
    expect(signFor(hurdle({ lanes: [0, 1] }), 0)).toMatchObject({ icon: 'dodgeLeft', lane: -1 });
    expect(signFor(hurdle({ lanes: [-1, 0] }), 0)).toMatchObject({ icon: 'dodgeRight', lane: 1 });
    expect(signFor(hurdle({ lanes: [-1, 1] }), -1)).toMatchObject({ icon: 'dodgeRight', lane: 0 });
    expect(signFor(hurdle({ lanes: [-1, 1] }), 0.9)).toMatchObject({ icon: 'dodgeLeft', lane: 0 });
  });
  it('says stay when the child already stands in the only free lane', () => {
    expect(signFor(hurdle({ lanes: [-1, 1] }), 0.05)).toMatchObject({ icon: 'still', lane: 0, word: 'middle' });
  });
  it('takes the shorter way when both sides are free', () => {
    expect(signFor(hurdle({ lanes: [0] }), -0.6).lane).toBe(-1);
    expect(signFor(hurdle({ lanes: [0] }), 0.6).lane).toBe(1);
  });
  it('knows jumping, ducking and breaking a wall', () => {
    expect(signFor(hurdle({ kind: 'wave', answer: 'jump' }), 0)).toMatchObject({ icon: 'jump', word: 'jump' });
    expect(signFor(hurdle({ kind: 'bar', answer: 'duck' }), 0)).toMatchObject({ icon: 'duckStart', word: 'duck' });
    expect(signFor(hurdle({ kind: 'wall', answer: 'smash' }), 0)).toMatchObject({ icon: 'swing', word: 'smash' });
  });
});

describe('what the game remembers', () => {
  it('starts fresh in the meadow at a medium speed', () => {
    expect(FRESH).toMatchObject({ level: 'meadow', speed: 'medium', at: 0 });
  });
  it('goes on where a run was left, but only in the same level at the same speed', () => {
    const save = { ...FRESH, ...left('snow', 'fast', 300) };
    expect(resume(save, 'snow', 'fast')).toBe(300);
    expect(resume(save, 'snow', 'slow')).toBe(0);
    expect(resume(save, 'moon', 'fast')).toBe(0);
  });
  it('keeps a run of the old version, which only had the meadow', () => {
    expect(resume({ ...FRESH, at: 250 }, 'meadow', 'medium')).toBe(250);
  });
  it('does not keep the first steps', () => {
    expect(left('snow', 'fast', 20).at).toBe(0);
  });
  it('keeps the best stars of every level', () => {
    let save = { ...FRESH, ...finished(FRESH, 'moon', 2, 40) };
    save = { ...save, ...finished(save, 'moon', 1, 60) };
    save = { ...save, ...finished(save, 'snow', 3, 10) };
    expect(save).toMatchObject({ runs: 3, best: 60, at: 0, stars: { moon: 2, snow: 3 } });
  });
  it('surprises with a level that was not finished yet, and never with the last one', () => {
    const stars = Object.fromEntries(LEVEL_IDS.filter((id) => id !== 'lava').map((id) => [id, 1]));
    expect(surprise({ ...FRESH, stars }, 0.99)).toBe('lava');
    const all = { ...FRESH, level: 'candy' as const, stars: { ...stars, lava: 3 } };
    for (let i = 0; i < 1; i += 0.05) expect(surprise(all, i)).not.toBe('candy');
  });
});
