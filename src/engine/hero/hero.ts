import { Euler, Group, MathUtils, Mesh, MeshStandardMaterial, Object3D, Quaternion, Vector3, type Material } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { Joint, PlayerState, Side } from '../../tracking/api';
import { damp } from '../stage';
import { bend, Rig, type Letter } from './rig';

export type Face = 'smile' | 'grin' | 'oh' | 'ouch' | 'flat' | 'joy' | 'focus' | 'smirk';
const FACES: Face[] = ['smile', 'grin', 'oh', 'ouch', 'flat', 'joy', 'focus', 'smirk'];
const EYES: Partial<Record<Face, { happy?: number; blink?: number; angry?: number; brow: number }>> = {
  smile: { brow: 0 },
  grin: { happy: 0.35, brow: 0.35 },
  joy: { happy: 1, brow: 0.7 },
  oh: { brow: 1 },
  ouch: { blink: 0.9, brow: -0.7 },
  focus: { angry: 0.8, brow: -0.6 },
  flat: { brow: 0 },
  smirk: { angry: 0.3, brow: 0.2 },
};

export interface HeroMotion {
  /** Authored running, 0 to 1. The child's own running is added on top. */
  run?: number;
  /** Extra height in metres, for authored jumps. */
  hop?: number;
  /** Authored ducking, 0 to 1. The deeper one of the child and this one is shown. */
  duck?: number;
  /** Follow speed per second. High enough to feel direct, low enough to hide jitter. */
  response?: number;
  /** How far a side step moves the hero, in metres per torso length. Null keeps the hero in place. */
  sideStep?: number | null;
}

const SIDES: Side[] = ['left', 'right'];
const DOWN = new Vector3(0, -1, 0);
const euler = new Euler();
const turnOf = (x: number, y: number, z: number, order: 'XYZ' | 'YXZ' | 'ZXY' = 'YXZ') => new Quaternion().setFromEuler(euler.set(x, y, z, order));

/** A swinging part: hair or cape. Follows its rest position like a soft spring. */
class Spring {
  value = 0;
  private speed = 0;
  constructor(
    private readonly stiffness: number,
    private readonly damping: number,
  ) {}
  update(target: number, dt: number): number {
    for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 120) {
      const step = Math.min(left, 1 / 120);
      this.speed += ((target - this.value) * this.stiffness - this.speed * this.damping) * step;
      this.value += this.speed * step;
    }
    return this.value;
  }
  kick(speed: number): void {
    this.speed += speed;
  }
}

/**
 * Pim. The child's live movement drives hips, spine, arms and crouching. Steps, hair, cape, blinking and faces are added.
 * When both want the same bone, the child wins.
 */
export class Hero {
  /** Move and turn this one. */
  readonly root = new Group();
  readonly hands: Record<Side, Vector3> = { left: new Vector3(), right: new Vector3() };
  readonly head = new Vector3();
  /** Metres per torso length of the child. */
  readonly unit: number;

  private readonly model: Object3D;
  private readonly rig: Rig;
  /** 1 when the hero faces the player like a mirror, -1 when we look at the hero's back. */
  private readonly facing: 1 | -1;
  private readonly restHip: number;
  private readonly arm: { upper: number; fore: number; rest: Record<Letter, Vector3> };
  private readonly leg: { thigh: number; shin: number; ankle: number };
  private readonly armNow: Record<Side, { upper: Vector3; fore: Vector3; hint: Vector3; grip: number }>;
  private mouth: MeshStandardMaterial | null = null;
  private readonly lids: Mesh[] = [];
  private readonly hair = new Spring(170, 9);
  private readonly hairSide = new Spring(170, 9);
  private readonly cape = [0, 1, 2].map((i) => ({ back: new Spring(60 - i * 14, 8 - i), side: new Spring(55 - i * 12, 7 - i) }));
  private readonly last = new Vector3();
  private time = 0;
  private hipY = 0;
  private sideX = 0;
  private lift = 0;
  private lean = 0;
  private pitch = 0;
  private stride = 0;
  private squash = 0;
  private blinkIn = 2;
  private face: Face = 'smile';
  private faceFor = 0;
  private restFace: Face = 'smile';
  private brow = 0;
  private shut = 0;
  private happy = 0;
  private angry = 0;
  private nod = 0;
  private kneeUp: Record<Side, number> = { left: 0, right: 0 };
  /** What the hero holds. Attached to the bone of that hand. */
  readonly grips: Record<Side, Group> = { left: new Group(), right: new Group() };

  constructor(source: GLTF, facing: 'player' | 'away') {
    this.facing = facing === 'player' ? 1 : -1;
    this.model = source.scene;
    this.root.add(this.model);
    this.root.rotation.y = facing === 'player' ? 0 : Math.PI;
    this.model.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // The skeleton moves far from the resting box, so the usual test for "outside of the picture" is wrong here.
      mesh.frustumCulled = false;
      const material = mesh.material as MeshStandardMaterial;
      if (material.name === 'mouth') {
        mesh.castShadow = false;
        material.transparent = true;
        material.depthWrite = false;
        material.polygonOffset = true;
        material.polygonOffsetFactor = -1;
        this.mouth = material;
      }
      if (mesh.morphTargetDictionary && 'blink' in mesh.morphTargetDictionary) this.lids.push(mesh);
    });
    this.rig = new Rig(this.model);
    this.rig.freeze();
    const at = (name: string) => this.rig.restPlace(name);
    this.restHip = at('hips').y;
    this.unit = at('upperArmR').y - at('thighR').y;
    this.arm = {
      upper: this.rig.length('upperArmR', 'foreArmR'),
      fore: this.rig.length('foreArmR', 'handR'),
      rest: {
        R: at('foreArmR').clone().sub(at('upperArmR')).normalize(),
        L: at('foreArmL').clone().sub(at('upperArmL')).normalize(),
      },
    };
    this.leg = { thigh: this.rig.length('thighR', 'shinR'), shin: this.rig.length('shinR', 'footR'), ankle: at('footR').y };
    this.hipY = this.restHip;
    const start = (s: number) => ({ upper: new Vector3(s * 0.25, -1, 0), fore: new Vector3(s * 0.05, -1, 0.2), hint: new Vector3(0, 0, 1), grip: 0.25 });
    this.armNow = { left: start(-this.facing), right: start(this.facing) };
    for (const side of SIDES) this.boneOf(`hand${this.letter(side)}`).add(this.grips[side]);
  }

  /** The bones of the child's right side are on the model's other side when we see its back. */
  letter(side: Side): Letter {
    return (side === 'right') === (this.facing === 1) ? 'R' : 'L';
  }

  private boneOf(name: string): Object3D {
    return this.model.getObjectByName(name)!;
  }

  get materials(): MeshStandardMaterial[] {
    const found = new Set<Material>();
    this.model.traverse((o) => {
      if ((o as Mesh).isMesh) found.add((o as Mesh).material as Material);
    });
    return [...found] as MeshStandardMaterial[];
  }

  /** Shows a face for a moment, then goes back to the usual one. */
  show(face: Face, seconds = 0.9): void {
    this.face = face;
    this.faceFor = seconds;
  }

  /** The face to return to. */
  mood(face: Face): void {
    this.restFace = face;
  }

  /** Positive squeezes the hero flat for a moment, negative stretches. */
  bounce(amount: number): void {
    this.squash = amount;
    this.hair.kick(-amount * 9);
    for (const part of this.cape) part.back.kick(Math.abs(amount) * 5);
  }

  /** The head is thrown back, as after bumping into something. */
  bonk(): void {
    this.nod = -1;
    this.show('ouch', 1.1);
    this.bounce(1);
  }

  update(dt: number, state: Readonly<PlayerState>, motion: HeroMotion = {}): void {
    const { run = 0, hop = 0, duck = 0, response = 26, sideStep = this.unit } = motion;
    this.time += dt;
    this.squash = damp(this.squash, 0, 9, dt);
    this.nod = damp(this.nod, 0, 4.5, dt);
    const follow = (from: number, to: number) => damp(from, to, response, dt);
    const { joints } = state;
    const known = state.tracked;
    const f = this.facing;
    const hipsSeen = Math.min(joints.leftHip.confidence, joints.rightHip.confidence) > 0.5;
    const hipsX = (joints.leftHip.x + joints.rightHip.x) / 2;
    const hipsY = (joints.leftHip.y + joints.rightHip.y) / 2;
    const shouldersY = (joints.leftShoulder.y + joints.rightShoulder.y) / 2;
    const running = Math.max(run, state.runIntensity);

    this.sideX = follow(this.sideX, !known || sideStep === null ? 0 : (hipsSeen ? hipsX : state.laneX) * sideStep);
    this.lift = follow(this.lift, state.lift * this.unit * 1.15);
    // Without visible hips a duck is shown as a squat. With hips we can tell a squat from a bow.
    const down = Math.max(duck * 0.72, !known ? 0 : hipsSeen ? MathUtils.clamp(-hipsY, 0, 0.8) : state.crouch * 0.72);
    const breathing = Math.sin(this.time * 2.2) * 0.0035;
    this.hipY = follow(this.hipY, this.restHip - (down < 0.06 ? 0 : Math.min(down * this.unit, this.restHip * 0.62)) + breathing);
    const height = shouldersY - hipsY;
    const bow = known && hipsSeen && height < 0.9 ? Math.acos(MathUtils.clamp(height / Math.cos(state.leanX * 0.45), 0.1, 1)) : 0;
    const crouched = MathUtils.clamp((this.restHip - this.hipY) / (this.restHip * 0.6), 0, 1);
    this.pitch = follow(this.pitch, bow + running * 0.16 + crouched * 0.32);
    this.lean = follow(this.lean, state.leanX * 0.5);

    this.stride += dt * Math.PI * Math.max(state.cadence, running > 0 ? 2.1 + run * 1.7 : 0);
    const swing = Math.sin(this.stride);
    const bob = run * Math.abs(Math.cos(this.stride)) * 0.035;
    const up = this.lift + hop;
    this.model.position.x = f * this.sideX;
    this.model.scale.set(1 + this.squash * 0.12, 1 - this.squash * 0.2, 1 + this.squash * 0.12);

    // --- trunk ---
    const lean = -f * this.lean;
    const twist = run * swing * 0.16 * f;
    this.rig.turn('root', new Quaternion());
    this.rig.move('hips', new Vector3(0, this.hipY + up + bob, -crouched * 0.05 - this.pitch * 0.03));
    this.rig.turn('hips', turnOf(this.pitch * 0.35, -twist, lean * 0.35));
    this.rig.turn('spine', turnOf(this.pitch * 0.7, 0, lean * 0.7));
    this.rig.turn('chest', turnOf(this.pitch, twist, lean));
    this.rig.turn('neck', turnOf(this.pitch * 0.7, twist * 0.4, lean * 0.8));
    const look = turnOf(this.pitch * 0.2 + this.nod * 0.55 + run * 0.04, Math.sin(this.time * 0.6) * 0.06 * (1 - run), lean * 0.45);
    this.rig.turn('head', look);

    for (const side of SIDES) this.moveArm(side, state, known, follow, run * swing, crouched);
    this.moveLegs(dt, state, follow, run, up, crouched);
    this.moveSoftParts(dt, running, crouched, up, look);
    this.animateFace(dt);
  }

  private moveArm(side: Side, state: Readonly<PlayerState>, known: boolean, follow: (a: number, b: number) => number, runSwing: number, crouched: number): void {
    const { joints } = state;
    const f = this.facing;
    const s = (side === 'right' ? 1 : -1) * f;
    const n = this.letter(side);
    const now = this.armNow[side];
    const [shoulder, elbow, wrist] = [joints[`${side}Shoulder`], joints[`${side}Elbow`], joints[`${side}Wrist`]];

    const wanted = (a: Joint, b: Joint, rest: Vector3) => {
      if (!known || Math.min(a.confidence, b.confidence) < 0.4) return rest;
      // Depth from one camera is weak, so it only counts for a part.
      return new Vector3((b.x - a.x) * f, b.y - a.y, Math.max((b.z - a.z) * 0.75, -0.25)).normalize();
    };
    const upper = wanted(shoulder, elbow, new Vector3(s * 0.28, -1, 0.02).normalize());
    const fore = wanted(elbow, wrist, new Vector3(s * 0.06, -1, 0.28).normalize());
    // Running arms belong to the hero until the child lifts a hand.
    const raised = known && wrist.confidence > 0.4 ? MathUtils.smoothstep(wrist.y - shoulder.y, -0.75, -0.35) : 0;
    const authored = Math.min(1, Math.abs(runSwing) > 0 ? 1 : 0) * (1 - raised) * (state.runIntensity > 0.2 && known ? 0.35 : 1);
    if (authored > 0) {
      const phase = runSwing * (side === 'right' ? 1 : -1);
      upper.lerp(new Vector3(s * 0.32, -1, phase * 0.75 - 0.1).normalize(), authored).normalize();
      fore.lerp(new Vector3(-s * 0.18, 0.12 + phase * 0.35, 0.95).normalize(), authored).normalize();
    }
    const ease = (current: Vector3, target: Vector3) =>
      current.set(follow(current.x, target.x), follow(current.y, target.y), follow(current.z, target.z));
    ease(now.upper, upper);
    ease(now.fore, fore);
    const u = now.upper.clone().normalize();
    const l = now.fore.clone().normalize();
    // Thick sleeves and a wide body: hanging arms keep a little distance.
    const out = u.x * s;
    if (out < 0.16 && u.y < -0.5) u.x += s * (0.16 - out);
    // Pim has a big head and short arms. Raised hands go out to the side and stretch, so they are never hidden behind the head.
    const high = MathUtils.smoothstep(Math.max(u.y, l.y), 0.15, 0.8);
    const spread = (v: Vector3, least: number) => {
      const missing = least * high - v.x * s;
      if (missing > 0) v.x += s * missing;
      v.normalize();
    };
    spread(u, 0.62);
    if (l.y > 0) spread(l, 0.3);
    u.normalize();
    const stretch = 1 + high * 0.3;

    // The shoulder follows the arm a little when it goes up. This is what makes raised arms look alive.
    const shrug = MathUtils.clamp((u.y + 0.1) * 0.55, -0.12, 0.5);
    this.rig.follow(`shoulder${n}`, turnOf(0, 0, s * shrug));
    // The elbow bends towards where the forearm goes. A straight arm keeps its last bend.
    const fold = l.clone().addScaledVector(u, -l.dot(u));
    const amount = MathUtils.clamp(fold.length() * 3, 0, 1);
    now.hint.lerp(fold.normalize(), 0.35 * amount).lerp(new Vector3(0, 0.05, 1), 0.02).normalize();
    this.rig.aim(`upperArm${n}`, u, now.hint, this.arm.rest[n]);
    this.rig.move(`foreArm${n}`, this.rig.place(`upperArm${n}`).clone().addScaledVector(u, this.arm.upper * stretch));
    this.rig.aim(`foreArm${n}`, l, now.hint, this.arm.rest[n]);
    this.rig.move(`hand${n}`, this.rig.place(`foreArm${n}`).clone().addScaledVector(l, this.arm.fore * stretch));
    this.rig.follow(`hand${n}`);
    const holding = this.grips[side].children.some((c) => c.visible);
    const open = known && state.hands[side].speed > 2.5 ? 0.05 : wrist.y > shoulder.y ? 0.1 : 0.32 + crouched * 0.2;
    now.grip = follow(now.grip, holding ? 1 : authored > 0.5 ? 0.85 : open);
    // Fingers curl around the axis across the palm.
    const curl = (angle: number) => new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -s * angle);
    this.rig.follow(`fingers${n}`, curl(now.grip * 1.35));
    this.rig.follow(`tips${n}`, curl(now.grip * 1.25));

    const hand = this.rig.place(`fingers${n}`);
    this.hands[side].copy(hand).applyMatrix4(this.model.matrix.compose(this.model.position, this.model.quaternion, this.model.scale));
    this.root.updateMatrix();
    this.hands[side].applyMatrix4(this.root.matrix);
  }

  private moveLegs(dt: number, state: Readonly<PlayerState>, follow: (a: number, b: number) => number, run: number, up: number, crouched: number): void {
    const { leftKnee, rightKnee } = state.joints;
    const f = this.facing;
    const kneesSeen = Math.min(leftKnee.confidence, rightKnee.confidence) > 0.5;
    for (const side of SIDES) {
      const c = side === 'right' ? 1 : -1;
      const s = c * f;
      const n = this.letter(side);
      // Visible knees are copied. Hidden ones run along with the rhythm of the body.
      const copied = kneesSeen ? MathUtils.clamp((c * (rightKnee.y - leftKnee.y) - 0.08) * 1.7, 0, 1) : 0;
      const rhythm = kneesSeen ? 0 : Math.max(0, Math.sin(this.stride) * c) * Math.min(1, state.runIntensity * 1.6);
      this.kneeUp[side] = follow(this.kneeUp[side], run > 0.05 ? 0 : Math.max(copied, rhythm));
      const knee = this.kneeUp[side];
      const hip = this.rig.place(`thigh${n}`);
      const foot = new Vector3(s * (0.082 + crouched * 0.05), this.leg.ankle + up * 1.02 + knee * 0.2, -0.012 + knee * 0.05 - crouched * 0.01);
      if (up > 0.02) foot.y += Math.min(0.07, up * 0.35);
      let pitch = knee * 0.5 + Math.min(0.5, up * 2.2);
      if (run > 0) {
        // One step of the running cycle: the foot travels back on the ground and forwards in the air.
        const phase = this.stride + (c > 0 ? 0 : Math.PI);
        const air = Math.max(0, Math.sin(phase));
        const stride = new Vector3(s * 0.052, this.leg.ankle + up + air * 0.165 + Math.max(0, -Math.cos(phase)) * 0.045, -Math.cos(phase) * 0.19);
        foot.lerp(stride, Math.min(1, run * 1.5));
        pitch = MathUtils.lerp(pitch, Math.max(0, Math.sin(phase + 0.9)) * 1.15 - (foot.z > 0.05 ? 0.35 : 0), run);
      }
      const longest = this.leg.thigh + this.leg.shin - 0.004;
      const reach = foot.clone().sub(hip);
      if (reach.length() > longest) foot.copy(hip).add(reach.setLength(longest));
      const hint = new Vector3(s * (0.1 + crouched * 0.5), 0.1, 1);
      const middle = bend(hip, foot, this.leg.thigh, this.leg.shin, hint);
      this.rig.aim(`thigh${n}`, middle.clone().sub(hip).normalize(), hint, DOWN);
      this.rig.aim(`shin${n}`, foot.clone().sub(middle).normalize(), hint, DOWN);
      this.rig.turn(`foot${n}`, turnOf(pitch, s * crouched * 0.3, 0));
    }
    void dt;
  }

  private moveSoftParts(dt: number, running: number, crouched: number, up: number, look: Quaternion): void {
    const at = new Vector3(this.model.position.x, this.hipY + up, 0);
    const speed = at.clone().sub(this.last).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 4);
    if (this.time < 0.1) speed.set(0, 0, 0);
    this.last.copy(at);
    const breeze = Math.sin(this.time * 1.7) * 0.05;
    const nodding = this.hair.update(speed.y * 0.35 - running * 0.3 + breeze, dt);
    const sway = this.hairSide.update(speed.x * 0.3 + Math.sin(this.time * 1.1) * 0.04, dt);
    this.rig.turn('hairTop', look.clone().multiply(turnOf(nodding, 0, sway)));
    for (const [n, s] of [['L', -1], ['R', 1]] as const) {
      this.rig.nudge(`brow${n}`, new Vector3(0, this.brow * 0.011, 0));
      this.rig.follow(`brow${n}`, turnOf(0, 0, s * (this.brow < 0 ? -this.brow * 0.38 : -this.brow * 0.12)));
    }
    if (!this.rig.has('cape00')) return;
    const chest = this.pitch;
    for (let j = 0; j < 3; j++) {
      // Wind of running lifts the cape, falling lifts it more, crouching spreads it on the ground.
      const flutter = Math.sin(this.time * (5 + running * 9) - j * 1.1) * (0.02 + running * 0.09);
      const back = this.cape[j]!.back.update(running * (0.32 + j * 0.22) + Math.max(0, -speed.y) * 0.4 - Math.max(0, speed.y) * 0.12 + crouched * (0.12 + j * 0.42) + flutter, dt);
      const side = this.cape[j]!.side.update(-speed.x * 0.28 * (j + 1) + breeze * 0.6, dt);
      for (let i = 0; i < 3; i++) {
        const spread = (i - 1) * (crouched * 0.22 * (j + 1) + Math.sin(this.time * 2.3 + i * 2 + j) * 0.02);
        this.rig.turn(`cape${i}${j}`, turnOf(chest * (j === 0 ? 0.55 : 0.1) + Math.max(-0.08, back), 0, side + spread, 'ZXY'));
      }
    }
  }

  private animateFace(dt: number): void {
    this.faceFor -= dt;
    const face = this.faceFor > 0 ? this.face : this.restFace;
    const eyes = EYES[face]!;
    this.blinkIn -= dt;
    if (this.blinkIn < -0.13) this.blinkIn = 1.8 + Math.random() * 3.2;
    const blinking = this.blinkIn < 0 ? 1 : 0;
    this.shut = damp(this.shut, Math.max(blinking, eyes.blink ?? 0), 38, dt);
    this.happy = damp(this.happy, eyes.happy ?? 0, 16, dt);
    this.angry = damp(this.angry, eyes.angry ?? 0, 16, dt);
    this.brow = damp(this.brow, eyes.brow, 14, dt);
    for (const lid of this.lids) {
      const { morphTargetDictionary: names, morphTargetInfluences: amount } = lid;
      amount![names!['blink']!] = this.shut;
      amount![names!['happy']!] = this.happy * (1 - this.shut);
      amount![names!['angry']!] = this.angry * (1 - this.shut);
    }
    if (this.mouth?.map) {
      const i = FACES.indexOf(face);
      this.mouth.map.offset.set((i % 4) * 0.25, Math.floor(i / 4) * 0.5);
    }
  }

  /** Middle of the chest in the scene. */
  get chest(): Vector3 {
    const at = this.rig.place('chest').clone();
    at.x += this.model.position.x;
    return at.applyMatrix4(this.root.matrixWorld);
  }

  /** For tests and tools: how the hero is standing right now, in metres. */
  get pose(): { x: number; hipY: number; lift: number } {
    return { x: this.sideX, hipY: this.hipY, lift: this.lift };
  }
}
