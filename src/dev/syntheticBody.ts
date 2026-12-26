import { LANDMARK_COUNT, LM, type RawLandmark } from '../tracking/types';

/**
 * A simple human in front of a simple camera. It turns a described posture into the landmarks a pose detector would
 * deliver. Keyboard play and the unit tests use it, so both run through the real tracking pipeline.
 *
 * World axes in metres: x to the child's right (the right side of the mirrored screen), y up from the floor,
 * z from the camera to the child.
 */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface BodyPose {
  /** Standing height in metres. */
  height: number;
  x: number;
  distance: number;
  /** How far the whole body is off the floor, in metres. */
  lift: number;
  /** 0 = standing, 1 = deep squat. */
  squat: number;
  /** 0 = upright, 1 = bent forward by about 70 degrees. */
  bend: number;
  /** Sideways tilt of the upper body in radians, positive to the child's right. */
  lean: number;
  /** Raised height of each knee, 0..1. */
  leftKneeUp: number;
  rightKneeUp: number;
  /** Wrist position relative to its own shoulder, in torso lengths. x is to the child's right, z is towards the camera. */
  leftWrist: Vec3;
  rightWrist: Vec3;
}

export interface SyntheticCamera {
  aspect: number;
  /** Height above the floor in metres. */
  height: number;
  /** Focal length in image heights. 1.27 is a vertical field of view of 43 degrees. */
  focal: number;
}

export const WEBCAM: SyntheticCamera = { aspect: 16 / 9, height: 1.05, focal: 1.27 };

export const ARMS = {
  down: (side: -1 | 1): Vec3 => ({ x: side * 0.12, y: -1.05, z: 0.1 }),
  up: (side: -1 | 1): Vec3 => ({ x: side * 0.1, y: 1.05, z: 0.05 }),
  chest: (side: -1 | 1): Vec3 => ({ x: side * -0.05, y: -0.3, z: 0.35 }),
  forward: (side: -1 | 1): Vec3 => ({ x: side * -0.05, y: -0.08, z: 1.08 }),
  side: (side: -1 | 1): Vec3 => ({ x: side * 1.05, y: 0, z: 0.1 }),
};

export function standing(height = 1.2, distance = 2.2): BodyPose {
  return {
    height,
    distance,
    x: 0,
    lift: 0,
    squat: 0,
    bend: 0,
    lean: 0,
    leftKneeUp: 0,
    rightKneeUp: 0,
    leftWrist: ARMS.down(-1),
    rightWrist: ARMS.down(1),
  };
}

/** Torso length (shoulders to hips) in metres. */
export const torsoOf = (height: number) => 0.3 * height;

function elbowBetween(shoulder: Vec3, wrist: Vec3, upper: number, fore: number, side: number): Vec3 {
  const d = { x: wrist.x - shoulder.x, y: wrist.y - shoulder.y, z: wrist.z - shoulder.z };
  const length = Math.min(Math.hypot(d.x, d.y, d.z), (upper + fore) * 0.999) || 1e-6;
  const along = (upper * upper - fore * fore + length * length) / (2 * length);
  const out = Math.sqrt(Math.max(0, upper * upper - along * along));
  return {
    x: shoulder.x + (d.x / length) * along + side * out * 0.6,
    y: shoulder.y + (d.y / length) * along - out * 0.7,
    z: shoulder.z + (d.z / length) * along,
  };
}

/** The 33 landmarks of the posture, in raw (unmirrored) camera coordinates. */
export function bodyLandmarks(pose: BodyPose, camera: SyntheticCamera = WEBCAM): RawLandmark[] {
  const H = pose.height;
  const T = torsoOf(H);
  const hipY = 0.52 * H - pose.squat * 0.27 * H + pose.lift;
  const spine = pose.bend * 1.2;
  const up = Math.cos(spine) * Math.cos(pose.lean);
  const forward = Math.sin(spine);
  const sideways = Math.sin(pose.lean);
  const hip: Vec3 = { x: pose.x, y: hipY, z: pose.distance + pose.bend * 0.1 };

  /** A point given along the spine (in metres above the hips) and to the child's right. */
  const upper = (along: number, right: number): Vec3 => ({
    x: hip.x + sideways * along + right * Math.cos(pose.lean),
    y: hip.y + up * along - right * Math.sin(pose.lean),
    z: hip.z - forward * along,
  });

  const world: Vec3[] = Array.from({ length: LANDMARK_COUNT }, () => upper(1.35 * T, 0));
  world[LM.nose] = upper(1.36 * T, 0);
  world[LM.leftEar] = upper(1.42 * T, -0.055 * H);
  world[LM.rightEar] = upper(1.42 * T, 0.055 * H);

  const arm = (side: -1 | 1, offset: Vec3, ids: [number, number, number, number]) => {
    const shoulder = upper(T, side * 0.108 * H);
    const reach = Math.hypot(offset.x, offset.y, offset.z) * T;
    const limit = Math.min(1, (0.335 * H) / Math.max(reach, 1e-6));
    const wrist = {
      x: shoulder.x + offset.x * T * limit,
      y: shoulder.y + offset.y * T * limit,
      z: shoulder.z - offset.z * T * limit,
    };
    const elbow = elbowBetween(shoulder, wrist, 0.175 * H, 0.16 * H, side);
    world[ids[0]] = shoulder;
    world[ids[1]] = elbow;
    world[ids[2]] = wrist;
    world[ids[3]] = {
      x: wrist.x + (wrist.x - elbow.x) * 0.3,
      y: wrist.y + (wrist.y - elbow.y) * 0.3,
      z: wrist.z + (wrist.z - elbow.z) * 0.3,
    };
  };
  arm(-1, pose.leftWrist, [LM.leftShoulder, LM.leftElbow, LM.leftWrist, LM.leftIndex]);
  arm(1, pose.rightWrist, [LM.rightShoulder, LM.rightElbow, LM.rightWrist, LM.rightIndex]);

  const leg = (side: -1 | 1, kneeUp: number, ids: [number, number, number]) => {
    const x = hip.x + side * 0.05 * H;
    world[ids[0]] = { x, y: hip.y, z: hip.z };
    world[ids[1]] = {
      x: x + side * 0.02 * H,
      y: (0.28 - pose.squat * 0.06 + kneeUp * 0.17) * H + pose.lift,
      z: hip.z - (pose.squat * 0.2 + kneeUp * 0.2) * H,
    };
    world[ids[2]] = { x, y: (0.04 + kneeUp * 0.17) * H + pose.lift, z: hip.z };
  };
  leg(-1, pose.leftKneeUp, [LM.leftHip, LM.leftKnee, LM.leftAnkle]);
  leg(1, pose.rightKneeUp, [LM.rightHip, LM.rightKnee, LM.rightAnkle]);

  return world.map((p) => {
    const x = 0.5 - (camera.focal * p.x) / p.z / camera.aspect;
    const y = 0.5 + (camera.focal * (camera.height - p.y)) / p.z;
    const inside = x > 0 && x < 1 && y > 0 && y < 1;
    return { x, y, z: ((p.z - hip.z) * camera.focal) / p.z / camera.aspect, visibility: inside ? 0.98 : 0.05 };
  });
}
