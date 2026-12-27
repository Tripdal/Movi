import { BatchedMesh, Matrix4, Object3D, Vector3, type BufferGeometry, type Mesh, type MeshStandardMaterial } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { foliage } from './look';
import { plain } from './merge';
import type { Spot } from './scatter';

interface Copy {
  x: number;
  z: number;
  matrix: Matrix4;
  near: string;
  far: string;
}
interface Part {
  geometry: BufferGeometry;
  id: number;
}

const dummy = new Object3D();

/** All plants and stones of a world. One draw call per material, simple shapes in the distance, nothing outside of the picture. */
export class Forest {
  /** Metres up to which the detailed shape is used, and up to which anything is drawn. */
  reach: { near: number; far: number; /** For things without a simpler shape. */ small?: number } = { near: 15, far: 90 };
  private readonly parts = new Map<string, Map<string, Part>>();
  private readonly materials = new Map<string, MeshStandardMaterial>();
  private readonly copies: Copy[] = [];
  private batches: { mesh: BatchedMesh; parts: Map<string, Part>; ids: (number | null)[] }[] = [];
  private readonly last = new Vector3(1e9, 0, 0);
  private lastReach = '';

  /** `far` is the name of a simpler part for the distance. */
  add(source: GLTF, name: string, spots: Spot[], far = name): void {
    for (const part of new Set([name, far])) this.collect(source, part);
    for (const { x, y = 0, z, turn = 0, size = 1 } of spots) {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, turn, 0);
      dummy.scale.setScalar(size);
      dummy.updateMatrix();
      this.copies.push({ x, z, matrix: dummy.matrix.clone(), near: name, far });
    }
  }

  private collect(source: GLTF, name: string): void {
    const root = source.scene.getObjectByName(name);
    if (!root) throw new Error(`The model has no part called ${name}.`);
    root.updateWorldMatrix(true, true);
    const undo = root.matrixWorld.clone().invert();
    const found = new Map<string, BufferGeometry[]>();
    root.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const material = mesh.material as MeshStandardMaterial;
      const key = material.name.replace(/\.\d+$/, '');
      if (!this.materials.has(key)) {
        this.materials.set(key, material);
        if (key.startsWith('leaf-')) foliage(material);
      }
      found.set(key, [...(found.get(key) ?? []), plain(mesh, undo.clone().multiply(mesh.matrixWorld))]);
    });
    for (const [key, list] of found) {
      const parts = this.parts.get(key) ?? new Map<string, Part>();
      if (!parts.has(name)) list.forEach((geometry, i) => parts.set(i === 0 ? name : `${name}#${i}`, { geometry, id: -1 }));
      this.parts.set(key, parts);
    }
  }

  build(shadow: (material: string) => boolean): BatchedMesh[] {
    this.batches = [];
    for (const [key, parts] of this.parts) {
      const all = [...parts.values()];
      const users = this.copies.map((c) => [c.near, ...[1, 2, 3].map((i) => `${c.near}#${i}`)].filter((n) => parts.has(n)));
      const total = users.reduce((n, u) => n + u.length, 0);
      const sum = (count: (g: BufferGeometry) => number) => all.reduce((n, p) => n + count(p.geometry), 0);
      const mesh = new BatchedMesh(total, sum((g) => g.getAttribute('position').count), sum((g) => g.index!.count), this.materials.get(key));
      for (const part of all) part.id = mesh.addGeometry(part.geometry);
      mesh.sortObjects = false;
      mesh.castShadow = shadow(key);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.name = key;
      // Parts with several meshes of one material get one entry for each of them.
      const ids: (number | null)[] = [];
      const extra: { mesh: BatchedMesh; parts: Map<string, Part>; ids: (number | null)[] }[] = [];
      this.copies.forEach((copy, i) => {
        const names = users[i]!;
        ids.push(null);
        names.forEach((name, k) => {
          const id = mesh.addInstance(parts.get(name)!.id);
          mesh.setMatrixAt(id, copy.matrix);
          if (k === 0) ids[i] = id;
          else (extra[k - 1] ??= { mesh, parts, ids: this.copies.map(() => null) }).ids[i] = id;
        });
      });
      this.batches.push({ mesh, parts, ids }, ...extra);
    }
    return [...new Set(this.batches.map((b) => b.mesh))];
  }

  /** Chooses shapes by distance. Does nothing until the view has moved a little. */
  update(focus: Vector3): void {
    const { near, far, small = 42 } = this.reach;
    const key = `${near} ${far} ${small}`;
    if (this.last.distanceToSquared(focus) < 1.5 && key === this.lastReach) return;
    this.last.copy(focus);
    this.lastReach = key;
    this.copies.forEach((copy, i) => {
      const away = Math.hypot(copy.x - focus.x, copy.z - focus.z);
      const seen = away < (copy.near === copy.far ? Math.min(far, small) : far);
      const wanted = away < near ? copy.near : copy.far;
      for (const { mesh, parts, ids } of this.batches) {
        const id = ids[i];
        if (id == null) continue;
        mesh.setVisibleAt(id, seen);
        const part = parts.get(wanted);
        if (part && copy.near !== copy.far) mesh.setGeometryIdAt(id, part.id);
      }
    });
  }
}
