import { instantProfile, type BodyProfile } from '../tracking/calibration';
import { LM, type PoseFrame } from '../tracking/types';
import { drawInAir, type DrawnStroke } from './airShapes';
import { ARMS, bodyLandmarks, standing, torsoOf, WEBCAM, type BodyPose, type Vec3 } from './syntheticBody';

const HEIGHT = 1.25;
const T = torsoOf(HEIGHT);
const GRAVITY = 9.81;

const LIFT_S = 0.32;
/** Drawn by the keys 1 to 9 and 0. */
const SHAPES = ['circle', 'zigzag', 'triangle', 'spiral', 'vee', 'caret', 'snake', 'eight', 'square', 'heart'];

const CUTS: Record<'KeyX' | 'KeyV' | 'KeyB', [Vec3, Vec3]> = {
  KeyX: [{ x: -0.7, y: 0.25, z: 0.6 }, { x: 0.9, y: 0, z: 0.4 }],
  KeyV: [{ x: 0, y: 0.85, z: 0.3 }, { x: -0.1, y: -0.6, z: 0.5 }],
  KeyB: [{ x: 0, y: -0.75, z: 0.4 }, { x: -0.1, y: 0.8, z: 0.4 }],
};

/** Shown in the debug overlay. */
export const SIMULATED_KEYS: [string, string][] = [
  ['← →', 'step'],
  ['Q E', 'lean'],
  ['Space', 'jump'],
  ['↓', 'duck'],
  ['R', 'run (Shift: fast)'],
  ['U', 'hands up'],
  ['W', 'arms out like wings'],
  ['F', 'push'],
  ['X / C', 'swing with the right / left hand'],
  ['V / B', 'swing down / up'],
  ['Mouse', 'right hand, button: closed hand and light on'],
  ['1 to 0', 'draw a shape'],
  ['L', 'leave the picture'],
];

/** A body moved by keyboard and mouse. It produces landmarks like a camera would, so the real tracking code runs. */
export class SimulatedBody {
  private keys = new Set<string>();
  private pose: BodyPose = standing(HEIGHT);
  private liftSpeed = 0;
  private runPhase = 0;
  private pushTime = 0;
  private slash = { left: Infinity, right: Infinity };
  /** Where a swing of the right hand begins and ends. */
  private cut: [Vec3, Vec3] = CUTS.KeyX;
  private drawing: { stroke: DrawnStroke; t: number } | null = null;
  /** The hand is closed and the wand is lit. */
  private pen = false;
  private waiting: string[] = [];
  /** Where the mouse wants the right hand, in torso lengths from the middle of the shoulders. */
  private pointer: { x: number; y: number } | null = null;

  keyDown(code: string): void {
    if (this.keys.has(code)) return;
    this.keys.add(code);
    if (code === 'Space' && this.pose.lift === 0) this.liftSpeed = Math.sqrt(2 * GRAVITY * 0.5 * T);
    if (code === 'KeyX' || code === 'KeyV' || code === 'KeyB') {
      this.slash.right = 0;
      this.cut = CUTS[code];
    }
    if (code === 'KeyC') this.slash.left = 0;
    if (code === 'KeyF') this.pushTime = 0;
    const digit = /^Digit(\d)$/.exec(code)?.[1];
    if (digit) this.waiting.push(SHAPES[(Number(digit) + 9) % 10]!);
  }

  press(down: boolean): void {
    this.pen = down;
  }

  keyUp(code: string): void {
    this.keys.delete(code);
  }

  releaseAll(): void {
    this.keys.clear();
    this.pointer = null;
    this.pen = false;
  }

  point(target: { x: number; y: number } | null): void {
    this.pointer = target;
  }

  profile(): BodyProfile {
    return instantProfile({ t: 0, aspect: WEBCAM.aspect, poses: [bodyLandmarks(standing(HEIGHT))] });
  }

  /** Moves on by `dt` seconds and returns the picture at time `t` in ms. */
  frame(t: number, dt: number): PoseFrame {
    this.step(dt);
    if (this.keys.has('KeyL')) return { t, aspect: WEBCAM.aspect, poses: [] };
    const marks = bodyLandmarks(this.pose);
    const { stroke, t: at } = this.drawing ?? { stroke: null, t: 0 };
    const pen = this.pen || (stroke !== null && at > LIFT_S && at < LIFT_S + stroke.seconds);
    const { x, y } = marks[LM.rightIndex]!;
    return {
      t,
      aspect: WEBCAM.aspect,
      poses: [marks],
      extras: { grips: { left: 'open', right: pen ? 'closed' : 'open' }, ...(pen && this.lamp && { light: { side: 'right', at: { x, y }, colour: '#7fd4ff' } }) },
    };
  }

  /** `?lamp` in the address: the simulated player holds a light wand. */
  lamp = false;

  private step(dt: number): void {
    if (this.drawing) {
      this.drawing.t += dt;
      if (this.drawing.t > LIFT_S + this.drawing.stroke.seconds + 0.2) this.drawing = null;
    }
    const next = this.drawing ? undefined : this.waiting.shift();
    if (next) this.drawing = { stroke: drawInAir(next, Math.random, 0.7, 5, 0.42), t: 0 };
    const p = this.pose;
    const down = (code: string) => (this.keys.has(code) ? 1 : 0);
    const ease = (from: number, to: number, tau: number) => from + (to - from) * (1 - Math.exp(-dt / tau));

    p.x = ease(p.x, (down('ArrowRight') - down('ArrowLeft')) * 1.15 * T, 0.09);
    p.lean = ease(p.lean, (down('KeyE') - down('KeyQ')) * 0.55, 0.08);
    p.squat = ease(p.squat, down('ArrowDown') * 0.9, 0.09);

    if (this.liftSpeed !== 0 || p.lift > 0) {
      p.lift += this.liftSpeed * dt - (GRAVITY * dt * dt) / 2;
      this.liftSpeed -= GRAVITY * dt;
      if (p.lift <= 0) {
        p.lift = 0;
        this.liftSpeed = 0;
      }
    } else if (down('KeyR')) {
      const steps = down('ShiftLeft') || down('ShiftRight') ? 4 : 2.8;
      this.runPhase += dt * steps * Math.PI;
      const s = Math.sin(this.runPhase);
      p.leftKneeUp = Math.max(0, s) * 0.8;
      p.rightKneeUp = Math.max(0, -s) * 0.8;
    } else {
      p.leftKneeUp = ease(p.leftKneeUp, 0, 0.08);
      p.rightKneeUp = ease(p.rightKneeUp, 0, 0.08);
    }

    this.pushTime += dt;
    this.slash.left += dt;
    this.slash.right += dt;
    p.leftWrist = this.moveArm(p.leftWrist, -1, dt);
    p.rightWrist = this.moveArm(p.rightWrist, 1, dt);
  }

  private moveArm(from: Vec3, side: -1 | 1, dt: number): Vec3 {
    let target = ARMS.down(side);
    let tau = 0.09;
    const slash = side === 1 ? this.slash.right : this.slash.left;
    if (side === 1 && this.drawing) {
      const [x, y] = this.drawing.stroke.at(this.drawing.t - LIFT_S);
      target = { x: x * 0.42 - 0.12, y: y * 0.42 - 0.12, z: 0.55 };
      tau = this.drawing.t < LIFT_S ? 0.07 : 0.012;
    } else if (this.keys.has('KeyU')) {
      target = ARMS.up(side);
    } else if (this.keys.has('KeyW')) {
      target = ARMS.side(side);
    } else if (this.keys.has('KeyF')) {
      target = this.pushTime < 0.2 ? ARMS.chest(side) : ARMS.forward(side);
      tau = 0.06;
    } else if (slash < 0.5) {
      const [from, to] = side === 1 ? this.cut : CUTS.KeyX;
      const goal = slash < 0.22 ? from : to;
      target = { ...goal, x: goal.x * side };
      tau = 0.05;
    } else if (side === 1 && this.pointer) {
      target = { x: this.pointer.x - 0.36, y: this.pointer.y, z: 0.4 };
      tau = 0.03;
    } else if (this.keys.has('KeyR')) {
      const s = Math.sin(this.runPhase) * side;
      target = { x: side * 0.1, y: -0.5 + 0.2 * s, z: 0.35 + 0.25 * s };
    }
    const k = 1 - Math.exp(-dt / tau);
    return {
      x: from.x + (target.x - from.x) * k,
      y: from.y + (target.y - from.y) * k,
      z: from.z + (target.z - from.z) * k,
    };
  }
}
