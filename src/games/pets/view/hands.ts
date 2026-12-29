import { Euler, Group, Matrix4, Quaternion, Raycaster, Vector2, Vector3, type Mesh, type MeshStandardMaterial, type PerspectiveCamera, type Scene } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { handOnScreen } from '../../../engine/handCursor';
import { Rig } from '../../../engine/hero/rig';
import { characterLook } from '../../../engine/look';
import { SmoothPoint } from '../../../engine/smoothPoint';
import { damp } from '../../../engine/stage';
import type { PlayerInput, Side } from '../../../tracking/api';
import type { Pet, Touch } from './pet';

const SIDES: Side[] = ['left', 'right'];
const SIZE = 1.12;
/** Middle of the palm, seen from the wrist. */
const PALM = new Vector3(0, 0.062, 0);
const euler = new Euler();
const turn = (x: number, y = 0, z = 0) => new Quaternion().setFromEuler(euler.set(x, y, z));

/** What the hand is doing, as far as its looks are concerned. */
export type Grip = 'open' | 'carry' | 'scrub';

export class HandNow {
  readonly group = new Group();
  /** Things in the hand hang here. */
  readonly grip = new Group();
  /** Place on the screen, 0 to 1 from the top left. */
  readonly screen = new Vector2(0.5, 1.4);
  readonly point = new SmoothPoint();
  readonly at = new Vector3(0, -1, 1);
  /** Metres per second in the scene. */
  readonly velocity = new Vector3();
  seen = false;
  touch: Touch | null = null;
  /** Torso lengths per second, smoothed. */
  speed = 0;
  pose: Grip = 'open';
  private readonly rig: Rig;
  private curl = 0.1;
  private t = Math.random() * 9;

  constructor(readonly side: Side, model: Group) {
    this.group.add(model, this.grip);
    this.group.visible = false;
    this.rig = new Rig(model);
    this.rig.freeze();
    model.traverse((o) => {
      const mesh = o as Mesh;
      if (mesh.isMesh) Object.assign(mesh, { castShadow: true, receiveShadow: true, frustumCulled: false });
    });
    this.group.scale.set(side === 'right' ? SIZE : -SIZE, SIZE, SIZE);
  }

  place(dt: number, at: Vector3, facing: Quaternion): void {
    const before = this.at.clone();
    const k = 1 - Math.exp(-dt * 24);
    this.at.lerp(at, k);
    if (dt > 0) this.velocity.lerp(this.at.clone().sub(before).divideScalar(dt), Math.min(1, dt * 14));
    this.group.quaternion.slerp(facing, 1 - Math.exp(-dt * 13));
    const palm = PALM.clone().multiply(this.group.scale).applyQuaternion(this.group.quaternion);
    this.group.position.copy(this.at).sub(palm);
    this.t += dt;
    this.curl = damp(this.curl, this.pose === 'carry' ? 0.34 : this.pose === 'scrub' ? 0.6 : this.touch ? 0.34 + Math.sin(this.t * 7) * 0.12 * Math.min(1, this.speed) : 0.12 + Math.sin(this.t * 1.6) * 0.04, 12, dt);
    this.rig.turn('wrist', turn(this.pose === 'open' ? 0.1 : 0));
    this.rig.follow('palm');
    for (const [i, f] of ['a', 'b', 'c'].entries()) {
      const c = this.curl * (1 + i * 0.06);
      this.rig.follow(`${f}0`, turn(-c));
      this.rig.follow(`${f}1`, turn(-c * 1.2));
    }
    this.rig.follow('t0', turn(-this.curl * 0.5, 0, -this.curl * 0.4));
    this.rig.follow('t1', turn(-this.curl * 0.4, 0, -this.curl * 0.4));
  }
}

/** The child's own hands in the garden: gloves that go where the real hands go. */
export class Hands {
  readonly left: HandNow;
  readonly right: HandNow;
  private readonly ray = new Raycaster();

  constructor(scene: Scene, source: GLTF, private readonly input: PlayerInput, private readonly camera: PerspectiveCamera) {
    source.scene.traverse((o) => {
      const material = (o as Mesh).material as MeshStandardMaterial | undefined;
      if (material) characterLook(material, '#ffe0b0', 0.7);
    });
    this.left = new HandNow('left', clone(source.scene) as Group);
    this.right = new HandNow('right', clone(source.scene) as Group);
    scene.add(this.left.group, this.right.group);
  }

  get all(): HandNow[] {
    return [this.right, this.left];
  }

  /** `depth` is how far in front of the camera a free hand moves. `pet` is what it can lie on. */
  update(dt: number, active: boolean, pet: Pet | null, depth: number): void {
    const { state } = this.input;
    for (const side of SIDES) {
      const hand = this[side];
      const real = state.hands[side];
      hand.seen = active && state.tracked && real.visible && real.y > -0.6;
      // A hand that is not seen sinks out of the picture and comes back from there.
      const wanted = hand.seen ? handOnScreen(real, side) : { x: hand.screen.x, y: 1.35 };
      const { x, y } = hand.point.follow(dt, { x: Math.min(0.97, Math.max(0.03, wanted.x)), y: Math.min(hand.seen ? 0.95 : 1.4, Math.max(0.05, wanted.y)) });
      hand.screen.set(x, y);
      hand.speed = damp(hand.speed, hand.seen ? Math.min(6, real.speed) : 0, 10, dt);
      hand.group.visible = hand.screen.y < 1.2;
      this.ray.setFromCamera(new Vector2(hand.screen.x * 2 - 1, 1 - hand.screen.y * 2), this.camera);
      const { ray } = this.ray;
      hand.touch = hand.seen && pet && hand.pose !== 'carry' ? pet.hit(ray, 1.06) : null;
      const at = new Vector3();
      const facing = new Quaternion();
      if (hand.touch) {
        // Lies flat: the back of the hand points away from the pet, the fingers lie over it.
        const { normal } = hand.touch;
        const up = new Vector3((side === 'right' ? -1 : 1) * 0.75, 0.2, -0.8);
        up.addScaledVector(normal, -up.dot(normal)).normalize();
        const across = new Vector3().crossVectors(up, normal);
        facing.setFromRotationMatrix(new Matrix4().makeBasis(across, up, normal));
        at.copy(hand.touch.at).addScaledVector(normal, hand.pose === 'scrub' ? 0.075 : 0.03);
      } else {
        const forward = this.camera.getWorldDirection(new Vector3());
        ray.at(depth / ray.direction.dot(forward), at);
        // Carrying means an open palm that points up, with the thing on top of it.
        const lean = (hand.screen.x - 0.5) * -0.5;
        if (hand.pose === 'carry') facing.copy(turn(-1.18, 0, lean));
        else facing.copy(turn(-0.25, (side === 'right' ? 1 : -1) * 0.2, lean * 1.4));
      }
      hand.place(dt, at, facing);
    }
  }

  /** Where something in the scene is on the screen, 0 to 1 from the top left. */
  onScreen(at: Vector3): Vector2 {
    const p = at.clone().project(this.camera);
    return new Vector2(p.x / 2 + 0.5, 0.5 - p.y / 2);
  }

  /** Distance between a hand and a thing on the screen, as a share of the height of the picture. */
  distance(hand: HandNow, at: Vector3): number {
    const p = this.onScreen(at);
    return Math.hypot((p.x - hand.screen.x) * this.camera.aspect, p.y - hand.screen.y);
  }
}
