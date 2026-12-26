import {
  BufferGeometry,
  CapsuleGeometry,
  CircleGeometry,
  Group,
  LatheGeometry,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
  type Material,
} from 'three';
import { damp } from '../../engine/stage';
import type { Joint, PlayerState, Side } from '../../tracking/api';

/** Lengths in torso lengths, the same unit as `PlayerInput`. Proportions are a bit more cartoon than real. */
const SIZE = {
  hip: 1.28,
  thigh: 0.62,
  shin: 0.62,
  upperArm: 0.5,
  foreArm: 0.46,
  shoulder: 0.42,
  hipHalf: 0.2,
  neck: 0.98,
};

const SKIN = new MeshStandardMaterial({ color: '#f0b184', roughness: 0.75 });
const SHIRT = new MeshStandardMaterial({ color: '#f4633f', roughness: 0.85 });
const TROUSERS = new MeshStandardMaterial({ color: '#235a7c', roughness: 0.9 });
const SHOES = new MeshStandardMaterial({ color: '#fff3d9', roughness: 0.6 });
const HAIR = new MeshStandardMaterial({ color: '#7a3d22', roughness: 0.8 });
const DARK = new MeshStandardMaterial({ color: '#1b2b38', roughness: 0.35 });
const BLUSH = new MeshStandardMaterial({ color: '#ee8d6d', roughness: 1 });

const UP = new Vector3(0, 1, 0);
const SIDES = ['left', 'right'] as const;
const sign = (side: Side) => (side === 'right' ? 1 : -1);

function mesh(geometry: BufferGeometry, material: Material, parent: Group): Mesh {
  const m = new Mesh(geometry, material);
  m.castShadow = true;
  parent.add(m);
  return m;
}

/** A limb segment that can be stretched between two points. */
class Bone {
  private readonly group = new Group();

  constructor(
    private readonly length: number,
    radius: number,
    material: Material,
    parent: Group,
  ) {
    mesh(new CapsuleGeometry(radius, length, 8, 18), material, this.group);
    parent.add(this.group);
  }

  place(from: Vector3, to: Vector3): void {
    this.group.position.addVectors(from, to).multiplyScalar(0.5);
    const direction = to.clone().sub(from);
    this.group.scale.set(1, Math.max(0.3, direction.length() / this.length), 1);
    this.group.quaternion.setFromUnitVectors(UP, direction.normalize());
  }
}

/** Places the middle joint of a two-part limb, bending towards `hint`. */
function bend(from: Vector3, to: Vector3, upper: number, lower: number, hint: Vector3): Vector3 {
  const line = to.clone().sub(from);
  const distance = MathUtils.clamp(line.length(), 0.05, (upper + lower) * 0.999);
  line.normalize();
  const along = (upper * upper - lower * lower + distance * distance) / (2 * distance);
  const out = Math.sqrt(Math.max(0, upper * upper - along * along));
  const side = hint.clone().addScaledVector(line, -hint.dot(line)).normalize();
  return from.clone().addScaledVector(line, along).addScaledVector(side, out);
}

/**
 * Placeholder hero for the playground. It faces the player like a mirror image: what moves on the child's right moves
 * on the right side of the screen.
 */
export class Character {
  readonly root = new Group();
  readonly hands: Record<Side, Vector3> = { left: new Vector3(), right: new Vector3() };
  /** Where the hero stands, in torso lengths from the middle. */
  x = 0;

  private readonly body = new Group();
  private readonly head = new Group();
  private readonly eyes: Mesh[] = [];
  private readonly mouth: Mesh;
  private readonly openMouth: Mesh;
  private readonly limbs: Record<Side, { arm: Bone; fore: Bone; hand: Mesh; thigh: Bone; shin: Bone; shoe: Mesh }>;
  private readonly armDirections: Record<Side, [Vector3, Vector3]> = {
    left: [new Vector3(-0.2, -1, 0), new Vector3(0, -1, 0.1)],
    right: [new Vector3(0.2, -1, 0), new Vector3(0, -1, 0.1)],
  };
  private readonly kneeUp: Record<Side, number> = { left: 0, right: 0 };
  private hipY = SIZE.hip;
  private lift = 0;
  private lean = 0;
  private pitch = 0;
  private stride = 0;
  private time = 0;
  private nextBlink = 2;
  /** 1 right after an event, then fades. Used for joy, squash and stretch. */
  private joy = 0;
  private squash = 0;

  constructor() {
    this.root.add(this.body);
    const profile = [
      [0, -0.12], [0.25, -0.1], [0.335, 0], [0.35, 0.16], [0.325, 0.4], [0.315, 0.62], [0.33, 0.82], [0.28, 0.98], [0.15, 1.06], [0, 1.08],
    ].map(([x, y]) => new Vector2(x, y));
    const shirt = mesh(new LatheGeometry(profile, 40), SHIRT, this.body);
    shirt.scale.z = 0.78;
    const belt = mesh(new SphereGeometry(0.345, 32, 20, 0, Math.PI * 2, Math.PI * 0.45), TROUSERS, this.body);
    belt.scale.set(1.02, 0.85, 0.82);
    belt.position.y = 0.05;

    this.head.position.y = SIZE.neck;
    this.body.add(this.head);
    mesh(new CapsuleGeometry(0.11, 0.12, 6, 16), SKIN, this.head).position.y = 0.06;
    const skull = mesh(new SphereGeometry(0.4, 40, 28), SKIN, this.head);
    skull.position.y = 0.46;
    skull.scale.set(1, 0.96, 0.94);
    const hair = mesh(new SphereGeometry(0.425, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.52), HAIR, this.head);
    hair.position.set(0, 0.49, -0.035);
    hair.rotation.x = -0.5;
    for (const [x, y, z, r] of [[0.1, 0.83, 0.2, 0.13], [-0.08, 0.85, 0.19, 0.14], [-0.25, 0.74, 0.17, 0.11], [0.26, 0.74, 0.17, 0.11], [0, 0.93, 0.02, 0.14]] as const) {
      const curl = mesh(new SphereGeometry(r, 18, 14), HAIR, this.head);
      curl.position.set(x, y, z);
      curl.scale.set(1.15, 0.9, 1.1);
    }
    for (const side of [-1, 1]) {
      const ear = mesh(new SphereGeometry(0.085, 18, 14), SKIN, this.head);
      ear.position.set(side * 0.395, 0.44, -0.02);
      const eye = mesh(new SphereGeometry(0.052, 18, 14), DARK, this.head);
      eye.position.set(side * 0.145, 0.47, 0.355);
      eye.scale.z = 0.5;
      this.eyes.push(eye);
      const cheek = mesh(new CircleGeometry(0.062, 20), BLUSH, this.head);
      cheek.position.set(side * 0.235, 0.355, 0.312);
      cheek.rotation.y = side * 0.62;
      cheek.castShadow = false;
    }
    mesh(new SphereGeometry(0.045, 16, 12), SKIN, this.head).position.set(0, 0.4, 0.385);
    this.mouth = mesh(new TorusGeometry(0.085, 0.017, 10, 24, Math.PI), DARK, this.head);
    this.mouth.position.set(0, 0.335, 0.352);
    this.mouth.rotation.z = Math.PI;
    this.openMouth = mesh(new SphereGeometry(0.075, 20, 14), DARK, this.head);
    this.openMouth.position.set(0, 0.305, 0.34);
    this.openMouth.scale.set(1, 0.9, 0.3);

    const limbsOf = () => ({
      arm: new Bone(SIZE.upperArm, 0.105, SHIRT, this.root),
      fore: new Bone(SIZE.foreArm, 0.082, SKIN, this.root),
      hand: mesh(new SphereGeometry(0.125, 22, 16), SKIN, this.root),
      thigh: new Bone(SIZE.thigh, 0.135, TROUSERS, this.root),
      shin: new Bone(SIZE.shin, 0.112, TROUSERS, this.root),
      shoe: mesh(new CapsuleGeometry(0.115, 0.17, 8, 18), SHOES, this.root),
    });
    this.limbs = { left: limbsOf(), right: limbsOf() };
  }

  cheer(): void {
    this.joy = 1;
  }

  /** Positive squeezes the hero flat for a moment, negative stretches. */
  bounce(amount: number): void {
    this.squash = amount;
  }

  /** `response` is how fast the hero follows, per second. High enough to feel direct, low enough to hide jitter. */
  update(dt: number, state: Readonly<PlayerState>, response = 26): void {
    this.time += dt;
    this.joy = Math.max(0, this.joy - dt * 1.1);
    this.squash = damp(this.squash, 0, 9, dt);
    const follow = (from: number, to: number) => damp(from, to, response, dt);
    const { joints } = state;
    const known = state.tracked;

    const middle = (a: Joint, b: Joint) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const shoulders = middle(joints.leftShoulder, joints.rightShoulder);
    const hips = middle(joints.leftHip, joints.rightHip);
    const hipsSeen = Math.min(joints.leftHip.confidence, joints.rightHip.confidence) > 0.5;
    const running = state.runIntensity;

    this.x = follow(this.x, known ? (hipsSeen ? hips.x : state.laneX) : 0);
    this.lift = follow(this.lift, state.lift);
    // Without visible hips a duck is shown as a squat. With hips we can tell a squat from a bow.
    const drop = !known ? 0 : hipsSeen ? MathUtils.clamp(-hips.y, 0, 0.85) : state.crouch * 0.75;
    const breathing = Math.sin(this.time * 2.2) * 0.012;
    this.hipY = follow(this.hipY, SIZE.hip - (drop < 0.06 ? 0 : drop) + breathing);
    const height = shoulders.y - hips.y;
    const bow = known && hipsSeen && height < 0.9 ? Math.acos(MathUtils.clamp(height / Math.cos(state.leanX * 0.45), 0.1, 1)) : 0;
    this.pitch = follow(this.pitch, bow + running * 0.12);
    this.lean = follow(this.lean, state.leanX * 0.46);

    const stretch = 1 - this.squash * 0.28;
    this.root.position.set(this.x, 0, 0);
    this.root.scale.set(1 + this.squash * 0.16, stretch, 1 + this.squash * 0.16);
    const hipPoint = new Vector3(0, this.hipY + this.lift, 0);
    this.body.position.copy(hipPoint);
    this.body.rotation.set(this.pitch, 0, -this.lean);
    this.body.updateMatrix();
    // The head looks up a little when bowing, so the face stays visible.
    this.head.rotation.set(-this.pitch * 0.75, Math.sin(this.time * 0.6) * 0.06, this.lean * 0.45);

    for (const side of SIDES) this.moveArm(side, joints, known, follow);
    this.moveLegs(dt, state, hipPoint, follow);
    this.animateFace(dt);
  }

  private moveArm(
    side: Side,
    joints: PlayerState['joints'],
    known: boolean,
    follow: (from: number, to: number) => number,
  ): void {
    const [shoulder, elbow, wrist] = [joints[`${side}Shoulder`], joints[`${side}Elbow`], joints[`${side}Wrist`]];
    const [upper, fore] = this.armDirections[side];
    const aim = (current: Vector3, a: Joint, b: Joint, fallback: Vector3) => {
      const seen = known && Math.min(a.confidence, b.confidence) > 0.4;
      // Depth from one camera is weak, so it only counts for a part.
      const target = seen ? new Vector3(b.x - a.x, b.y - a.y, (b.z - a.z) * 0.7).normalize() : fallback;
      current.set(follow(current.x, target.x), follow(current.y, target.y), follow(current.z, target.z));
    };
    aim(upper, shoulder, elbow, new Vector3(sign(side) * 0.25, -1, 0));
    aim(fore, elbow, wrist, new Vector3(sign(side) * 0.05, -1, 0.2));

    const from = new Vector3(sign(side) * SIZE.shoulder * 0.8, 0.86, 0).applyMatrix4(this.body.matrix);
    const middle = from.clone().addScaledVector(upper.clone().normalize(), SIZE.upperArm);
    const end = middle.clone().addScaledVector(fore.clone().normalize(), SIZE.foreArm);
    const limb = this.limbs[side];
    limb.arm.place(from, middle);
    limb.fore.place(middle, end);
    limb.hand.position.copy(end).addScaledVector(fore, 0.06);
    this.hands[side].copy(limb.hand.position).add(this.root.position);
  }

  private moveLegs(
    dt: number,
    state: Readonly<PlayerState>,
    hipPoint: Vector3,
    follow: (from: number, to: number) => number,
  ): void {
    const { leftKnee, rightKnee } = state.joints;
    const kneesSeen = Math.min(leftKnee.confidence, rightKnee.confidence) > 0.5;
    this.stride += dt * Math.PI * Math.max(state.cadence, state.runIntensity > 0 ? 2 : 0);
    for (const side of SIDES) {
      const s = sign(side);
      // Visible knees are copied. Hidden ones run along with the rhythm of the body.
      const difference = s * (rightKnee.y - leftKnee.y);
      const copied = kneesSeen ? MathUtils.clamp((difference - 0.08) * 1.7, 0, 1) : 0;
      const rhythm = kneesSeen ? 0 : Math.max(0, Math.sin(this.stride) * s) * Math.min(1, state.runIntensity * 1.6);
      this.kneeUp[side] = follow(this.kneeUp[side], Math.max(copied, rhythm));
      const up = this.kneeUp[side];

      const hip = new Vector3(s * SIZE.hipHalf, -0.05, 0).add(hipPoint);
      const foot = new Vector3(s * (SIZE.hipHalf + 0.05), 0.1 + this.lift * 1.05 + up * 0.52, up * -0.12);
      // In the air the legs tuck in a little.
      if (this.lift > 0.05) foot.y += Math.min(0.2, this.lift * 0.4);
      const reach = foot.clone().sub(hip);
      const longest = SIZE.thigh + SIZE.shin - 0.01;
      if (reach.length() > longest) foot.copy(hip).add(reach.setLength(longest));
      const knee = bend(hip, foot, SIZE.thigh, SIZE.shin, new Vector3(s * 0.12, 0.1, 1));
      const limb = this.limbs[side];
      limb.thigh.place(hip, knee);
      limb.shin.place(knee, foot);
      limb.shoe.position.copy(foot).add(new Vector3(0, 0.01, 0.07));
      limb.shoe.quaternion.setFromUnitVectors(UP, new Vector3(s * 0.18, -up * 0.6 - this.lift * 0.6, 1).normalize());
      limb.shoe.quaternion.normalize();
    }
  }

  private animateFace(dt: number): void {
    this.nextBlink -= dt;
    const closed = this.nextBlink < 0.12 && this.nextBlink > 0;
    if (this.nextBlink <= 0) this.nextBlink = 2 + Math.random() * 3;
    for (const eye of this.eyes) eye.scale.y = closed ? 0.12 : 1.15 + this.joy * 0.2;
    this.openMouth.visible = this.joy > 0.25;
    this.mouth.visible = !this.openMouth.visible;
  }

  /** Middle of the chest in scene coordinates, where bursts start. */
  get chest(): Vector3 {
    return new Vector3(this.x, this.hipY + this.lift + 0.6, 0.35);
  }

  /** For tests and tools: how the hero is standing right now. */
  get pose(): { x: number; hipY: number; lift: number } {
    return { x: this.x, hipY: this.hipY, lift: this.lift };
  }
}

