import { BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, type MeshStandardMaterial, type Object3D } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const WANTED = [['position', 3], ['normal', 3], ['uv', 2], ['color', 4]] as const;

/** A copy with plain numbers instead of packed ones, moved to where the mesh stands. */
export function plain(mesh: Mesh, place: Matrix4): BufferGeometry {
  const from = mesh.geometry;
  const count = from.getAttribute('position').count;
  const geometry = new BufferGeometry();
  for (const [name, size] of WANTED) {
    const source = from.getAttribute(name) as BufferAttribute | undefined;
    const array = new Float32Array(count * size).fill(name === 'color' ? 1 : 0);
    if (source) for (let i = 0; i < count; i++) for (let k = 0; k < Math.min(size, source.itemSize); k++) array[i * size + k] = source.getComponent(i, k);
    geometry.setAttribute(name, new BufferAttribute(array, size));
  }
  const index = from.index;
  geometry.setIndex(index ? Array.from(index.array) : Array.from({ length: count }, (_, i) => i));
  return geometry.applyMatrix4(place);
}

/** Makes one mesh per material out of many still things. Few draw calls, and the same material from two files counts once. */
export function mergeStill(things: Object3D[], shared: Map<string, MeshStandardMaterial>): Group {
  const byMaterial = new Map<string, BufferGeometry[]>();
  for (const thing of things) {
    thing.updateWorldMatrix(true, true);
    thing.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const material = mesh.material as MeshStandardMaterial;
      const name = material.name.replace(/\.\d+$/, '');
      if (!shared.has(name)) shared.set(name, material);
      const list = byMaterial.get(name) ?? [];
      list.push(plain(mesh, mesh.matrixWorld));
      byMaterial.set(name, list);
    });
  }
  const group = new Group();
  for (const [name, parts] of byMaterial) {
    const mesh = new Mesh(mergeGeometries(parts), shared.get(name));
    mesh.name = name;
    mesh.castShadow = !name.startsWith('glow');
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
