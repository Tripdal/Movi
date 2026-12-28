import { BufferAttribute, type BufferGeometry } from 'three';

/**
 * A shorter list of triangles over the same points, so skin, colours and normals stay valid. For weak machines and far
 * away things. `share` is how many triangles may stay.
 */
export async function thinned(geometry: BufferGeometry, share: number): Promise<BufferAttribute> {
  const { MeshoptSimplifier } = await import('three/addons/libs/meshopt_simplifier.module.js');
  await MeshoptSimplifier.ready;
  const { position, color } = geometry.attributes;
  const index = Uint32Array.from(geometry.index!.array);
  const target = Math.floor((index.length * share) / 3) * 3;
  const points = new Float32Array(position!.count * 3);
  const tones = new Float32Array(position!.count * 3);
  for (let i = 0; i < position!.count; i++) {
    points.set([position!.getX(i), position!.getY(i), position!.getZ(i)], i * 3);
    if (color) tones.set([color.getX(i), color.getY(i), color.getZ(i)], i * 3);
  }
  const [thin] = color
    ? MeshoptSimplifier.simplifyWithAttributes(index, points, 3, tones, 3, [0.4, 0.4, 0.4], null, target, 0.05)
    : MeshoptSimplifier.simplify(index, points, 3, target, 0.05);
  return new BufferAttribute(position!.count < 65536 ? Uint16Array.from(thin) : thin, 1);
}
