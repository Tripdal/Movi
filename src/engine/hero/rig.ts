import { Matrix4, Quaternion, Vector3, type Bone, type Object3D } from 'three';

export type Letter = 'L' | 'R';

const Q = new Quaternion();
const A = new Vector3();
const B = new Vector3();
const M = new Matrix4();

/** A turn that is fully known: where the bone points and which way its bend faces. */
function basis(direction: Vector3, hint: Vector3, out: Quaternion): Quaternion {
  const side = A.crossVectors(direction, hint);
  if (side.lengthSq() < 1e-8) side.crossVectors(direction, Math.abs(direction.y) < 0.9 ? B.set(0, 1, 0) : B.set(1, 0, 0));
  side.normalize();
  const front = B.crossVectors(side, direction).normalize();
  M.makeBasis(side, direction, front);
  return out.setFromRotationMatrix(M);
}

interface Joint {
  bone: Object3D;
  parent: string | null;
  /** Place in the parent, and turn in the model, both while resting. */
  offset: Vector3;
  readonly home: Vector3;
  rest: Quaternion;
  /** Now, in the model. */
  turn: Quaternion;
  at: Vector3;
}

const HINT = new Vector3(0, 0, 1);

/** Sets bones by where they should point in the model, instead of by angles relative to their parent. */
export class Rig {
  private readonly joints = new Map<string, Joint>();

  constructor(root: Object3D) {
    root.updateMatrixWorld(true);
    const inverse = new Matrix4().copy(root.matrixWorld).invert();
    root.traverse((object) => {
      if (!(object as Bone).isBone) return;
      const m = new Matrix4().multiplyMatrices(inverse, object.matrixWorld);
      const rest = new Quaternion();
      const at = new Vector3();
      m.decompose(at, rest, new Vector3());
      const parent = object.parent && (object.parent as Bone).isBone ? object.parent.name : null;
      this.joints.set(object.name, { bone: object, parent, offset: object.position.clone(), home: object.position.clone(), rest, turn: rest.clone(), at });
    });
  }

  has(name: string): boolean {
    return this.joints.has(name);
  }

  private get(name: string): Joint {
    const joint = this.joints.get(name);
    if (!joint) throw new Error(`The hero has no bone called ${name}.`);
    return joint;
  }

  /** Distance between two joints while resting. */
  length(a: string, b: string): number {
    return this.restPlace(a).distanceTo(this.restPlace(b));
  }

  private readonly places = new Map<string, Vector3>();
  restPlace(name: string): Vector3 {
    let place = this.places.get(name);
    if (!place) this.places.set(name, (place = this.get(name).at.clone()));
    return place;
  }

  /** Remember the resting places before anything moves. */
  freeze(): void {
    for (const name of this.joints.keys()) this.restPlace(name);
  }

  /** Where a joint is now. Its parents must be set first. */
  place(name: string): Vector3 {
    const joint = this.get(name);
    if (joint.parent === null) return joint.at;
    const parent = this.get(joint.parent);
    // Offsets are stored in the parent's own axes, `turn` is the parent's whole turn.
    return joint.at.copy(joint.offset).applyQuaternion(parent.turn).add(parent.at);
  }

  /** Turns a bone by `turn` in model axes, on top of its resting turn. */
  turn(name: string, turn: Quaternion): void {
    const joint = this.get(name);
    this.place(name);
    joint.turn.copy(turn).multiply(joint.rest);
    this.write(joint);
  }

  /** How far a bone has turned away from its rest, in model axes. */
  turned(name: string): Quaternion {
    const { turn, rest } = this.get(name);
    return turn.clone().multiply(rest.clone().invert());
  }

  /** Follows the parent like a stiff part, with an extra local turn. */
  follow(name: string, extra?: Quaternion): void {
    const joint = this.get(name);
    const parent = this.get(joint.parent!);
    Q.copy(parent.turn).multiply(Q.clone().copy(parent.rest).invert());
    if (extra) Q.multiply(extra);
    this.turn(name, Q.clone());
  }

  /** Points a bone along `direction`, bending towards `hint`. `restDirection` is where it pointed while resting. */
  aim(name: string, direction: Vector3, hint: Vector3, restDirection: Vector3): void {
    const now = basis(direction, hint, new Quaternion());
    const before = basis(restDirection, HINT, new Quaternion());
    this.turn(name, now.multiply(before.invert()));
  }

  move(name: string, at: Vector3): void {
    const joint = this.get(name);
    joint.at.copy(at);
    if (joint.parent === null) {
      joint.bone.position.copy(at);
      return;
    }
    const parent = this.get(joint.parent);
    joint.offset.copy(at).sub(parent.at).applyQuaternion(Q.copy(parent.turn).invert());
    joint.bone.position.copy(joint.offset);
  }

  /** Shifts a joint a little away from its resting place in the parent, in model axes. */
  nudge(name: string, by: Vector3): void {
    const joint = this.get(name);
    joint.offset.copy(by).applyQuaternion(Q.copy(this.get(joint.parent!).rest).invert()).add(joint.home);
    joint.bone.position.copy(joint.offset);
  }

  private write(joint: Joint): void {
    if (joint.parent === null) joint.bone.quaternion.copy(joint.turn);
    else joint.bone.quaternion.copy(Q.copy(this.get(joint.parent).turn).invert()).multiply(joint.turn);
  }
}

/** Places the middle joint of a two-part limb, bending towards `hint`. */
export function bend(from: Vector3, to: Vector3, upper: number, lower: number, hint: Vector3): Vector3 {
  const line = to.clone().sub(from);
  const distance = Math.min(Math.max(line.length(), Math.abs(upper - lower) + 0.01), (upper + lower) * 0.999);
  line.normalize();
  const along = (upper * upper - lower * lower + distance * distance) / (2 * distance);
  const out = Math.sqrt(Math.max(0, upper * upper - along * along));
  const side = hint.clone().addScaledVector(line, -hint.dot(line)).normalize();
  return from.clone().addScaledVector(line, along).addScaledVector(side, out);
}
