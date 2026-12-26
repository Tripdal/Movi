import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import type { ModelName, RawLandmark } from './types';

export interface DetectorOptions {
  /** Absolute URL of the folder that holds `wasm/` and `models/`. */
  assetBase: string;
  model: ModelName;
  maxPeople: number;
}

export interface PoseDetector {
  readonly delegate: 'GPU' | 'CPU';
  /** `everybody` searches the whole picture. Otherwise the person from the last frame is followed, which is much faster. */
  detect(image: ImageBitmap | HTMLVideoElement, t: number, everybody: boolean): RawLandmark[][];
  close(): void;
}

/** Wraps MediaPipe. This is the only file that imports it. Runs in the worker, or on the main thread as fallback. */
export async function createPoseDetector(options: DetectorOptions, inWorker: boolean): Promise<PoseDetector> {
  const fileset = await FilesetResolver.forVisionTasks(`${options.assetBase}wasm`, inWorker);
  const create = (delegate: 'GPU' | 'CPU', numPoses: number) =>
    PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: `${options.assetBase}models/pose_landmarker_${options.model}.task`, delegate },
      runningMode: 'VIDEO',
      numPoses,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });

  let delegate: 'GPU' | 'CPU' = 'GPU';
  let single: PoseLandmarker;
  try {
    single = await create('GPU', 1);
  } catch {
    delegate = 'CPU';
    single = await create('CPU', 1);
  }
  // Changing the number of people rebuilds MediaPipe's whole graph and stalls, so there is one instance for each job.
  const group = options.maxPeople > 1 ? await create(delegate, options.maxPeople) : single;
  let fresh = true;

  let lastT = 0;
  return {
    delegate,
    detect(image, t, everybody) {
      // MediaPipe rejects timestamps that do not increase.
      lastT = Math.max(lastT + 0.01, t);
      // The first frame of each instance is slow. Taking it now avoids a hiccup in the middle of a game.
      if (fresh && group !== single) (everybody ? single : group).detectForVideo(image, lastT).close();
      fresh = false;
      const result = (everybody ? group : single).detectForVideo(image, lastT);
      const poses = result.landmarks.map((pose) =>
        pose.map((p) => ({ x: p.x, y: p.y, z: p.z, visibility: p.visibility })),
      );
      result.close();
      return poses;
    },
    close() {
      single.close();
      if (group !== single) group.close();
    },
  };
}
