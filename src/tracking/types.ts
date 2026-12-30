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
  /** Found next to the hands of the player, only when a game asks for it. */
  extras?: FrameExtras;
}

export type Grip = 'open' | 'closed';

export interface ImagePoint {
  x: number;
  y: number;
}

/** Image coordinates like the landmarks. Left and right are the sides of the player. */
export interface FrameExtras {
  grips?: { left?: Grip; right?: Grip };
  /** A light wand that is switched on. */
  light?: { side: 'left' | 'right'; at: ImagePoint; colour: string };
  /** A bright toy sword. */
  blade?: { side: 'left' | 'right'; hilt: ImagePoint; tip: ImagePoint; hue: number; confidence: number };
}

/** What a game wants to have looked for besides the body. Each costs a little time per frame. */
export interface ExtraWishes {
  grips?: boolean;
  light?: boolean;
  /** Hue of the sword in degrees, or true to search for any glowing colour. */
  blade?: boolean | number;
}

/** The part of the picture between two places from left to right, 0..1 of the unmirrored image. */
export interface Strip {
  from: number;
  to: number;
}

export interface PoseSource {
  readonly kind: 'camera' | 'recording' | 'simulated';
  /** Called once per processed frame. */
  onFrame: ((frame: PoseFrame) => void) | null;
  /** Set by the session before each frame. */
  wishes?: ExtraWishes;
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
