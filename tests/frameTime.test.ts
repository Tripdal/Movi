import { expect, test } from 'vitest';
import { frameTime } from '../src/engine/frameTime';

test('an ordinary picture takes as long as it takes', () => {
  expect(frameTime(1016, 1000)).toEqual({ ms: 16, step: 0.016, real: 0.016 });
});
test('a long pause becomes one short step', () => {
  expect(frameTime(9000, 1000)).toEqual({ ms: 8000, step: 0.1, real: 0.5 });
});
// After a long load the browser hands out the time at which the picture should have started, which can lie in the past.
test('time never runs backwards', () => {
  expect(frameTime(1000, 3457)).toEqual({ ms: 0, step: 0, real: 0 });
});
