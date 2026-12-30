import { ExtraFinder } from './extraFinder';
import { createHandDetector, createPoseDetector, type DetectorOptions, type PoseDetector } from './poseDetector';
import { Feed } from './feed';
import type { ExtraWishes, FrameExtras, RawLandmark, Strip } from './types';

export type WorkerRequest =
  | { type: 'init'; options: DetectorOptions }
  | { type: 'frame'; image: ImageBitmap | VideoFrame; t: number; everybody: boolean; wishes: ExtraWishes; focus: Strip | null };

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
const feed = new Feed();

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
    const { image } = message;
    const [width, height] = 'displayWidth' in image ? [image.displayWidth, image.displayHeight] : [image.width, image.height];
    const small = feed.prepare(image, width, height, message.focus);
    const poses = detector.detect(small, message.t, message.everybody);
    // With several people in the picture it is not known yet which one plays.
    const player = poses.length === 1 ? poses[0] : undefined;
    // Hands and swords are small, so they need all pixels. A light does not.
    const detailed = message.wishes.grips || message.wishes.blade;
    const extras = detailed
      ? finder?.find(image, width, height, player, message.wishes)
      : finder?.find(small, small.width, small.height, player, message.wishes);
    image.close();
    reply({ type: 'result', t: message.t, poses, extras, ms: performance.now() - start });
  } catch (error) {
    reply({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
};
