import { type BufferAttribute, Euler, Group, MathUtils, type Mesh, type MeshStandardMaterial, Quaternion, type Ray, type SkinnedMesh, Vector3 } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { addRest, Fur } from '../../../engine/fur';
import { Rig } from '../../../engine/hero/rig';
import { characterLook } from '../../../engine/look';
import { Spring } from '../../../engine/spring';
import { damp } from '../../../engine/stage';
import { thinned } from '../../../engine/thin';
import { faceNow, type Face } from '../rules/face';
import type { PetKind } from '../rules/pets';

const MOUTHS: Face[] = ['smile', 'happy', 'oh', 'chew', 'lick', 'joy', 'sleep', 'smirk'];
const EYES: Record<Face, { blink: number; happy: number; angry: number }> = {
  smile: { blink: 0, happy: 0, angry: 0 }, happy: { blink: 0, happy: 0.25, angry: 0 }, oh: { blink: 0, happy: 0, angry: 0 }, chew: { blink: 0.05, happy: 0.35, angry: 0 },
  lick: { blink: 0, happy: 0.2, angry: 0 }, joy: { blink: 0, happy: 0.35, angry: 0 }, sleep: { blink: 1, happy: 0, angry: 0 }, smirk: { blink: 0, happy: 0.15, angry: 0.5 },
};

/** All angles in radians. `tilt` lifts the front, legs swing forwards, `head` nods down. */
interface Pose {
  tilt: number;
  /** Height of the hips as a share of standing. */
  hip: number;
  /** The front paws stay on the ground while the body tilts. */
  planted: number;
  front: number;
  back: number;
  head: number;
  tail: number;
  /** Wings of the owl and of the dragon. */
  wing: number;
}
export type PoseName = 'stand' | 'sit' | 'lie' | 'beg' | 'bow' | 'sleep' | 'curl';
const POSES: Record<PoseName, Pose> = {
  stand: { tilt: 0, hip: 1, planted: 1, front: 0, back: 0, head: 0, tail: 0.1, wing: 0.1 },
  sit: { tilt: 0.52, hip: 1, planted: 1, front: 0, back: 1.0, head: 0, tail: 0.55, wing: 0 },
  lie: { tilt: 0.05, hip: 0.56, planted: 0, front: 1.4, back: 1.35, head: 0, tail: 0.3, wing: 0 },
  beg: { tilt: 1.12, hip: 0.98, planted: 0, front: 1.25, back: 0.1, head: 0, tail: -0.5, wing: 0.9 },
  bow: { tilt: -0.40, hip: 1.02, planted: 0, front: 1.05, back: -0.08, head: -0.1, tail: 0.6, wing: 0.7 },
  sleep: { tilt: 0, hip: 0.5, planted: 0, front: 1.5, back: 1.45, head: 0.42, tail: 0, wing: 0 },
  curl: { tilt: -0.1, hip: 0.7, planted: 0, front: 1.2, back: 1.3, head: 1.0, tail: -0.6, wing: 0 },
};

interface Leap {
  t: number;
  seconds: number;
  height: number;
  axis: 'x' | 'y' | 'z';
  turns: number;
}

/** Where a hand touches the pet. */
export interface Touch {
  at: Vector3;
  normal: Vector3;
  zone: 'head' | 'back' | 'belly';
}

const euler = new Euler();
const turnOf = (x: number, y: number, z: number, order: 'XYZ' | 'YXZ' | 'ZXY' = 'YXZ') => new Quaternion().setFromEuler(euler.set(x, y, z, order));
const near = (from: number, to: number) => MathUtils.euclideanModulo(to - from + Math.PI, Math.PI * 2) - Math.PI;
const SIDES = [['L', -1], ['R', 1]] as const;

/** One pet: how it stands, moves, looks and feels. What it wants is decided elsewhere. */
export class Pet {
  /** Place on the ground and direction. */
  readonly root = new Group();
  readonly fur: Fur;
  readonly head = new Vector3();
  readonly mouth = new Vector3();
  /** Hats go here. Its origin is the top of the head. */
  readonly crown = new Group();
  /** Things that are carried with the teeth. */
  readonly teeth = new Group();
  /** Direction of the body, in radians. 0 looks at the camera. */
  heading = 0;
  /** What the pet looks at. Null looks straight ahead. */
  look: Vector3 | null = null;
  wag = 0.35;
  /** 0 to 1: how much it enjoys a hand right now. It leans into it. */
  bliss = 0;
  /** Rolls over on its back. */
  belly = false;
  /** Rolls along like a ball instead of running. */
  rolling = false;
  /** Flaps its wings, for the owl and the dragon. */
  flap = 0;
  /** Metres above the ground, for flying. */
  altitude = 0;
  shiver = 0;
  curious = 0;

  private readonly tumble = new Group();
  private readonly rig: Rig;
  private readonly pose: Pose = { ...POSES.sit };
  private goal: PoseName = 'sit';
  private readonly isOwl: boolean;
  private readonly rest;
  private readonly zones: { bone: 'head' | 'chest' | 'hips'; middle: Vector3; radius: number }[];
  private readonly lids: Mesh[] = [];
  private mouthMap: MeshStandardMaterial['map'] = null;
  private eyeMap: MeshStandardMaterial['map'] = null;
  private readonly muzzle = new Vector3();
  private readonly top = new Vector3();
  private readonly ears = { back: new Spring(150, 9), side: new Spring(130, 8) };
  private readonly tail = [0, 1, 2].map((i) => new Spring(110 - i * 22, 8 - i));
  private readonly lastHead = new Vector3();
  private leap: Leap | null = null;
  private squash = 0;
  private t = Math.random() * 10;
  private stride = 0;
  private speed = 0;
  private face: Face = 'smile';
  private faceFor = 0;
  private restFace: Face = 'smile';
  private readonly eyes = { blink: 0, happy: 0, angry: 0 };
  private blinkIn = 1 + Math.random() * 3;
  private yaw = 0;
  private nod = 0;
  private cock = 0;
  private lean = 0;
  private over = 0;
  private roll = 0;
  private wing = 0;

  private readonly body: SkinnedMesh;
  private readonly full: BufferAttribute;
  private thin: Promise<BufferAttribute> | null = null;
  private light = false;

  constructor(source: GLTF, readonly kind: PetKind, most: number) {
    const model = source.scene;
    this.isOwl = kind.id === 'owl';
    this.root.add(this.tumble);
    this.tumble.add(model);
    let body!: SkinnedMesh;
    const painted = new Set<MeshStandardMaterial>();
    model.traverse((o) => {
      const mesh = o as SkinnedMesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = mesh.receiveShadow = true;
      // Lid and eye are a hair's breadth apart. Shadows between them would only be steps of the shadow map.
      if (/^(lid|eye)/.test(mesh.name)) mesh.castShadow = mesh.receiveShadow = false;
      // The skeleton moves far from the resting box, so the usual test for "outside of the picture" is wrong here.
      mesh.frustumCulled = false;
      const material = mesh.material as MeshStandardMaterial;
      material.envMapIntensity = 1.1;
      if (mesh.name === 'body') body = mesh;
      if (material.name === 'mouth') {
        Object.assign(mesh, { castShadow: false });
        Object.assign(material, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
        this.mouthMap = material.map;
      }
      if (material.name === 'eye') this.eyeMap = material.map;
      if (mesh.morphTargetDictionary && 'blink' in mesh.morphTargetDictionary) this.lids.push(mesh);
      if (painted.has(material)) return;
      painted.add(material);
      if (!['mouth', 'eye'].includes(material.name)) characterLook(material, '#ffe0b0', kind.fur > 0 && mesh.name === 'body' ? 0.25 : 0.55);
    });
    this.rig = new Rig(model);
    this.rig.freeze();
    const at = (name: string) => this.rig.restPlace(name);
    this.rest = { hips: at('hips'), chest: at('chest'), head: at('head'), frontReach: at('frontR').z - at('hips').z, middle: (at('hips').y + at('chest').y) / 2 };
    this.body = body;
    this.full = body.geometry.index!;
    this.zones = this.measure(body);
    this.fur = new Fur(body, { length: kind.fur, most });
    this.root.add(this.crown, this.teeth);
    this.update(0);
  }

  /** For weak machines: fewer triangles and no shadow for each single spine. */
  async simple(on: boolean): Promise<void> {
    this.light = on;
    this.root.traverse((o) => o.name === 'spines' && (o.castShadow = !on));
    if (on) this.thin ??= thinned(this.body.geometry, 0.4);
    const index = on ? await this.thin! : this.full;
    if (this.light === on) this.body.geometry.setIndex(index);
  }

  /** Finds balls around head, chest and hips, the top of the head and the tip of the muzzle, from the model itself. */
  private measure(body: SkinnedMesh): Pet['zones'] {
    const rest = addRest(body);
    const { skinIndex, skinWeight } = body.geometry.attributes;
    const points: Record<string, Vector3[]> = { head: [], chest: [], hips: [] };
    for (let i = 0; i < rest.count; i++) {
      let [bone, most] = ['', 0];
      for (let k = 0; k < 4; k++) {
        if (skinWeight!.getComponent(i, k) <= most) continue;
        most = skinWeight!.getComponent(i, k);
        bone = body.skeleton.bones[skinIndex!.getComponent(i, k)]!.name;
      }
      points[bone]?.push(new Vector3().fromBufferAttribute(rest, i));
    }
    const head = points['head']!;
    this.muzzle.copy(head.reduce((a, b) => (b.z > a.z ? b : a))).add(new Vector3(0, -0.028, -0.004));
    this.top.copy(head.filter((p) => Math.abs(p.x) < 0.025).reduce((a, b) => (b.y > a.y ? b : a)));
    return (['head', 'chest', 'hips'] as const).map((bone) => {
      const list = points[bone]!;
      const middle = list.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(list.length);
      const far = list.map((p) => p.distanceTo(middle)).sort((a, b) => a - b);
      return { bone, middle, radius: far[Math.floor(far.length * 0.55)]! };
    });
  }

  take(pose: PoseName): void {
    this.goal = pose;
  }
  get posture(): PoseName {
    return this.goal;
  }

  show(face: Face, seconds = 1): void {
    this.face = face;
    this.faceFor = seconds;
  }
  mood(face: Face): void {
    this.restFace = face;
  }

  /** Positive squeezes the pet flat for a moment, negative stretches it. */
  bounce(amount: number): void {
    this.squash = amount;
    this.ears.back.kick(-amount * 7);
    for (const s of this.tail) s.kick(amount * 4);
  }

  /** A jump, with a somersault (x), a twirl (y) or a roll (z) if `turns` is not 0. */
  jump(height = 0.28, seconds = 0.62, axis: Leap['axis'] = 'x', turns = 0): void {
    this.leap = { t: 0, seconds, height, axis, turns };
    this.bounce(-0.8);
  }
  get jumping(): boolean {
    return this.leap !== null;
  }

  /** One step of the way to a place. Returns true when it has arrived. */
  walk(dt: number, to: { x: number; z: number }, speed = 1.5): boolean {
    const { position } = this.root;
    const [dx, dz] = [to.x - position.x, to.z - position.z];
    const far = Math.hypot(dx, dz);
    if (far < 0.04) {
      this.speed = 0;
      return true;
    }
    const wanted = Math.atan2(dx, dz);
    const off = near(this.heading, wanted);
    this.heading += off * (1 - Math.exp(-dt * 9));
    this.speed = damp(this.speed, Math.min(speed, far * 5) * Math.max(0.15, Math.cos(off)), 9, dt);
    const go = Math.min(far, this.speed * dt);
    position.x += (dx / far) * go;
    position.z += (dz / far) * go;
    return false;
  }
  stop(): void {
    this.speed = 0;
  }

  /** Moves its legs as if it ran this fast, when somebody else moves it. */
  fakeSpeed(speed: number): void {
    this.speed = speed;
  }

  /** Turns on the spot. Returns true when it is done. */
  turnTo(dt: number, heading = 0): boolean {
    const off = near(this.heading, heading);
    this.heading += off * (1 - Math.exp(-dt * 8));
    return Math.abs(off) < 0.06;
  }

  update(dt: number): void {
    this.t += dt;
    const { pose, isOwl, t } = this;
    const goal = POSES[this.goal];
    for (const key of Object.keys(pose) as (keyof Pose)[]) pose[key] = damp(pose[key], goal[key], 9, dt);
    this.squash = damp(this.squash, 0, 8, dt);
    this.over = damp(this.over, this.belly ? 1 : 0, 6, dt);
    this.wing = damp(this.wing, this.flap, 10, dt);

    // --- running -----------------------------------------------------------------------------------------------------
    const pace = Math.min(1, this.speed / 1.3);
    const hopper = this.kind.id === 'bunny';
    this.stride += dt * (hopper ? 8 : 10 + this.speed * 3.5) * (pace > 0.02 ? 1 : 0);
    const flying = this.altitude > 0.05 ? 1 : 0;
    const swing = (phase: number) => Math.sin(this.stride + phase) * pace * (1 - flying);
    const bob = Math.abs(Math.sin(this.stride)) * pace * (hopper ? 0.11 : 0.03) * (1 - flying);

    // --- jumps and rolling -------------------------------------------------------------------------------------------
    let [up, spinX, spinY, spinZ] = [0, 0, 0, 0];
    if (this.leap) {
      const leap = this.leap;
      leap.t += dt;
      const k = Math.min(1, leap.t / leap.seconds);
      up = 4 * k * (1 - k) * leap.height;
      const turn = leap.turns * Math.PI * 2 * MathUtils.smootherstep(k, 0.05, 0.95);
      if (leap.axis === 'x') spinX = -turn;
      else if (leap.axis === 'y') spinY = turn;
      else spinZ = turn;
      if (k >= 1) {
        this.leap = null;
        this.bounce(0.9);
      }
    }
    if (this.rolling) this.roll += dt * Math.max(this.speed, 0.01) * 6.2;
    else this.roll = damp(this.roll, Math.round(this.roll / (Math.PI * 2)) * Math.PI * 2, 9, dt);
    const middle = this.rest.middle;
    const quake = this.shiver * Math.sin(t * 46) * 0.13;
    this.root.position.y = 0;
    this.root.rotation.y = this.heading;
    // Falls backwards and lies on its back: paws in the air, and the face still looks at the child.
    const back = MathUtils.smootherstep(this.over, 0, 1);
    this.tumble.position.set(0, middle * (1 - 0.26 * back) + up + bob + this.altitude + Math.sin(back * Math.PI) * 0.1, back * 0.1);
    this.tumble.rotation.set(spinX + this.roll - back * 1.95, spinY, spinZ + back * Math.sin(t * 3.2) * (0.05 + this.bliss * 0.13) + quake + (isOwl ? Math.sin(this.stride) * 0.16 * pace * (1 - flying) : 0), 'YXZ');
    const k = this.squash;
    this.tumble.scale.set(1 + k * 0.13, 1 - k * 0.2, 1 + k * 0.13);

    // --- trunk -------------------------------------------------------------------------------------------------------
    const { rig, rest } = this;
    const breath = Math.sin(t * (this.goal === 'sleep' ? 1.3 : 2.6)) * (this.goal === 'sleep' ? 0.005 : 0.0028);
    const tilt = isOwl ? pose.tilt * (pose.tilt > 0 ? 0.12 : 0.7) : pose.tilt + Math.sin(this.stride * (hopper ? 1 : 2)) * pace * (hopper ? 0.22 : 0.05);
    const hip = isOwl ? rest.hips.y * (1 - (1 - pose.hip) * 0.72 - pose.planted * pose.tilt * 0.12) : rest.hips.y * pose.hip - rest.frontReach * Math.sin(tilt) * pose.planted;
    this.lean = damp(this.lean, this.bliss * MathUtils.clamp(this.yaw * 1.4, -1, 1) * 0.16, 7, dt);
    rig.turn('root', new Quaternion());
    rig.move('root', new Vector3(0, -middle, 0));
    rig.move('hips', new Vector3(rest.hips.x, hip + breath - middle, rest.hips.z - (isOwl ? 0 : Math.max(0, pose.tilt) * 0.045)));
    const wiggle = this.wag > 0.8 ? Math.sin(t * 16) * 0.07 * this.wag : 0;
    rig.turn('hips', turnOf(-tilt, wiggle, -this.lean * 0.5));
    rig.turn('chest', turnOf(-tilt * 1.06 + breath * 5, -wiggle * 0.5, -this.lean));

    // --- head: looks at things, nods, tilts, and presses against the hand ---------------------------------------------
    let [yaw, nod] = [0, 0];
    if (this.look && this.over < 0.5) {
      const to = this.look.clone().sub(this.head);
      yaw = MathUtils.clamp(near(this.heading, Math.atan2(to.x, to.z)), -1.05, 1.05);
      nod = MathUtils.clamp(-Math.atan2(to.y, Math.hypot(to.x, to.z)), -0.6, 0.55);
    }
    const idle = this.speed < 0.1 && this.goal !== 'sleep' ? 1 : 0;
    this.yaw = damp(this.yaw, yaw + idle * Math.sin(t * 0.7) * 0.07, 8, dt);
    this.nod = damp(this.nod, nod + pose.head - this.bliss * 0.22 + Math.sin(this.stride * 2) * pace * 0.06, 9, dt);
    this.cock = damp(this.cock, this.curious * 0.36 + this.lean * 1.5 + idle * Math.sin(t * 0.43) * 0.05, 6, dt);
    rig.turn('head', turnOf(this.nod + back * 1.3, this.yaw, -this.cock + quake * 1.6));

    // --- legs --------------------------------------------------------------------------------------------------------
    const air = (this.leap && !this.leap.turns ? up / this.leap.height : 0) + flying * 0.6;
    const kick = this.over * Math.sin(t * 9) * 0.3 * (0.4 + this.bliss);
    for (const [n, s] of SIDES) {
      const odd = s > 0 ? Math.PI : 0;
      const flapping = this.wing * Math.sin(t * 17) * 0.75;
      if (isOwl) {
        // The front legs of an owl are its wings.
        const spread = pose.wing * 1.5 + this.wing * 1.15 + flapping + air * 0.5 + Math.abs(swing(0)) * 0.35 + this.over * 0.9 + this.shiver * Math.sin(t * 40 + s) * 0.3;
        rig.turn(`front${n}`, turnOf(-tilt * 0.4, 0, s * (0.05 + spread)));
        rig.follow(`back${n}`, turnOf(-0.9 * flying - this.over * 0.4 - (1 - Math.min(1, pose.hip)) * 2.6 + swing(odd) * 0.7 + kick * s, 0, 0));
        continue;
      }
      const paw = Math.max(0, pose.front - 1) * Math.sin(t * 8 + s) * 0.12 * (this.goal === 'beg' ? 1 : 0);
      const front = pose.front + swing(hopper ? 0 : odd) * 0.85 + air * 0.9 + this.over * 1.0 + kick * s + paw;
      const back = pose.back + swing(hopper ? 1.9 : odd + Math.PI) * 0.8 - air * 0.8 + this.over * 0.7 - kick * s;
      const splay = this.over * 0.35 + (this.goal === 'sit' ? 0.13 : 0);
      rig.turn(`front${n}`, turnOf(-front, 0, s * (this.over * 0.4 - this.lean * s * 0.6)));
      rig.turn(`back${n}`, turnOf(-back, s * splay * 1.4, s * splay * 0.5));
      if (rig.has(`wing${n}`)) {
        const open = pose.wing * 0.45 + air * 0.4 + this.wing * 0.4 + this.wing * Math.sin(t * 15) * 0.8 + Math.sin(t * 1.9) * 0.05 - 0.15;
        rig.follow(`wing${n}`, turnOf(0, -s * (0.45 - open * 0.45), s * open));
      }
    }
    this.moveSoftParts(dt, pace);
    this.animateFace(dt);
    this.findPlaces();
  }

  private moveSoftParts(dt: number, pace: number): void {
    const { rig, t } = this;
    const moved = this.head.clone().sub(this.lastHead).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 3);
    this.lastHead.copy(this.head);
    // Ears lie back while a hand strokes them and stand up when something is interesting.
    const back = this.ears.back.update(this.bliss * 0.65 - this.curious * 0.15 + pace * 0.45 + moved.y * 0.22 + (this.goal === 'sleep' ? 0.5 : 0) + Math.sin(t * 1.3) * 0.03, dt);
    const side = this.ears.side.update(moved.x * 0.22 + this.shiver * Math.sin(t * 40) * 1.2, dt);
    const floppy = this.kind.id === 'puppy';
    const twitch = Math.sin(t * 0.9) > 0.985 ? Math.sin(t * 34) * 0.14 : 0;
    for (const [n, s] of SIDES) {
      const b = MathUtils.clamp(back, -0.9, 1.1) + (n === 'L' ? twitch : 0);
      rig.follow(`ear${n}`, floppy ? turnOf(-b * 0.35, 0, side * 0.7 + s * (Math.max(0, -b) * 0.9 + this.curious * 0.3)) : turnOf(-b * 0.6, -s * b * 0.35, side * 0.6 - s * b * 0.3));
      rig.follow(`tip${n}`, floppy ? turnOf(-b * 0.3, 0, side + s * Math.max(0, -b)) : turnOf(-b * 0.55, 0, side * 0.8));
    }
    const wagging = Math.sin(t * (7 + this.wag * 8)) * this.wag * 0.6;
    for (let i = 0; i < 3; i++) {
      const swish = this.tail[i]!.update(wagging * (1 - i * 0.12) + Math.sin(t * 1.1 - i * 0.8) * 0.12, dt);
      rig.follow(`tail${i}`, turnOf(i === 0 ? this.pose.tail * 0.9 - this.pose.tilt * 0.6 : Math.sin(t * 1.4 - i) * 0.08, swish, 0));
    }
  }

  private animateFace(dt: number): void {
    this.faceFor -= dt;
    const face = faceNow({ show: this.faceFor > 0 ? this.face : null, bliss: this.bliss, asleep: this.goal === 'sleep', mood: this.restFace });
    const eyes = this.bliss > 0.6 && this.faceFor <= 0 ? { blink: 0.92, happy: 0, angry: 0 } : EYES[face];
    this.blinkIn -= dt;
    if (this.blinkIn < -0.13) this.blinkIn = 1.6 + Math.random() * 3.4;
    this.eyes.blink = damp(this.eyes.blink, this.blinkIn < 0 ? 1 : eyes.blink, 34, dt);
    this.eyes.happy = damp(this.eyes.happy, eyes.happy, 14, dt);
    this.eyes.angry = damp(this.eyes.angry, eyes.angry, 14, dt);
    for (const { morphTargetDictionary: names, morphTargetInfluences: amount } of this.lids) {
      amount![names!['blink']!] = this.eyes.blink;
      amount![names!['happy']!] = this.eyes.happy * (1 - this.eyes.blink);
      amount![names!['angry']!] = this.eyes.angry * (1 - this.eyes.blink);
    }
    const i = MOUTHS.indexOf(face === 'chew' && Math.sin(this.t * 22) > 0 ? 'smile' : this.bliss > 0.35 && face === 'joy' ? 'smile' : face);
    this.mouthMap?.offset.set((i % 4) * 0.25, Math.floor(i / 4) * 0.5);
    // The pupils arrive a moment before the head does.
    this.eyeMap?.offset.set(MathUtils.clamp(-this.yaw * 0.05, -0.05, 0.05), 0);
  }

  /** A place on the resting body, where it is now in the scene. */
  private now(bone: string, rest: Vector3, out: Vector3): Vector3 {
    const joint = this.rig.place(bone);
    out.copy(rest).sub(this.rig.restPlace(bone)).applyQuaternion(this.turnNow(bone)).add(joint);
    return this.tumble.localToWorld(out);
  }
  private turnNow(bone: string): Quaternion {
    return this.rig.turned(bone);
  }

  private findPlaces(): void {
    this.root.updateMatrixWorld(true);
    this.now('head', this.zones[0]!.middle, this.head);
    this.now('head', this.muzzle, this.mouth);
    const inverse = this.root.matrixWorld.clone().invert();
    const turn = this.tumble.quaternion.clone().multiply(this.turnNow('head'));
    this.crown.position.copy(this.now('head', this.top, new Vector3())).applyMatrix4(inverse);
    this.teeth.position.copy(this.mouth).applyMatrix4(inverse);
    this.crown.quaternion.copy(turn);
    this.teeth.quaternion.copy(turn);
  }

  /** The middle of the body, which is on top when the pet lies on its back. */
  get tummy(): Vector3 {
    return this.now('chest', this.zones[1]!.middle, new Vector3()).lerp(this.now('hips', this.zones[2]!.middle, new Vector3()), 0.45);
  }

  /** Where mud sticks: spread over face and chest, always on the side that the child can see. */
  mudPlaces(count: number): { rest: Vector3; bone: 'head' | 'chest'; size: number }[] {
    const spots: ['head' | 'chest', x: number, y: number, size: number][] = [
      ['head', -0.62, 0.42, 0.058], ['chest', 0.35, 0.1, 0.06], ['head', 0.78, -0.12, 0.052], ['chest', -0.6, -0.2, 0.052], ['head', 0.3, 0.75, 0.05], ['head', -0.85, -0.3, 0.042],
    ];
    return spots.slice(0, count).map(([bone, x, y, size]) => {
      const { middle, radius } = this.zones.find((z) => z.bone === bone)!;
      const way = new Vector3(x, y, Math.sqrt(Math.max(0.1, 1 - x * x - y * y)));
      return { bone, size, rest: middle.clone().addScaledVector(way, radius * 0.97) };
    });
  }

  /** Where a place on the resting body is right now, for mud and foam. */
  spotNow(rest: Vector3, bone: 'head' | 'chest' | 'hips'): Vector3 {
    return this.now(bone, rest, new Vector3());
  }

  /** The first place of the pet on a line from the camera. */
  hit(ray: Ray, reach = 1): Touch | null {
    let best: { touch: Touch; far: number } | null = null;
    for (const { bone, middle, radius } of this.zones) {
      const centre = this.now(bone, middle, new Vector3());
      const r = (radius + this.kind.fur * 0.7) * reach;
      const near_ = ray.closestPointToPoint(centre, new Vector3());
      const off = near_.distanceTo(centre);
      if (off > r) continue;
      const at = near_.addScaledVector(ray.direction, -Math.sqrt(r * r - off * off));
      const far = at.distanceTo(ray.origin);
      if (best && best.far <= far) continue;
      const normal = at.clone().sub(centre).normalize();
      // The hand slides to the top or to the side, so it never covers the face.
      const lying = new Vector3(normal.x * 1.25, normal.y * 0.55 + 0.72, normal.z * (bone === 'head' ? 0.25 : 0.6)).normalize();
      if (this.over > 0.5 && bone !== 'head') lying.set(normal.x * 1.1, 0.75, 0.55).normalize();
      const front = this.over > 0.5 || (bone !== 'head' && normal.y < 0.35);
      best = { far, touch: { at: centre.clone().addScaledVector(lying, r), normal: lying, zone: bone === 'head' && this.over < 0.5 ? 'head' : front ? 'belly' : 'back' } };
    }
    return best?.touch ?? null;
  }

  /** Tells the fur about a hand. `at` null takes it away. */
  touchFur(i: 0 | 1, at: Vector3 | null, velocity?: Vector3): void {
    const hand = this.fur.hands[i]!;
    hand.w = at ? 1 : 0;
    if (!at) return;
    // The fur is bent in the space of the model, before the whole pet is moved.
    const local = this.tumble.worldToLocal(at.clone());
    hand.set(local.x, local.y, local.z, 1);
    if (velocity) this.fur.strokes[i]!.copy(velocity).applyQuaternion(this.tumble.getWorldQuaternion(new Quaternion()).invert()).clampLength(0, 1.4);
  }
}
