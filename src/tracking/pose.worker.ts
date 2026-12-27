import { ExtraFinder } from './extraFinder';
import { createHandDetector, createPoseDetector, type DetectorOptions, type PoseDetector } from './poseDetector';
import type { ExtraWishes, FrameExtras, RawLandmark } from './types';

export type WorkerRequest =
  | { type: 'init'; options: DetectorOptions }
  | { type: 'frame'; image: ImageBitmap; t: number; everybody: boolean; wishes: ExtraWishes };

export type WorkerReply =
  | { type: 'ready'; delegate: 'GPU' | 'CPU' }
  | { type: 'result'; t: number; poses: RawLandmark[][]; extras?: FrameExtras; ms: number }
  | { type: 'error'; message: string };

// The page's security policy does not reach into workers, so the "nothing leaves our site" rule is repeated here.
const realFetch = self.fetch.bind(self);
self.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input), self.location.href);
  if (url.origin !== self.location.origin) return Promise.reject(new Error(`Blocked request to ${url.origin}`));
  return realFetch(input, init);
};

// MediaPipe's loader script leaves its factory here, uses it once and clears it. A worker runs that script only once, so
// without this a second detector could not start: neither the one for several people nor the CPU version after a GPU
// failure.
let factory: unknown;
Object.defineProperty(self, 'ModuleFactory', {
  get: () => factory,
  set: (value: unknown) => {
    factory = value ?? factory;
  },
});

const reply = (message: WorkerReply) => self.postMessage(message);
let detector: PoseDetector | null = null;
let finder: ExtraFinder | null = null;

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const message = event.data;
  try {
    if (message.type === 'init') {
      detector?.close();
      detector = null;
      detector = await createPoseDetector(message.options, true);
      finder = new ExtraFinder(() => createHandDetector(message.options, true));
      reply({ type: 'ready', delegate: detector.delegate });
      return;
    }
    if (!detector) {
      message.image.close();
      return;
    }
    const start = performance.now();
    const poses = detector.detect(message.image, message.t, message.everybody);
    // With several people in the picture it is not known yet which one plays.
    const player = poses.length === 1 ? poses[0] : undefined;
    const extras = finder?.find(message.image, message.image.width, message.image.height, player, message.wishes);
    message.image.close();
    reply({ type: 'result', t: message.t, poses, extras, ms: performance.now() - start });
  } catch (error) {
    reply({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
};
