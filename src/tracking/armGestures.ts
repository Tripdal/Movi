import { SEEN, type BodyPoint } from './body';
import type { HandState, PlayerEvent, Side, SwingDirection } from './playerInput';
import { LM } from './types';

export const SWING = { speed: 4.5, rearm: 2.2, travel: 0.6, cooldown: 0.3, turnback: 0.12 };
export const PUSH = { reach: 0.78, from: 0.6, within: 0.5, cooldown: 0.6 };
export const HANDS_UP = { hold: 0.08 };

const IDS = {
  left: { shoulder: LM.leftShoulder, elbow: LM.leftElbow, wrist: LM.leftWrist },
  right: { shoulder: LM.rightShoulder, elbow: LM.rightElbow, wrist: LM.rightWrist },
};

const OPPOSITE: Record<SwingDirection, SwingDirection> = { left: 'right', right: 'left', up: 'down', down: 'up' };

interface Arm {
  seenFor: number;
  stroke: { x: number; y: number; peak: number; fired: boolean } | null;
  lastSwing: number;
  lastDirection: SwingDirection;
  /** When the hand was last close to the body. */
  closeT: number;
}

const newArm = (): Arm => ({ seenFor: 0, stroke: null, lastSwing: -Infinity, lastDirection: 'up', closeT: -Infinity });

/** Hand positions and the gestures made with the arms. Lengths in torso lengths, times in seconds. */
export class ArmGestures {
  private arms = { left: newArm(), right: newArm() };
  private upFor = 0;
  private up = false;
  private pushArmed = true;
  private lastPush = -Infinity;

  get handsUp(): boolean {
    return this.up;
  }

  update(
    points: BodyPoint[],
    middle: { x: number; y: number },
    unit: number,
    hands: Record<Side, HandState>,
    t: number,
    dt: number,
    emit: (event: PlayerEvent) => void,
  ): void {
    for (const side of ['left', 'right'] as const) {
      this.updateHand(points[IDS[side].wrist]!, middle, unit, hands[side], this.arms[side], dt);
      this.detectSwing(side, hands[side], t, emit);
    }
    this.detectHandsUp(points, unit, t, dt, emit);
    this.detectPush(points, unit, hands, t, emit);
  }

  private updateHand(
    wrist: BodyPoint,
    middle: { x: number; y: number },
    unit: number,
    hand: HandState,
    arm: Arm,
    dt: number,
  ): void {
    const visible = wrist.confidence > SEEN;
    if (!visible) {
      Object.assign(hand, { visible: false, vx: 0, vy: 0, speed: 0 });
      arm.seenFor = 0;
      return;
    }
    const x = (wrist.x - middle.x) / unit;
    const y = (middle.y - wrist.y) / unit;
    // The first frames after a dropout can jump, so they have no speed.
    const settled = arm.seenFor > 0.08 && dt > 0;
    hand.vx = settled ? (x - hand.x) / dt : 0;
    hand.vy = settled ? (y - hand.y) / dt : 0;
    hand.speed = Math.hypot(hand.vx, hand.vy);
    hand.x = x;
    hand.y = y;
    hand.z = -wrist.z / unit;
    hand.visible = true;
    arm.seenFor += dt;
  }

  private detectSwing(side: Side, hand: HandState, t: number, emit: (event: PlayerEvent) => void): void {
    const arm = this.arms[side];
    if (!hand.visible || hand.speed < SWING.rearm) {
      arm.stroke = null;
      return;
    }
    // Whoever lifts the arm quickly and chops at once makes two swings, even if the hand never stops in between.
    if (arm.stroke && (hand.x - arm.stroke.x) * hand.vx + (hand.y - arm.stroke.y) * hand.vy < 0) arm.stroke = null;
    arm.stroke ??= { x: hand.x, y: hand.y, peak: 0, fired: false };
    arm.stroke.peak = Math.max(arm.stroke.peak, hand.speed);
    const dx = hand.x - arm.stroke.x;
    const dy = hand.y - arm.stroke.y;
    const direction: SwingDirection =
      Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'up' : 'down';
    // The way back is never the same swing counted twice, so it needs hardly any pause.
    const pause = direction === OPPOSITE[arm.lastDirection] ? SWING.turnback : SWING.cooldown;
    const ready = !arm.stroke.fired && t - arm.lastSwing > pause;
    if (!ready || arm.stroke.peak < SWING.speed || Math.hypot(dx, dy) < SWING.travel) return;
    arm.stroke.fired = true;
    arm.lastSwing = t;
    arm.lastDirection = direction;
    emit({ type: 'swing', t: t * 1000, hand: side, direction, speed: arm.stroke.peak });
  }

  private detectHandsUp(
    points: BodyPoint[],
    unit: number,
    t: number,
    dt: number,
    emit: (event: PlayerEvent) => void,
  ): void {
    const nose = points[LM.nose]!;
    const isUp = (side: Side) => {
      const wrist = points[IDS[side].wrist]!;
      const elbow = points[IDS[side].elbow]!;
      // A hand above the edge of the picture is hidden, but then the elbow gives it away.
      if (wrist.confidence > SEEN) return wrist.y < nose.y - 0.05 * unit;
      return elbow.confidence > SEEN && elbow.y < nose.y + 0.1 * unit;
    };
    const both = isUp('left') && isUp('right');
    this.upFor = both ? this.upFor + dt : 0;
    if (!this.up && this.upFor >= HANDS_UP.hold) {
      this.up = true;
      emit({ type: 'handsUp', t: t * 1000 });
    } else if (this.up && !isUp('left') && !isUp('right')) {
      this.up = false;
    }
  }

  private detectPush(
    points: BodyPoint[],
    unit: number,
    hands: Record<Side, HandState>,
    t: number,
    emit: (event: PlayerEvent) => void,
  ): void {
    const reach = (side: Side) => (points[IDS[side].shoulder]!.z - points[IDS[side].wrist]!.z) / unit;
    const inFront = (hand: HandState) => hand.visible && Math.abs(hand.x) < 0.9 && hand.y > -0.65 && hand.y < 0.5;
    for (const side of ['left', 'right'] as const) {
      if (reach(side) < PUSH.from) this.arms[side].closeT = t;
    }
    const [left, right] = [reach('left'), reach('right')];
    if (left < PUSH.from && right < PUSH.from) this.pushArmed = true;
    if (!this.pushArmed || t - this.lastPush < PUSH.cooldown) return;
    if (left < PUSH.reach || right < PUSH.reach || !inFront(hands.left) || !inFront(hands.right)) return;
    const quick = t - this.arms.left.closeT < PUSH.within && t - this.arms.right.closeT < PUSH.within;
    if (!quick) return;
    this.pushArmed = false;
    this.lastPush = t;
    emit({ type: 'push', t: t * 1000 });
  }
}
