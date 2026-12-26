import { LM, type RawLandmark } from './types';

/**
 * A landmark in mirrored image space. The unit is the image height on both axes, so distances are not distorted.
 * x grows to the right side of the mirrored screen, y grows downwards, z grows away from the camera.
 */
export interface BodyPoint {
  x: number;
  y: number;
  z: number;
  confidence: number;
}

export const SEEN = 0.5;

/** Shoulder width to torso length is roughly constant in people, so either can stand in for the other. */
export const TORSO_PER_SHOULDER_WIDTH = 1.4;

export function toImageSpace(pose: RawLandmark[], aspect: number): BodyPoint[] {
  return pose.map((p) => ({ x: (1 - p.x) * aspect, y: p.y, z: p.z * aspect, confidence: p.visibility }));
}

export interface BodyMeasures {
  shoulder: { x: number; y: number };
  hip: { x: number; y: number };
  hipsSeen: boolean;
  shoulderWidth: number;
  /** Shoulders to hips, estimated from the shoulders when the hips are hidden. */
  torso: number;
}

export function measure(points: BodyPoint[]): BodyMeasures {
  const [ls, rs] = [points[LM.leftShoulder]!, points[LM.rightShoulder]!];
  const [lh, rh] = [points[LM.leftHip]!, points[LM.rightHip]!];
  const shoulder = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 };
  const shoulderWidth = Math.hypot(ls.x - rs.x, ls.y - rs.y);
  const hipsSeen = lh.confidence > SEEN && rh.confidence > SEEN;
  if (hipsSeen) {
    const hip = { x: (lh.x + rh.x) / 2, y: (lh.y + rh.y) / 2 };
    return { shoulder, hip, hipsSeen, shoulderWidth, torso: Math.hypot(shoulder.x - hip.x, shoulder.y - hip.y) };
  }
  // Without hips, the slope of the shoulder line tells how far the upper body is tilted.
  const torso = shoulderWidth * TORSO_PER_SHOULDER_WIDTH;
  const tilt = Math.atan2(rs.y - ls.y, Math.max(1e-6, rs.x - ls.x));
  const hip = { x: shoulder.x - Math.sin(tilt) * torso, y: shoulder.y + Math.cos(tilt) * torso };
  return { shoulder, hip, hipsSeen, shoulderWidth, torso };
}

/** One number for how big a person appears. Ducking and turning change it as little as possible. */
export const apparentSize = (m: BodyMeasures) => Math.max(m.torso, m.shoulderWidth * TORSO_PER_SHOULDER_WIDTH);

export const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x));

/** Share of the way to a target after `dt` seconds with time constant `tau`. The same at any frame rate. */
export const approach = (dt: number, tau: number) => 1 - Math.exp(-dt / tau);
