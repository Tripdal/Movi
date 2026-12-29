import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, type Texture } from 'three';

/** Walls and ceiling around a winding way, seen from within. `wide` and `high` may change along it, so that halls open up. */
export function createCave({ bend, wide, high, z, map, normalMap, tint, repeat = 4 }: {
  bend: (z: number) => number; wide: (z: number) => number; high: (z: number) => number; z: [number, number]; map: Texture; normalMap: Texture; tint: string; repeat?: number;
}): Group {
  const group = new Group();
  const material = new MeshStandardMaterial({ map, normalMap, roughness: 0.95, color: tint, side: 1, envMapIntensity: 1 });
  const TAU = Math.PI * 2;
  // Every wave fits into 240 metres.
  const rough = (a: number, at: number) => 0.075 * Math.sin(a * 5 + at * (TAU / 240) * 17) + 0.055 * Math.sin(a * 9 - at * (TAU / 240) * 31 + 1) + 0.035 * Math.sin(a * 17 + at * (TAU / 240) * 71);
  const point = (a: number, at: number): [number, number, number] => {
    const k = 1 + rough(a, at);
    return [bend(at) + Math.cos(a) * wide(at) * k, Math.sin(a) * high(at) * k, at];
  };
  const around = 34;
  const long = 16;
  const rows = 14;
  for (let from = z[0]; from < z[1]; from += long) {
    const place: number[] = [];
    const normals: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    for (let j = 0; j <= rows; j++) {
      const at = from + (j / rows) * long;
      for (let i = 0; i <= around; i++) {
        const a = -0.45 + (i / around) * (Math.PI + 0.9);
        const p = point(a, at);
        const [q, r] = [point(a + 0.04, at), point(a, at + 0.3)];
        const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]] as const;
        const v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]] as const;
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]] as const;
        const l = Math.hypot(...n);
        place.push(...p);
        // Three turns normals around for the inner side, so these point out.
        normals.push(n[0] / l, n[1] / l, n[2] / l);
        uv.push((a * (wide(at) + high(at)) * 0.5) / repeat, at / repeat);
        if (j < rows && i < around) {
          const k = j * (around + 1) + i;
          index.push(k, k + 1, k + around + 1, k + 1, k + around + 2, k + around + 1);
        }
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(place), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    geometry.setIndex(index);
    group.add(new Mesh(geometry, material));
  }
  return group;
}
