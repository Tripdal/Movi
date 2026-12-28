import { describe, expect, it } from 'vitest';
import { seeded } from '../src/engine/scatter';
import { faceNow } from '../src/games/pets/rules/face';
import { CARE, Flick, HIDEOUTS, landing, MudSpots, nextHideout, strokeGain, tray, Tricks, tastes } from '../src/games/pets/rules/care';
import { HATS, PETS, TREATS } from '../src/games/pets/rules/pets';
import { ACTIVE, hatsFor, newHat, planVisit } from '../src/games/pets/rules/visit';

const LEVELS = ['small', 'medium', 'big'] as const;

describe('a visit', () => {
  it('starts with stroking, ends with a hat and never repeats a wish', () => {
    for (const level of LEVELS) {
      for (let seed = 1; seed < 40; seed++) {
        const plan = planVisit(level, seeded(seed));
        expect(plan[0]).toBe('stroke');
        expect(plan.at(-1)).toBe('hat');
        expect(new Set(plan).size).toBe(plan.length);
      }
    }
  });
  it('is longer for older children', () => {
    expect(LEVELS.map((l) => planVisit(l, seeded(3)).length)).toEqual([5, 6, 8]);
  });
  it('takes turns between wild and quiet wishes, so nobody gets tired', () => {
    for (let seed = 1; seed < 40; seed++) {
      const plan = planVisit('big', seeded(seed));
      for (let i = 1; i < plan.length; i++) expect(ACTIVE.has(plan[i]!) && ACTIVE.has(plan[i - 1]!)).toBe(false);
    }
  });
  it('always has a snack', () => {
    for (let seed = 1; seed < 40; seed++) expect(planVisit('small', seeded(seed))).toContain('feed');
  });
  it('brings a new hat until all are found', () => {
    expect(hatsFor(0).length).toBeGreaterThanOrEqual(2);
    for (let visits = 0; hatsFor(visits).length < HATS.length; visits++) expect(hatsFor(visits)).not.toContain(newHat(visits));
    expect(newHat(50)).toBeNull();
  });
});

describe('stroking', () => {
  const seconds = (speed: number, level: (typeof LEVELS)[number]) => 1 / strokeGain(speed, level);
  it('takes a few seconds and a little longer for older children', () => {
    expect(seconds(0.5, 'small')).toBeLessThan(5);
    expect(seconds(0.5, 'big')).toBeGreaterThan(seconds(0.5, 'small'));
  });
  it('counts a hand that only rests on the pet, but slowly', () => {
    expect(strokeGain(0, 'small')).toBeGreaterThan(0);
    expect(strokeGain(0, 'small')).toBeLessThan(strokeGain(0.4, 'small') / 2);
  });
  it('gives nothing extra for wild rubbing', () => {
    expect(strokeGain(4, 'medium')).toBeLessThanOrEqual(strokeGain(0.6, 'medium'));
  });
});

describe('snacks', () => {
  it('offers three different ones and the favourite is always there', () => {
    for (const pet of PETS) {
      for (let seed = 1; seed < 20; seed++) {
        const offer = tray(pet.likes, seeded(seed));
        expect(offer).toContain(pet.likes);
        expect(new Set(offer).size).toBe(3);
      }
    }
  });
  it('small children can feed anything, others look for the favourite', () => {
    const other = TREATS.find((t) => t !== 'bone')!;
    expect(tastes(other, 'bone', 'small')).toBe(true);
    expect(tastes(other, 'bone', 'medium')).toBe(false);
    expect(tastes('bone', 'bone', 'big')).toBe(true);
  });
});

describe('throwing', () => {
  const run = (flick: Flick, speeds: number[]) => speeds.filter((v) => flick.update(1 / 30, { vx: 0, vy: v, speed: Math.abs(v) })).length;
  it('lets go once when the hand moves fast', () => {
    expect(run(new Flick(), [...Array<number>(20).fill(0.1), 1, 3, 5, 5, 4, 2, 0])).toBe(1);
  });
  it('does not throw a ball that has only just been picked up', () => {
    expect(run(new Flick(), [5, 5, 4])).toBe(0);
  });
  it('holds on while the hand moves slowly', () => {
    expect(run(new Flick(), Array<number>(90).fill(0.8))).toBe(0);
  });
  it('lands in the garden, on the side the hand moved to', () => {
    for (const vx of [-20, -2, 0, 2, 20]) {
      const { x, z } = landing(vx, 3);
      expect(Math.abs(x)).toBeLessThanOrEqual(CARE.garden.x);
      expect(z).toBeLessThan(CARE.garden.near);
      expect(z).toBeGreaterThan(CARE.garden.far);
      if (vx) expect(Math.sign(x)).toBe(Math.sign(vx));
    }
  });
  it('goes further with more swing', () => {
    expect(landing(0, 6).z).toBeLessThan(landing(0, 2.5).z);
  });
});

describe('copy me', () => {
  it('is done after enough different moves', () => {
    const tricks = new Tricks('small');
    expect(tricks.do('jump')).toBe(true);
    expect(tricks.do('jump')).toBe(false);
    expect(tricks.finished).toBe(false);
    for (const m of ['duckStart', 'handsUp'] as const) tricks.do(m);
    expect(tricks.finished).toBe(true);
  });
  it('is also done when a child loves one move and repeats it', () => {
    const tricks = new Tricks('small');
    for (let i = 0; i < 6; i++) tricks.do('jump');
    expect(tricks.finished).toBe(true);
  });
});

describe('a muddy pet', () => {
  it('gets clean where the sponge rubs', () => {
    const mud = new MudSpots(3);
    for (let i = 0; i < 200; i++) mud.wipe(1, 0.6, 1 / 30);
    expect(mud.left[1]).toBe(0);
    expect(mud.left[0]).toBe(1);
    expect(mud.clean).toBe(false);
  });
  it('a sponge that is only held there cleans slowly', () => {
    const [rub, hold] = [new MudSpots(1), new MudSpots(1)];
    for (let i = 0; i < 20; i++) {
      rub.wipe(0, 0.6, 1 / 30);
      hold.wipe(0, 0, 1 / 30);
    }
    expect(hold.left[0]).toBeLessThan(1);
    expect(hold.left[0]).toBeGreaterThan(rub.left[0]!);
  });
  it('is clean when all spots are gone', () => {
    const mud = new MudSpots(2);
    for (let i = 0; i < 400; i++) mud.wipe(i % 2, 0.6, 1 / 30);
    expect(mud.clean).toBe(true);
  });
});

describe('hide and seek', () => {
  it('never uses the same place twice in a row', () => {
    const random = seeded(5);
    let last: number | null = null;
    const seen = new Set<number>();
    for (let i = 0; i < 60; i++) {
      const next = nextHideout(last, random);
      expect(next).not.toBe(last);
      seen.add(next);
      last = next;
    }
    expect(seen.size).toBe(HIDEOUTS);
  });
});

it('a sleeping pet keeps its eyes shut, even with a hand still on it', () => {
  expect(faceNow({ show: null, bliss: 0.5, asleep: true, mood: 'sleep' })).toBe('sleep');
  expect(faceNow({ show: null, bliss: 0.5, asleep: false, mood: 'smile' })).toBe('joy');
  expect(faceNow({ show: 'oh', bliss: 0.5, asleep: false, mood: 'smile' })).toBe('oh');
  expect(faceNow({ show: null, bliss: 0.1, asleep: false, mood: 'smile' })).toBe('smile');
});
