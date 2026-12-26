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
  detect(image: ImageBitmap | HTMLVideoElement, t: number): RawLandmark[][];
  close(): void;
}

/** Wraps MediaPipe. This is the only file that imports it. Runs in the worker, or on the main thread as fallback. */
export async function createPoseDetector(options: DetectorOptions, inWorker: boolean): Promise<PoseDetector> {
  const fileset = await FilesetResolver.forVisionTasks(`${options.assetBase}wasm`, inWorker);
  const create = (delegate: 'GPU' | 'CPU') =>
    PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: `${options.assetBase}models/pose_landmarker_${options.model}.task`, delegate },
      runningMode: 'VIDEO',
      numPoses: options.maxPeople,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });

  let delegate: 'GPU' | 'CPU' = 'GPU';
  let landmarker: PoseLandmarker;
  try {
    landmarker = await create('GPU');
  } catch {
    delegate = 'CPU';
    landmarker = await create('CPU');
  }

  let lastT = 0;
  return {
    delegate,
    detect(image, t) {
      // MediaPipe rejects timestamps that do not increase.
      lastT = Math.max(lastT + 0.01, t);
      const result = landmarker.detectForVideo(image, lastT);
      const poses = result.landmarks.map((pose) =>
        pose.map((p) => ({ x: p.x, y: p.y, z: p.z, visibility: p.visibility })),
      );
      result.close();
      return poses;
    },
    close: () => landmarker.close(),
  };
}
