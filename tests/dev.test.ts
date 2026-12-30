import { describe, expect, test } from 'vitest';
import { evaluate, type Report } from '../src/dev/evaluate';
import { parseRecording, Recorder, serialise } from '../src/dev/recording';
import { spread } from '../src/games/run-along/rules/run';
import { SimulatedBody } from '../src/dev/simulatedBody';
import { GUIDED_TEST, guidedLabels } from '../src/dev/guidedTest';
import { bodyLandmarks, standing, type BodyPose } from '../src/dev/syntheticBody';
import type { PlayerEvent } from '../src/tracking/playerInput';
import { PlayerTracker } from '../src/tracking/playerTracker';
import { FrameGate, ModelTuner, Pulse, Rolling, SearchPolicy, Workload } from '../src/tracking/timing';
import { calibrate, jumpLift, makeFrame, pulse, random } from './helpers';

function record(seconds: number, motion: (t: number) => Partial<BodyPose>, labels: [number, string, number?][]) {
  const recorder = new Recorder(calibrate(), 'test child');
  const rand = random(5);
  const start = 50_000;
  for (let t = 0; t < seconds * 1000; t += 1000 / 30) {
    recorder.frame(makeFrame({ ...standing(), ...motion(t / 1000) }, start + t, {}, rand));
  }
  for (const [t, gesture, until] of labels) {
    recorder.label(gesture, start + t * 1000, until === undefined ? undefined : start + until * 1000);
  }
  return recorder.finish();
}

const find = (report: Report, gesture: string) => report.gestures.find((g) => g.gesture === gesture)!;

describe('recording', () => {
  const recording = record(4, (t) => ({ lift: jumpLift(t, 2, 0.16) }), [[1.8, 'jump']]);

  test('time starts at zero and labels keep their place', () => {
    expect(recording.frames[0]!.t).toBe(0);
    expect(recording.labels).toEqual([{ gesture: 'jump', t: 1800 }]);
  });

  test('survives saving and loading, and gives the same events', () => {
    const loaded = parseRecording(serialise(recording));
    expect(loaded.frames).toHaveLength(recording.frames.length);
    expect(evaluate(loaded)).toEqual(evaluate(recording));
  });

  test('contains no image data, only numbers and labels', () => {
    expect(Object.keys(JSON.parse(serialise(recording))).sort()).toEqual(
      ['app', 'aspect', 'frames', 'labels', 'note', 'profile', 'speed', 'version'].sort(),
    );
  });

  test('keeps label times that were planned before the first frame arrived', () => {
    const recorder = new Recorder(recording.profile, '');
    recorder.label('still', 6500, 10_500);
    recorder.label('jump', 10_500);
    recorder.frame({ ...recording.frames[0]!, t: 5000 });
    expect(recorder.finish().labels).toEqual([
      { gesture: 'still', t: 1500, until: 5500 },
      { gesture: 'jump', t: 5500 },
    ]);
  });

  test('notes how fast everything was, so that a bad recording explains itself', () => {
    const recorder = new Recorder(recording.profile, '');
    recorder.frame({ ...recording.frames[0]!, t: 5000 });
    recorder.measure(6000, {
      camera: 15,
      tracking: 10.04,
      detection: 71.26,
      picture: 58,
      step: 2,
      everybody: false,
    });
    const saved = parseRecording(serialise(recorder.finish()));
    expect(saved.speed).toEqual([
      {
        t: 1000,
        camera: 15,
        tracking: 10,
        detection: 71.3,
        picture: 58,
        step: 2,
        everybody: false,
      },
    ]);
    expect(parseRecording(serialise(recording)).speed).toEqual([]);
  });

  test.each(['', '{}', '{"app":"movi","version":1}', '[1,2]'])(
    'refuses a file that is not a recording: %s',
    (text) => expect(() => parseRecording(text)).toThrow(),
  );
});

describe('evaluation', () => {
  test('counts found and missed gestures', () => {
    const jumps = record(9, (t) => ({ lift: jumpLift(t, 2, 0.16) + jumpLift(t, 5, 0.02) }), [
      [1.6, 'jump'],
      [4.6, 'jump'],
    ]);
    expect(find(evaluate(jumps), 'jump')).toMatchObject({ asked: 2, found: 1 });
  });

  test('an event without a label in quiet time is a false event', () => {
    const report = evaluate(record(10, (t) => ({ squat: 0.9 * pulse(t, 4, 6, 0.3) }), [[0, 'free', 10]]));
    expect(report.falseEvents).toBe(1);
    expect(report.falsePerMinute).toBeCloseTo(6, 0);
  });

  test('running is judged over the whole stretch', () => {
    const running = (t: number) => ({ lift: 0.05 * Math.abs(Math.sin(t * 3 * Math.PI)) });
    expect(find(evaluate(record(6, running, [[0, 'run', 6]])), 'run')).toMatchObject({ asked: 1, found: 1 });
    expect(find(evaluate(record(6, () => ({}), [[0, 'run', 6]])), 'run')).toMatchObject({ asked: 1, found: 0 });
  });
});

describe('guided test', () => {
  test('asks for at least five jumps and five ducks and stays under 90 seconds', () => {
    const labels = guidedLabels(0);
    expect(labels.filter((l) => l.gesture === 'jump').length).toBeGreaterThanOrEqual(5);
    expect(labels.filter((l) => l.gesture === 'duckStart').length).toBeGreaterThanOrEqual(5);
    expect(GUIDED_TEST.reduce((sum, step) => sum + step.seconds, 0)).toBeLessThanOrEqual(90);
  });
});

describe('simulated input', () => {
  /** Presses a key for a while and returns what the tracking system makes of it. */
  function press(key: string, holdSeconds: number): PlayerEvent[] {
    const body = new SimulatedBody();
    const tracker = new PlayerTracker();
    tracker.setProfile(body.profile());
    const events: PlayerEvent[] = [];
    tracker.onEvent((e) => events.push(e));
    for (let i = 0; i < 120; i++) {
      const t = i / 30;
      if (i === 30) body.keyDown(key);
      if (i === 30 + Math.ceil(holdSeconds * 30)) body.keyUp(key);
      tracker.process(body.frame(t * 1000, 1 / 30));
    }
    return events;
  }
  test.each([
    ['Space', 0.1, ['jump']],
    ['ArrowDown', 1, ['duckStart', 'duckEnd']],
    ['KeyU', 1, ['handsUp']],
    ['KeyF', 0.4, ['push']],
  ])('%s', (key, hold, expected) => {
    expect(
      press(key, hold)
        .map((e) => e.type)
        .filter((type) => type !== 'swing'),
    ).toEqual(expected);
  });
  test('arrow left steps to the left', () => expect(press('ArrowLeft', 2)[0]?.type).toBe('dodgeLeft'));
  test('arrow right steps to the right', () => expect(press('ArrowRight', 2)[0]?.type).toBe('dodgeRight'));
  test('Q and E lean', () => {
    expect(press('KeyQ', 1).map((e) => e.type)).toEqual(['dodgeLeft']);
    expect(press('KeyE', 1).map((e) => e.type)).toEqual(['dodgeRight']);
  });
  test('X swings the right hand', () => expect(press('KeyX', 0.1)[0]).toMatchObject({ type: 'swing', hand: 'right' }));
  test.each([['KeyV', 'down'], ['KeyB', 'up']])('%s swings %s', (key, direction) => {
    expect(press(key, 0.1)).toContainEqual(expect.objectContaining({ type: 'swing', hand: 'right', direction }));
  });
  test('R runs', () => {
    const body = new SimulatedBody();
    const tracker = new PlayerTracker();
    tracker.setProfile(body.profile());
    body.keyDown('KeyR');
    for (let i = 0; i < 90; i++) tracker.process(body.frame((i * 1000) / 30, 1 / 30));
    expect(tracker.state.runIntensity).toBeGreaterThan(0.4);
  });
  test.each([['KeyW', true], ['KeyR', false], ['KeyU', false], ['', false]])('wings with %s: %s', (key, wings) => {
    const body = new SimulatedBody();
    const tracker = new PlayerTracker();
    tracker.setProfile(body.profile());
    if (key) body.keyDown(key);
    let open = 0;
    for (let i = 0; i < 90; i++) {
      tracker.process(body.frame((i * 1000) / 30, 1 / 30));
      if (i >= 30 && spread({ hands: [tracker.state.hands.left, tracker.state.hands.right].filter((h) => h.visible) })) open++;
    }
    expect(open).toBe(wings ? 60 : 0);
  });
});

describe('looking for everybody or following one', () => {
  const run = (
    policy: SearchPolicy,
    frames: number,
    status: 'none' | 'tracked' | 'missing',
  ) => {
    let everybody = true;
    for (let i = 0; i < frames; i++) everybody = policy.next(status, 1 / 30);
    return everybody;
  };
  test('looks for everybody while nobody is calibrated', () => {
    expect(run(new SearchPolicy(), 200, 'none')).toBe(true);
  });
  test('follows one when the player has been alone for a while', () => {
    const policy = new SearchPolicy();
    expect(run(policy, 15, 'tracked')).toBe(true);
    expect(run(policy, 30, 'tracked')).toBe(false);
  });
  test('looks for everybody again in the very next frame when the player is missing', () => {
    const policy = new SearchPolicy();
    run(policy, 60, 'tracked');
    expect(run(policy, 1, 'missing')).toBe(true);
  });
  test('a sibling on the sofa does not make the tracking slow for the whole game', () => {
    expect(run(new SearchPolicy(), 60, 'tracked')).toBe(false);
  });
  test('when following one goes wrong at once, it waits longer before it tries again', () => {
    const policy = new SearchPolicy();
    run(policy, 60, 'tracked');
    run(policy, 5, 'missing');
    expect(run(policy, 45, 'tracked')).toBe(true);
    expect(run(policy, 45, 'tracked')).toBe(false);
    run(policy, 5, 'missing');
    expect(run(policy, 100, 'tracked')).toBe(true);
  });
  test('a player who jumps out of the picture after a good while is followed again soon', () => {
    const policy = new SearchPolicy();
    run(policy, 400, 'tracked');
    run(policy, 5, 'missing');
    expect(run(policy, 36, 'tracked')).toBe(false);
  });
});

describe('where the detector has to look', () => {
  test('the area holds the whole player with both arms, and not the sibling on the sofa', () => {
    const tracker = new PlayerTracker();
    const profile = calibrate();
    tracker.setProfile(profile);
    const rand = random(3);
    expect(tracker.focus).toBeNull();
    for (let t = 0; t < 1000; t += 33) {
      tracker.process(
        makeFrame(
          { ...standing(), rightWrist: { x: 1.0, y: 0.2, z: 0.1 } },
          t,
          {
            extraPeople: () => [
              bodyLandmarks({ ...standing(1.0, 3), x: -1.5 }),
            ],
          },
          rand,
        ),
      );
    }
    const { from, to } = tracker.focus!;
    const [me, sibling] = [
      bodyLandmarks({ ...standing(), rightWrist: { x: 1.0, y: 0.2, z: 0.1 } }),
      bodyLandmarks({ ...standing(1.0, 3), x: -1.5 }),
    ];
    expect(Math.min(...me.map((p) => p.x))).toBeGreaterThan(from);
    expect(Math.max(...me.map((p) => p.x))).toBeLessThan(to);
    expect(sibling.every((p) => p.x < from || p.x > to)).toBe(true);
  });
  test('phantoms in both lower corners, as large as the player, neither take over nor get into the area', () => {
    const tracker = new PlayerTracker();
    tracker.setProfile(calibrate());
    const rand = random(4);
    // Furniture is taken for bodies now and then.
    const phantom = (x: number) =>
      bodyLandmarks({ ...standing(), x, squat: 0.9 });
    const phantoms = [phantom(-1.45), phantom(1.45)];
    let far = 0;
    let lost = 0;
    for (let t = 0; t < 8000; t += 100) {
      const x = 0.15 * Math.sin(t / 700);
      const hidden = t > 4000 && t < 4400;
      const frame = makeFrame(
        { ...standing(), x },
        t,
        { extraPeople: () => phantoms },
        rand,
      );
      tracker.process(hidden ? { ...frame, poses: phantoms } : frame);
      if (!tracker.state.tracked) lost++;
      if (tracker.focus)
        far = Math.max(
          far,
          Math.abs((tracker.focus.from + tracker.focus.to) / 2 - 0.5),
        );
    }
    expect(far).toBeLessThan(0.12);
    expect(lost).toBeLessThan(5);
  });
  test('there is no area while the player is not seen', () => {
    const tracker = new PlayerTracker();
    tracker.setProfile(calibrate());
    for (let t = 0; t < 500; t += 33)
      tracker.process(makeFrame(standing(), t, {}, random(1)));
    expect(tracker.focus).not.toBeNull();
    tracker.process({ t: 600, aspect: 16 / 9, poses: [] });
    expect(tracker.focus).toBeNull();
  });
  test('a light is looked for now and then until there is one', () => {
    const tracker = new PlayerTracker();
    tracker.setProfile(calibrate());
    Object.assign(tracker.drawing, { enabled: true, shapes: ['circle'] });
    let looks = 0;
    for (let t = 0; t < 3000; t += 33) {
      tracker.process(makeFrame(standing(), t, {}, random(1)));
      if (tracker.wishes.light) looks++;
    }
    expect(looks).toBeGreaterThan(10);
    expect(looks).toBeLessThan(25);
  });
});

describe('timing', () => {
  test('frame gate: never two frames at once, and only the newest waits', () => {
    const gate = new FrameGate();
    expect(gate.offer()).toBe(true);
    expect(gate.offer()).toBe(false);
    expect(gate.offer()).toBe(false);
    expect(gate.done()).toBe(true);
    expect(gate.done()).toBe(false);
    expect(gate.dropped).toBe(1);
    expect(gate.offer()).toBe(true);
  });

  test('rolling statistics', () => {
    const r = new Rolling(5);
    [100, 1, 2, 3, 4, 5].forEach((x) => r.add(x));
    expect(r.percentile(50)).toBe(3);
    expect(r.percentile(95)).toBe(5);
  });

  test('model tuner asks for the light model only after steady slowness', () => {
    const slow = new ModelTuner();
    const results = Array.from({ length: 80 }, () => slow.add(45));
    expect(results.filter(Boolean)).toHaveLength(1);
    const fast = new ModelTuner();
    // The first frames are always slow, because shaders are compiled.
    expect(Array.from({ length: 80 }, (_, i) => fast.add(i < 8 ? 900 : 14)).some(Boolean)).toBe(false);
  });
  test('the lighter model does not wait for a fixed number of pictures, which would take half a minute on a slow device', () => {
    const slow = new ModelTuner();
    let n = 0;
    while (!slow.add(400) && n < 200) n++;
    expect((n * 400) / 1000).toBeLessThan(8);
  });

  test('pictures per second', () => {
    const pulse = new Pulse();
    expect(pulse.rate(0)).toBe(0);
    for (let t = 0; t <= 3000; t += 40) pulse.beat(t);
    expect(pulse.rate(3000)).toBeCloseTo(25, 0);
  });
  test('the speed is the speed of now, not the average of the last minute', () => {
    const pulse = new Pulse();
    let t = 0;
    for (; t < 20_000; t += 500) pulse.beat(t);
    for (const end = t + 1600; t < end; t += 33) pulse.beat(t);
    expect(pulse.rate(t)).toBeGreaterThan(26);
  });
  test('the speed falls when no more pictures come', () => {
    const pulse = new Pulse();
    for (let t = 0; t <= 3000; t += 33) pulse.beat(t);
    expect(pulse.rate(6000)).toBeLessThan(1);
  });

  test('knows which part of the time the detector is busy, also when it is stuck', () => {
    const load = new Workload();
    for (let t = 0; t < 3000; t += 100) {
      load.begin(t);
      load.end(t + 25);
    }
    expect(load.share(3000)).toBeCloseTo(0.25, 1);
    load.begin(3000);
    expect(load.share(6000)).toBeCloseTo(1, 1);
  });
});
