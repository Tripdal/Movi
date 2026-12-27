/** The clean API that games use. No pixels, no landmark numbers: every length is in torso lengths of the player. */

import type { DrawingInput } from './drawing/airDrawing';
import type { Point } from './drawing/recogniser';
import type { SwordInput } from './airSword';

export type Side = 'left' | 'right';
export type SwingDirection = 'left' | 'right' | 'up' | 'down';

/** x points to the right side of the screen (the player's right hand side), y points up, z points to the camera. */
export interface Joint {
  x: number;
  y: number;
  z: number;
  /** 0 = unknown, 1 = clearly visible. */
  confidence: number;
}

export type JointName =
  | 'head'
  | `${Side}${'Shoulder' | 'Elbow' | 'Wrist' | 'Hip' | 'Knee' | 'Ankle'}`;

export interface HandState {
  visible: boolean;
  /** Relative to the middle of the shoulders. */
  x: number;
  y: number;
  z: number;
  /** Torso lengths per second. */
  vx: number;
  vy: number;
  speed: number;
}

export interface PlayerState {
  /** False once the player has been out of the picture for a moment. */
  tracked: boolean;
  /** Side step: 0 is the calibrated spot, -1 and 1 are a clear step to the left and right. */
  laneX: number;
  /** Sideways tilt of the upper body, -1..1. */
  leanX: number;
  /** 0 = standing, 1 = deep down. */
  crouch: number;
  /** Height above standing, in torso lengths. */
  lift: number;
  runIntensity: number;
  /** Steps per second. */
  cadence: number;
  handsUp: boolean;
  hands: Record<Side, HandState>;
  /** Origin is the spot between the hips when standing in the neutral position. */
  joints: Record<JointName, Joint>;
}

interface EventBase {
  /** Capture time of the camera frame that caused the event, in ms. */
  t: number;
}

export type PlayerEvent = EventBase &
  (
    | {
        type:
          | 'jump'
          | 'duckStart'
          | 'duckEnd'
          | 'dodgeLeft'
          | 'dodgeRight'
          | 'handsUp'
          | 'push'
          | 'playerLost'
          | 'playerFound';
      }
    | { type: 'swing'; hand: Side; direction: SwingDirection; speed: number }
    /** A line in the air has ended. `shape` is null when it looked like none of the wanted shapes. */
    | { type: 'drawn'; hand: Side; shape: string | null; confidence: number; line: Point[] }
  );

export type PlayerEventType = PlayerEvent['type'];

export interface PlayerInput {
  readonly state: Readonly<PlayerState>;
  readonly drawing: DrawingInput;
  readonly sword: SwordInput;
  /** Listen to every event. Returns a function that stops listening. */
  onEvent(listener: (event: PlayerEvent) => void): () => void;
}

const joint = (x: number, y: number): Joint => ({ x, y, z: 0, confidence: 0 });
const hand = (x: number): HandState => ({ visible: false, x, y: -1, z: 0, vx: 0, vy: 0, speed: 0 });

export function neutralState(): PlayerState {
  return {
    tracked: false,
    laneX: 0,
    leanX: 0,
    crouch: 0,
    lift: 0,
    runIntensity: 0,
    cadence: 0,
    handsUp: false,
    hands: { left: hand(-0.45), right: hand(0.45) },
    joints: {
      head: joint(0, 1.36),
      leftShoulder: joint(-0.36, 1),
      rightShoulder: joint(0.36, 1),
      leftElbow: joint(-0.45, 0.45),
      rightElbow: joint(0.45, 0.45),
      leftWrist: joint(-0.47, -0.05),
      rightWrist: joint(0.47, -0.05),
      leftHip: joint(-0.17, 0),
      rightHip: joint(0.17, 0),
      leftKnee: joint(-0.2, -0.8),
      rightKnee: joint(0.2, -0.8),
      leftAnkle: joint(-0.2, -1.6),
      rightAnkle: joint(0.2, -1.6),
    },
  };
}
