/** Shared types of the tracking layer. */

/** One landmark as detected: x and y are 0..1 of the unmirrored camera image, y points down. */
export interface RawLandmark {
  x: number;
  y: number;
  z: number;
  visibility: number;
}

/** Everything a pose source delivers for one camera frame. */
export interface PoseFrame {
  /** Time the camera captured the frame, in ms on the `performance.now()` clock (or the recording's own clock). */
  t: number;
  /** Image width divided by height. */
  aspect: number;
  /** Up to a few people, 33 landmarks each. */
  poses: RawLandmark[][];
}

export interface PoseSource {
  readonly kind: 'camera' | 'recording' | 'simulated';
  /** Called once per processed frame. */
  onFrame: ((frame: PoseFrame) => void) | null;
  start(): Promise<void>;
  stop(): void;
}

export type ModelName = 'full' | 'lite';

/** Landmark indices of the MediaPipe pose model that we use. */
export const LM = {
  nose: 0,
  leftEar: 7,
  rightEar: 8,
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftIndex: 19,
  rightIndex: 20,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
} as const;

export const LANDMARK_COUNT = 33;
