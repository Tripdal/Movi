import { createPoseDetector, type DetectorOptions, type PoseDetector } from './poseDetector';
import type { RawLandmark } from './types';

export type WorkerRequest =
  | { type: 'init'; options: DetectorOptions }
  | { type: 'frame'; image: ImageBitmap; t: number };

export type WorkerReply =
  | { type: 'ready'; delegate: 'GPU' | 'CPU' }
  | { type: 'result'; t: number; poses: RawLandmark[][]; ms: number }
  | { type: 'error'; message: string };

// The page's security policy does not reach into workers, so the "nothing leaves our site" rule is repeated here.
const realFetch = self.fetch.bind(self);
self.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input), self.location.href);
  if (url.origin !== self.location.origin) return Promise.reject(new Error(`Blocked request to ${url.origin}`));
  return realFetch(input, init);
};

const reply = (message: WorkerReply) => self.postMessage(message);
let detector: PoseDetector | null = null;

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const message = event.data;
  try {
    if (message.type === 'init') {
      detector?.close();
      detector = null;
      detector = await createPoseDetector(message.options, true);
      reply({ type: 'ready', delegate: detector.delegate });
      return;
    }
    if (!detector) {
      message.image.close();
      return;
    }
    const start = performance.now();
    const poses = detector.detect(message.image, message.t);
    message.image.close();
    reply({ type: 'result', t: message.t, poses, ms: performance.now() - start });
  } catch (error) {
    reply({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
};
