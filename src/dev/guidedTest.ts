import type { Label } from './recording';

export interface GuidedStep {
  /** An event name, or `still`, `free` and `run`, which last for the whole step. */
  gesture: string;
  seconds: number;
}

const times = (count: number, step: GuidedStep) => Array.from({ length: count }, () => step);

/** A short game of "do what the picture shows". It labels the recording by itself. */
export const GUIDED_TEST: GuidedStep[] = [
  { gesture: 'still', seconds: 4 },
  ...times(5, { gesture: 'jump', seconds: 2.5 }),
  ...times(5, { gesture: 'duckStart', seconds: 2.8 }),
  { gesture: 'run', seconds: 7 },
  { gesture: 'dodgeRight', seconds: 2.8 },
  { gesture: 'dodgeLeft', seconds: 2.8 },
  { gesture: 'dodgeRight', seconds: 2.8 },
  { gesture: 'dodgeLeft', seconds: 2.8 },
  ...times(2, { gesture: 'handsUp', seconds: 2.8 }),
  ...times(3, { gesture: 'push', seconds: 2.5 }),
  ...times(3, { gesture: 'swing', seconds: 2.3 }),
  { gesture: 'free', seconds: 15 },
];

const LASTING = ['still', 'free', 'run'];

/** The labels of the whole test when it starts at `start` ms. */
export function guidedLabels(start: number): Label[] {
  let t = start;
  return GUIDED_TEST.map(({ gesture, seconds }) => {
    const label: Label = { gesture, t };
    t += seconds * 1000;
    if (LASTING.includes(gesture)) label.until = t;
    return label;
  });
}
