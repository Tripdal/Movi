import type { WorkerReply, WorkerRequest } from './pose.worker';
import { ExtraFinder } from './extraFinder';
import type { DetectorOptions, PoseDetector } from './poseDetector';
import type { ExtraWishes, FrameExtras, RawLandmark } from './types';

export interface DetectionResult {
  t: number;
  poses: RawLandmark[][];
  extras?: FrameExtras;
  /** Pure detection time. */
  ms: number;
}

/** Runs detection somewhere. The caller hands over one frame at a time and waits for the promise. */
export interface DetectorBackend {
  readonly place: 'worker' | 'main thread';
  readonly delegate: 'GPU' | 'CPU';
  detect(video: HTMLVideoElement, t: number, everybody: boolean, wishes: ExtraWishes): Promise<DetectionResult>;
  close(): void;
}

/** More pixels do not help: the detector scales the player to 256 pixels anyway. */
const FRAME_WIDTH = 640;
/** Hands and swords are small, so they need the details. A light does not: its cut-out is smaller than that anyway. */
const DETAILED_WIDTH = 1280;

async function workerBackend(options: DetectorOptions): Promise<DetectorBackend> {
  const worker = new Worker(new URL('./pose.worker.ts', import.meta.url), { type: 'module' });
  let settle: { resolve: (reply: WorkerReply) => void; reject: (error: Error) => void } | null = null;
  const ask = (request: WorkerRequest, transfer: Transferable[] = []) =>
    new Promise<WorkerReply>((resolve, reject) => {
      settle = { resolve, reject };
      worker.postMessage(request, transfer);
    });
  worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
    if (data.type === 'error') settle?.reject(new Error(data.message));
    else settle?.resolve(data);
  };
  worker.onerror = (event) => settle?.reject(new Error(event.message || 'The pose worker did not start'));

  try {
    const ready = await ask({ type: 'init', options });
    if (ready.type !== 'ready') throw new Error('Unexpected reply from the pose worker');
    return {
      place: 'worker',
      delegate: ready.delegate,
      async detect(video, t, everybody, wishes) {
        const resizeWidth = Math.min(wishes.grips || wishes.blade ? DETAILED_WIDTH : FRAME_WIDTH, video.videoWidth);
        const image = await createImageBitmap(video, { resizeWidth, resizeQuality: 'low' });
        const reply = await ask({ type: 'frame', image, t, everybody, wishes }, [image]);
        if (reply.type !== 'result') throw new Error('Unexpected reply from the pose worker');
        return reply;
      },
      close() {
        worker.terminate();
        // Whoever still waits for a frame must not wait forever.
        settle?.reject(new Error('The pose worker was closed'));
      },
    };
  } catch (error) {
    worker.terminate();
    throw error;
  }
}

async function mainThreadBackend(options: DetectorOptions): Promise<DetectorBackend> {
  const { createHandDetector, createPoseDetector } = await import('./poseDetector');
  const finder = typeof OffscreenCanvas === 'undefined' ? null : new ExtraFinder(() => createHandDetector(options, false));
  const detector: PoseDetector = await createPoseDetector(options, false);
  return {
    place: 'main thread',
    delegate: detector.delegate,
    detect(video, t, everybody, wishes) {
      const start = performance.now();
      const poses = detector.detect(video, t, everybody);
      const player = poses.length === 1 ? poses[0] : undefined;
      const extras = finder?.find(video, video.videoWidth, video.videoHeight, player, wishes);
      return Promise.resolve({ t, poses, extras, ms: performance.now() - start });
    },
    close() {
      detector.close();
      finder?.close();
    },
  };
}

/** Prefers the worker, so that drawing never waits. Falls back to the main thread where that is not possible. */
export async function createBackend(options: DetectorOptions): Promise<DetectorBackend> {
  if (typeof OffscreenCanvas !== 'undefined') {
    try {
      return await workerBackend(options);
    } catch (error) {
      console.warn('Pose detection cannot run in a worker here, using the main thread.', error);
    }
  }
  return mainThreadBackend(options);
}
