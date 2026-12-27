/** A story written from top to bottom. Every `yield` waits for the next frame and gives back the seconds that have passed. */
export type Script<T = void> = Generator<void, T, number>;

export function* wait(seconds: number): Script {
  for (let t = 0; t < seconds; ) t += yield;
}

/** Waits until something is true. Returns false when it took longer than `longest` seconds. */
export function* until(test: () => boolean, longest = Infinity): Script<boolean> {
  for (let t = 0; t < longest; ) {
    if (test()) return true;
    t += yield;
  }
  return false;
}
