import { Bone, Group, Quaternion, Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { bend, Rig } from '../src/engine/hero/rig';

/** Two bones standing on top of each other, with turned axes like the ones Blender writes. */
function chain(): { rig: Rig; root: Group; tip: Bone } {
  const root = new Group();
  const lower = new Bone();
  lower.name = 'lower';
  lower.position.set(0, 1, 0);
  lower.quaternion.setFromAxisAngle(new Vector3(0, 0, 1), 0.7);
  const upper = new Bone();
  upper.name = 'upper';
  upper.position.set(0, 1, 0).applyQuaternion(lower.quaternion.clone().invert());
  root.add(lower);
  lower.add(upper);
  const rig = new Rig(root);
  rig.freeze();
  return { rig, root, tip: upper };
}

const worldPlace = (root: Group, bone: Bone) => {
  root.updateMatrixWorld(true);
  return bone.getWorldPosition(new Vector3());
};

describe('rig', () => {
  test('aims a bone, and the next bone goes along', () => {
    const { rig, root, tip } = chain();
    rig.aim('lower', new Vector3(1, 0, 0), new Vector3(0, 0, 1), new Vector3(0, 1, 0));
    const at = worldPlace(root, tip);
    expect(at.distanceTo(new Vector3(1, 1, 0))).toBeLessThan(1e-5);
    expect(rig.place('upper').distanceTo(at)).toBeLessThan(1e-5);
  });

  test('a nudge does not add up over many frames', () => {
    const { rig, root, tip } = chain();
    for (let i = 0; i < 100; i++) {
      rig.turn('lower', new Quaternion());
      rig.nudge('upper', new Vector3(0, 0.1, 0));
    }
    expect(worldPlace(root, tip).distanceTo(new Vector3(0, 2.1, 0))).toBeLessThan(1e-5);
  });

  test('a bent limb keeps the lengths of both parts', () => {
    const [from, to] = [new Vector3(0, 1, 0), new Vector3(0, 0.4, 0.1)];
    const knee = bend(from, to, 0.5, 0.4, new Vector3(0, 0, 1));
    expect(knee.distanceTo(from)).toBeCloseTo(0.5, 5);
    expect(knee.distanceTo(to)).toBeCloseTo(0.4, 5);
    expect(knee.z).toBeGreaterThan(0.1);
  });
});
