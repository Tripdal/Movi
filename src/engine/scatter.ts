import { InstancedMesh, Matrix4, Object3D, type Mesh, type MeshStandardMaterial } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { foliage } from './look';

/** Repeatable random numbers, so a world looks the same every time. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Spot {
  x: number;
  y?: number;
  z: number;
  turn?: number;
  size?: number;
}

const dummy = new Object3D();

/** Many copies of parts of a model, each part drawn in one go. */
export class Scatter {
  private readonly ready = new Set<MeshStandardMaterial>();
  constructor(private readonly source: GLTF) {}

  has(name: string): boolean {
    return this.source.scene.getObjectByName(name) !== undefined;
  }

  meshes(name: string): Mesh[] {
    const root = this.source.scene.getObjectByName(name);
    if (!root) throw new Error(`The model has no part called ${name}.`);
    const found: Mesh[] = [];
    root.traverse((o) => {
      if ((o as Mesh).isMesh) found.push(o as Mesh);
    });
    return found;
  }

  place(name: string, spots: Spot[], shadow = true): InstancedMesh[] {
    const root = this.source.scene.getObjectByName(name)!;
    root.updateWorldMatrix(true, true);
    const undo = new Matrix4().copy(root.matrixWorld).invert();
    return this.meshes(name).map((mesh) => {
      const material = mesh.material as MeshStandardMaterial;
      if (material.name.startsWith('leaf-') && !this.ready.has(material)) foliage(material);
      this.ready.add(material);
      const copies = new InstancedMesh(mesh.geometry, material, spots.length);
      const own = new Matrix4().multiplyMatrices(undo, mesh.matrixWorld);
      spots.forEach(({ x, y = 0, z, turn = 0, size = 1 }, i) => {
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, turn, 0);
        dummy.scale.setScalar(size);
        dummy.updateMatrix();
        copies.setMatrixAt(i, dummy.matrix.clone().multiply(own));
      });
      copies.castShadow = shadow && material.name !== 'leafCore';
      copies.receiveShadow = true;
      copies.computeBoundingSphere();
      copies.name = mesh.name;
      return copies;
    });
  }
}
