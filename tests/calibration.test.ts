import { describe, expect, test } from 'vitest';
import { bodyLandmarks, standing, WEBCAM, type BodyPose } from '../src/dev/syntheticBody';
import { Calibrator, type CalibrationHint } from '../src/tracking/calibration';
import { assessLight, slowCamera } from '../src/tracking/light';
import { calibrate, makeFrame, random } from './helpers';

/** Shows the same picture for `seconds` and returns the last hint. */
function hintFor(pose: Partial<BodyPose> | null, seconds = 1): CalibrationHint {
  const calibrator = new Calibrator();
  let hint: CalibrationHint = 'ready';
  for (let t = 0; t < seconds * 1000; t += 33) {
    const poses = pose ? [bodyLandmarks({ ...standing(), ...pose })] : [];
    hint = calibrator.update({ t, aspect: WEBCAM.aspect, poses }).hint;
  }
  return hint;
}

describe('hints', () => {
  test('nobody there', () => expect(hintFor(null)).toBe('noPerson'));
  test('too far away', () => expect(hintFor({ distance: 6 })).toBe('closer'));
  test('too close', () => expect(hintFor({ height: 1.4, distance: 1.05 })).toBe('back'));
  test('standing on the right side of the screen means move left', () => expect(hintFor({ x: 0.9 })).toBe('left'));
  test('standing on the left side of the screen means move right', () => expect(hintFor({ x: -0.9 })).toBe('right'));
  test('standing in the outline', () => expect(hintFor({})).toBe('holdStill'));
});

describe('measuring', () => {
  test.each([1.03, 1.24, 1.4, 1.8])('a player of %s m is measured in the right proportion', (height) => {
    const distance = 1.7 * height;
    const profile = calibrate({ height, distance });
    const toMetres = distance / WEBCAM.focal;
    expect(profile.torso * toMetres).toBeCloseTo(0.3 * height, 1);
    expect(profile.shoulderWidth * toMetres).toBeCloseTo(0.216 * height, 1);
    expect((profile.height * toMetres) / height).toBeGreaterThan(0.85);
    expect((profile.height * toMetres) / height).toBeLessThan(1.15);
  });

  test('takes well under 15 seconds when standing right', () => {
    const calibrator = new Calibrator();
    const rand = random(3);
    let t = 0;
    while (!calibrator.update(makeFrame(standing(), t, {}, rand)).profile) t += 33;
    expect(t).toBeLessThan(4000);
  });

  test('a player who jumps around is not measured', () => {
    const calibrator = new Calibrator();
    for (let t = 0; t < 5000; t += 33) {
      const pose = { ...standing(), x: 0.25 * Math.sin(t / 200), lift: 0.1 * Math.abs(Math.sin(t / 150)) };
      const result = calibrator.update({ t, aspect: WEBCAM.aspect, poses: [bodyLandmarks(pose)] });
      expect(result.profile).toBeNull();
    }
  });

  test('picks the person in the outline, not the one at the edge', () => {
    const calibrator = new Calibrator();
    const parent = bodyLandmarks({ ...standing(1.8, 2.6), x: 1.2 });
    let profile = null;
    for (let t = 0; t < 6000 && !profile; t += 33) {
      const frame = { t, aspect: WEBCAM.aspect, poses: [parent, bodyLandmarks(standing())] };
      profile = calibrator.update(frame).profile;
    }
    expect((profile!.torso * 2.2) / WEBCAM.focal).toBeCloseTo(0.36, 1);
  });

  test('in a tiny room, hidden hips are accepted after a while', () => {
    const calibrator = new Calibrator();
    let profile = null;
    let t = 0;
    for (; t < 14_000 && !profile; t += 33) {
      const pose = bodyLandmarks(standing(1.3, 1.6));
      pose.forEach((p, i) => {
        if (i >= 23) p.visibility = 0.1;
      });
      profile = calibrator.update({ t, aspect: WEBCAM.aspect, poses: [pose] }).profile;
    }
    expect(profile).not.toBeNull();
    expect(t).toBeGreaterThan(5000);
  });
});

describe('light', () => {
  const image = (background: number, person: number) => {
    const pixels = new Uint8ClampedArray(32 * 18 * 4);
    for (let i = 0; i < 32 * 18; i++) {
      const x = i % 32;
      const value = x >= 12 && x < 20 ? person : background;
      pixels.set([value, value, value, 255], i * 4);
    }
    return pixels;
  };
  const box = { x0: 12 / 32, x1: 20 / 32, y0: 0, y1: 1 };
  test('a normal room is fine', () => expect(assessLight(image(110, 100), 32, 18, box)).toBe('ok'));
  test('a dark room', () => expect(assessLight(image(20, 25), 32, 18, box)).toBe('dark'));
  test('a window behind the player', () => expect(assessLight(image(235, 45), 32, 18, box)).toBe('backlight'));
  test('a camera that delivers half of what it promises needs more light', () => {
    expect(slowCamera(15, 30)).toBe(true);
    expect(slowCamera(28, 30)).toBe(false);
    expect(slowCamera(24, 60)).toBe(false);
  });
  test('a camera that never promised more, or has not been measured yet, is no reason to turn on a light', () => {
    expect(slowCamera(15, 15)).toBe(false);
    expect(slowCamera(0, 30)).toBe(false);
  });
  test('dark without a person is still dark', () => expect(assessLight(image(20, 25), 32, 18, null)).toBe('dark'));
});
