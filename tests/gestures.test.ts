import { describe, expect, test } from 'vitest';
import { ARMS, bodyLandmarks, standing, torsoOf } from '../src/dev/syntheticBody';
import { jumpLift, play, pulse, running, smooth, type PlayOptions } from './helpers';

const PLAYERS: [string, PlayOptions][] = [
  ['4-year-old', { height: 1.03, distance: 1.9 }],
  ['7-year-old', { height: 1.24, distance: 2.2 }],
  ['10-year-old, legs hidden', { height: 1.4, distance: 1.9, hideLegs: true }],
  ['adult', { height: 1.8, distance: 2.8 }],
  ['7-year-old on a 60 fps camera', { height: 1.24, distance: 2.2, fps: 60 }],
  ['7-year-old at only 15 fps', { height: 1.24, distance: 2.2, fps: 15 }],
];

/** Dip, take-off, flight and a soft landing. */
const jumpAt = (t: number, at: number, height: number) => ({
  lift: jumpLift(t, at, height),
  squat: 0.12 * pulse(t, at - 0.3, at + 0.02, 0.14) + 0.2 * pulse(t, at + 0.42, at + 0.8, 0.12),
});

describe.each(PLAYERS)('%s', (_name, who) => {
  const T = torsoOf(who.height!);
  const lively = 0.42 * T;

  test('one jump gives exactly one jump event and nothing else', () => {
    const { names } = play(3, (t) => jumpAt(t, 1, lively), who);
    expect(names).toEqual(['jump']);
  });

  test('a jump is reported while the player is still in the air', () => {
    const { named } = play(3, (t) => jumpAt(t, 1, lively), who);
    const delay = named('jump')[0]!.t - 1000;
    expect(delay).toBeGreaterThan(0);
    expect(delay).toBeLessThan(who.fps === 15 ? 200 : 150);
  });

  test('squatting down gives one duckStart and one duckEnd', () => {
    const { names } = play(4, (t) => ({ squat: 0.9 * pulse(t, 1, 2.6, 0.3) }), who);
    expect(names).toEqual(['duckStart', 'duckEnd']);
  });

  test('bending forward also counts as ducking', () => {
    const { names } = play(4, (t) => ({ bend: 0.95 * pulse(t, 1, 2.6, 0.35) }), who);
    expect(names).toEqual(['duckStart', 'duckEnd']);
  });

  test('running on the spot is running, not jumping', () => {
    let intensity = 0;
    const { names } = play(6, (t) => running(t, 3.2, 0.13 * T), {
      ...who,
      onState: (_t, tracker) => (intensity = tracker.state.runIntensity),
    });
    expect(intensity).toBeGreaterThan(0.5);
    expect(names).toEqual([]);
  });

  test('a jump in the middle of a run is found', () => {
    const { names } = play(
      7,
      (t) => (t > 3.95 && t < 4.7 ? jumpAt(t, 4, 0.5 * T) : running(t, 3, 0.1 * T)),
      who,
    );
    expect(names).toEqual(['jump']);
  });

  test('a quick step to the right gives dodgeRight and moves laneX', () => {
    let lane = 0;
    const { names } = play(3, (t) => ({ x: 1.1 * T * smooth(1, 1.4, t) }), {
      ...who,
      onState: (_t, tracker) => (lane = tracker.state.laneX),
    });
    expect(names).toEqual(['dodgeRight']);
    expect(lane).toBeGreaterThan(0.7);
  });

  test('a quick lean to the left gives one dodgeLeft, also when coming back', () => {
    let lean = 0;
    const { names } = play(5, (t) => ({ lean: -0.55 * pulse(t, 1, 2.6, 0.3) }), {
      ...who,
      onState: (_t, tracker) => (lean = Math.min(lean, tracker.state.leanX)),
    });
    expect(names).toEqual(['dodgeLeft']);
    expect(lean).toBeLessThan(-0.8);
  });

  test('raising both hands gives handsUp and no jump', () => {
    const { names } = play(
      4,
      (t) => {
        const k = pulse(t, 1, 2.8, 0.45);
        const move = (side: -1 | 1) => ({ x: side * (0.12 + 0.7 * k * (1 - k) * 4), y: -1.05 + 2.1 * k, z: 0.1 });
        return { leftWrist: move(-1), rightWrist: move(1), lift: 0.05 * T * k };
      },
      who,
    );
    expect(names.filter((n) => n !== 'swing')).toEqual(['handsUp']);
  });

  test('pushing both arms forward gives one push', () => {
    const { names } = play(
      4,
      (t) => {
        const ready = smooth(0.3, 0.9, t) * (1 - smooth(3, 3.6, t));
        const out = pulse(t, 1.6, 2.4, 0.2);
        const move = (side: -1 | 1) => {
          const [a, b, c] = [ARMS.down(side), ARMS.chest(side), ARMS.forward(side)];
          const mix = (k: 'x' | 'y' | 'z') => (a[k] + (b[k] - a[k]) * ready) * (1 - out) + c[k] * out;
          return { x: mix('x'), y: mix('y'), z: mix('z') };
        };
        return { leftWrist: move(-1), rightWrist: move(1) };
      },
      who,
    );
    expect(names).toEqual(['push']);
  });

  test('a fast slash gives one swing with hand and direction', () => {
    const { events } = play(
      3,
      (t) => ({ rightWrist: { x: -0.9 + 1.8 * smooth(1, 1.22, t), y: 0, z: 0.45 } }),
      who,
    );
    const swings = events.filter((e) => e.type === 'swing');
    // The arm starts in a raised position, so only what happens after one second counts.
    expect(swings.filter((e) => e.t > 900)).toMatchObject([{ hand: 'right', direction: 'right' }]);
  });
});

test('standing still for a minute gives no events', () => {
  const { names } = play(60, (t) => ({ x: 0.02 * Math.sin(t), lean: 0.04 * Math.sin(t * 0.7) }), { noise: 0.004 });
  expect(names).toEqual([]);
});

test('a small jump of a 4-year-old is found', () => {
  const { names } = play(3, (t) => jumpAt(t, 1, 0.08), { height: 1.03, distance: 1.9 });
  expect(names).toEqual(['jump']);
});

test('standing on tiptoes is not a jump', () => {
  const { names } = play(4, (t) => ({ lift: 0.07 * pulse(t, 1, 3, 0.4) }));
  expect(names).toEqual([]);
});

test('several jumps in a row are all counted', () => {
  const { named } = play(6, (t) => {
    const n = Math.min(4, Math.max(0, Math.floor((t - 1) / 0.8)));
    return { lift: jumpLift(t, 1 + n * 0.8, 0.15) };
  });
  expect(named('jump')).toHaveLength(5);
  expect(named('duckStart')).toHaveLength(0);
});

describe('jumping out of a run', () => {
  /** Runs and jumps every two seconds, nine times. */
  const hops = (height: number, bounce: number, fps: number, shift = 0) => play(21, (at) => {
    const t = at + shift;
    const jump = Array.from({ length: 9 }, (_, i) => 3 + i * 2.03).find((a) => t > a - 0.05 && t < a + 2 * Math.sqrt((2 * height) / 9.81) + 0.05);
    return jump === undefined ? running(t, 3.2, bounce) : { lift: jumpLift(t, jump, height) };
  }, { fps });

  test('a small jump counts as it does when standing', () => {
    for (const shift of [0, 0.011, 0.023]) {
      const found = hops(0.1, 0.04, 30, shift).named('jump').length;
      expect(found).toBeGreaterThanOrEqual(8);
      expect(found).toBeLessThanOrEqual(9);
    }
  });
  test.each([30, 15, 10])('a bouncy runner is understood as well, at %i pictures per second', (fps) => {
    const found = hops(0.15, 0.08, fps).named('jump').length;
    expect(found).toBeGreaterThanOrEqual(8);
    expect(found).toBeLessThanOrEqual(9);
  });
  test('bouncy running alone is no row of jumps', () => {
    for (const fps of [30, 15, 10]) for (const steps of [2.4, 3.2, 4]) {
      expect(play(20, (t) => running(t, steps, 0.08), { fps }).named('jump').length).toBeLessThanOrEqual(1);
    }
  });
  test('somebody who runs like a kangaroo is not taken for jumping at every step', () => {
    for (const fps of [30, 15]) expect(play(20, (t) => running(t, 3.5, 0.12), { fps }).named('jump').length).toBeLessThanOrEqual(6);
  });
  test('getting up from a duck in the middle of a run is no jump', () => {
    const { named } = play(12, (t) => {
      const squat = 0.7 * (pulse(t, 3, 4, 0.2) + pulse(t, 6, 7, 0.2) + pulse(t, 9, 10, 0.2));
      return squat > 0.02 ? { squat } : running(t, 3.2, 0.06);
    });
    expect(named('duckStart')).toHaveLength(3);
    expect(named('jump')).toHaveLength(0);
  });
});

test('faster running gives a higher runIntensity', () => {
  const measure = (steps: number) => {
    let value = 0;
    play(5, (t) => running(t, steps, 0.05), { onState: (_t, tracker) => (value = tracker.state.runIntensity) });
    return value;
  };
  const [slow, fast] = [measure(1.8), measure(3.8)];
  expect(slow).toBeGreaterThan(0.1);
  expect(fast).toBeGreaterThan(slow + 0.3);
});

test('runIntensity fades within a second after stopping', () => {
  let value = 1;
  play(6, (t) => (t < 4 ? running(t, 3, 0.05) : {}), {
    onState: (t, tracker) => {
      if (t < 5) value = tracker.state.runIntensity;
    },
  });
  expect(value).toBeLessThan(0.1);
});

test('staying down for 20 seconds stays a duck', () => {
  let crouch = 0;
  const { names } = play(25, (t) => ({ squat: 0.8 * pulse(t, 1, 22, 0.4) }), {
    onState: (t, tracker) => {
      if (t < 21) crouch = tracker.state.crouch;
    },
  });
  expect(names).toEqual(['duckStart', 'duckEnd']);
  expect(crouch).toBeGreaterThan(0.6);
});

test('sinking down very slowly is not learned as the new standing height', () => {
  let crouch = 0;
  play(20, (t) => ({ squat: 0.9 * smooth(1, 16, t) }), {
    onState: (_t, tracker) => (crouch = tracker.state.crouch),
  });
  expect(crouch).toBeGreaterThan(0.4);
});

test('walking closer to the camera is neither a duck nor a jump, and the player can still duck there', () => {
  let crouch = 1;
  const { names } = play(14, (t) => ({ distance: 2.6 - 0.8 * smooth(1, 4, t), squat: 0.9 * pulse(t, 9, 11, 0.3) }), {
    distance: 2.6,
    onState: (t, tracker) => {
      if (t < 8.5) crouch = tracker.state.crouch;
    },
  });
  expect(crouch).toBeLessThan(0.1);
  expect(names).toEqual(['duckStart', 'duckEnd']);
});

test('the player who moves half a step aside becomes neutral again after a while', () => {
  let lane = 1;
  play(60, (t) => ({ x: 0.12 * smooth(1, 3, t) }), { onState: (_t, tracker) => (lane = tracker.state.laneX) });
  expect(Math.abs(lane)).toBeLessThan(0.12);
});

test('hand positions are relative to the body, with x to the right side of the screen and y up', () => {
  const { tracker } = play(2, () => ({ x: 0.3, rightWrist: ARMS.side(1), leftWrist: ARMS.up(-1) }));
  const { left, right } = tracker.state.hands;
  expect(right.x).toBeGreaterThan(1.1);
  expect(Math.abs(right.y)).toBeLessThan(0.2);
  expect(left.y).toBeGreaterThan(0.85);
  expect(left.x).toBeLessThan(-0.2);
});

describe('several people', () => {
  const sibling = (x: number, height: number, distance = 2.2) => bodyLandmarks({ ...standing(height, distance), x });

  test('a smaller sibling walking through in front does not take over', () => {
    let lane = 0;
    const { names } = play(8, () => ({}), {
      height: 1.4,
      extraPeople: (t) => [sibling(-1.4 + 0.4 * t, 1.0, 1.9)],
      hidePlayer: (t) => t > 3.4 && t < 3.6,
      onState: (_t, tracker) => (lane = Math.max(lane, Math.abs(tracker.state.laneX))),
    });
    expect(names).toEqual([]);
    expect(lane).toBeLessThan(0.3);
  });

  test('a parent in the background is ignored even when the player ducks', () => {
    const { names } = play(4, (t) => ({ squat: 0.9 * pulse(t, 1, 2.4, 0.3) }), {
      extraPeople: () => [sibling(0.5, 1.8, 3.4)],
    });
    expect(names).toEqual(['duckStart', 'duckEnd']);
  });

  test('leaving is reported, a sibling somewhere else is not accepted, and coming back is found', () => {
    const { events } = play(9, () => ({}), {
      extraPeople: () => [sibling(-1.1, 1.2)],
      hidePlayer: (t) => t > 2 && t < 6,
    });
    expect(events.map((e) => e.type)).toEqual(['playerLost', 'playerFound']);
    expect(events[0]!.t).toBeGreaterThan(2300);
    expect(events[0]!.t).toBeLessThan(3500);
    expect(events[1]!.t).toBeGreaterThan(6000);
    expect(events[1]!.t).toBeLessThan(7200);
  });

  test('a player who suddenly changes direction is not called lost', () => {
    // From far right to far left at once, faster than the tracker expects.
    const { names } = play(4, (t) => ({ x: 0.45 * pulse(t, 1, 1.9, 0.12) - 0.45 * pulse(t, 1.8, 3, 0.1) }));
    expect(names).not.toContain('playerLost');
  });

  test('when the camera delivers nothing at all, the player counts as lost and is found again later', () => {
    const { tracker, events } = play(2, (t) => ({ squat: 0.9 * smooth(1, 1.3, t) }));
    tracker.interrupt(4000);
    expect(events.map((e) => e.type)).toEqual(['duckStart', 'duckEnd', 'playerLost']);
    expect(tracker.state.tracked).toBe(false);
    const landmarks = bodyLandmarks(standing());
    for (let t = 5000; t < 6000; t += 33) tracker.process({ t, aspect: 16 / 9, poses: [landmarks] });
    expect(events.at(-1)!.type).toBe('playerFound');
  });

  test.each([[30, 0.9], [5, 1], [2, 1.8]])('at %i pictures per second, not being seen for %d seconds does not stop the game', (fps, gap) => {
    let on = false;
    const { names } = play(8, () => ({}), { fps, setup: () => (on = true), hidePlayer: (t) => on && t > 4 && t < 4 + gap });
    expect(names).toEqual([]);
  });

  test('a dropout of a quarter of a second goes unnoticed', () => {
    const { names, tracker } = play(4, () => ({}), { hidePlayer: (t) => t > 2 && t < 2.25 });
    expect(names).toEqual([]);
    expect(tracker.state.tracked).toBe(true);
  });
});
