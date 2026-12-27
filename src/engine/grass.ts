import { BufferAttribute, BufferGeometry, Color, InstancedBufferAttribute, InstancedMesh, MeshStandardMaterial, Object3D } from 'three';
import { wind } from './look';
import { seeded } from './scatter';

export interface GrassOptions {
  count: number;
  /** Returns false where nothing grows, or the size of the tuft there. */
  grows: (x: number, z: number, random: () => number) => number | false;
  height: (x: number, z: number) => number;
  area: { x: [number, number]; z: [number, number] };
  /** Moves the meadow sideways along a winding road. */
  bend?: (z: number) => number;
  root: string;
  tip: [string, string];
  blade?: number;
  seed?: number;
}

/** A tuft of five bent blades. */
function tuft(blade: number, random: () => number): BufferGeometry {
  const place: number[] = [];
  const up: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + random();
    const [sx, sz] = [Math.cos(a) * 0.05, Math.sin(a) * 0.05];
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    const h = blade * (0.7 + random() * 0.6);
    const w = 0.017 + random() * 0.008;
    const out = 0.35 + random() * 0.45;
    const k = place.length / 3;
    const turned = a + Math.PI / 2 + (random() - 0.5);
    const [wx, wz] = [Math.cos(turned) * w, Math.sin(turned) * w];
    for (const [t, width] of [[0, 1], [0.5, 0.85]] as const) {
      const [x, y, z] = [sx + dx * out * t * t * h, h * t * (1 - 0.12 * t), sz + dz * out * t * t * h];
      place.push(x - wx * width, y, z - wz * width, x + wx * width, y, z + wz * width);
      up.push(t, t);
    }
    place.push(sx + dx * out * h, h * 0.9, sz + dz * out * h);
    up.push(1);
    index.push(k, k + 1, k + 3, k, k + 3, k + 2, k + 2, k + 3, k + 4);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(place), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(place.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3));
  geometry.setAttribute('high', new BufferAttribute(new Float32Array(up), 1));
  geometry.setIndex(index);
  return geometry;
}

/** A meadow that moves in the wind and bends away from the hero's feet. */
export class Grass {
  readonly mesh: InstancedMesh;
  /** The place where grass is pushed aside: x, z and strength. */
  readonly press = { value: [0, 0, 0] as number[] };
  private readonly total: number;
  /** Middle along z. */
  readonly middle: number;

  constructor({ count, grows, height, area, root, tip, blade = 0.24, seed = 7, bend = () => 0 }: GrassOptions) {
    const random = seeded(seed);
    this.middle = (area.z[0] + area.z[1]) / 2;
    const material = new MeshStandardMaterial({ roughness: 1, side: 2, envMapIntensity: 0.8 });
    const [low, a, b] = [new Color(root), new Color(tip[0]), new Color(tip[1])];
    material.onBeforeCompile = (shader) => {
      shader.uniforms['windTime'] = wind.time;
      shader.uniforms['windStrength'] = wind.strength;
      shader.uniforms['press'] = this.press;
      shader.uniforms['rootColour'] = { value: low };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float high; varying float vHigh; uniform float windTime; uniform float windStrength; uniform vec3 press;')
        .replace(
          '#include <project_vertex>',
          `vHigh = high;
          vec4 mvPosition = instanceMatrix * vec4(transformed, 1.0);
          vec2 at = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
          float wave = sin(windTime * 1.6 + at.x * 0.55 + at.y * 0.35) * 0.6 + sin(windTime * 2.7 + at.x * 1.7 - at.y) * 0.4;
          float bent = high * high * ${blade.toFixed(3)};
          mvPosition.xz += vec2(0.45, 0.18) * (wave * 0.5 + 0.35) * bent * windStrength;
          vec2 away = at - press.xy;
          float near = press.z * (1.0 - smoothstep(0.1, 0.75, length(away)));
          mvPosition.xz += normalize(away + 0.001) * near * bent * 1.5;
          mvPosition.y -= near * high * ${blade.toFixed(3)} * 0.6;
          mvPosition = modelViewMatrix * mvPosition;
          gl_Position = projectionMatrix * mvPosition;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vHigh; uniform vec3 rootColour;')
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(rootColour, diffuseColor.rgb, smoothstep(0.0, 0.9, vHigh)) * (0.62 + 0.38 * vHigh);');
    };
    material.customProgramCacheKey = () => `grass${blade}`;
    this.mesh = new InstancedMesh(tuft(blade, random), material, count);
    this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(count * 3), 3);
    const dummy = new Object3D();
    const colour = new Color();
    let made = 0;
    for (let tries = 0; made < count && tries < count * 6; tries++) {
      const z = area.z[0] + random() * (area.z[1] - area.z[0]);
      const x = bend(z) + area.x[0] + random() * (area.x[1] - area.x[0]);
      const size = grows(x, z, random);
      if (size === false) continue;
      dummy.position.set(x, height(x, z) - 0.01, z);
      dummy.rotation.set((random() - 0.5) * 0.25, random() * Math.PI * 2, (random() - 0.5) * 0.25);
      dummy.scale.set(size, size * (0.75 + random() * 0.5), size);
      dummy.updateMatrix();
      this.mesh.setMatrixAt(made, dummy.matrix);
      const patch = 0.5 + 0.35 * Math.sin(x * 0.5 + 1.7 * Math.sin(z * 0.23)) + (random() - 0.5) * 0.5;
      this.mesh.setColorAt(made, colour.copy(a).lerp(b, Math.min(1, Math.max(0, patch))));
      made++;
    }
    this.total = made;
    this.mesh.count = made;
    this.mesh.receiveShadow = true;
    this.mesh.computeBoundingSphere();
  }

  /** Tufts are in random order, so any share of them covers the whole meadow evenly. */
  density(share: number): void {
    this.mesh.count = Math.round(this.total * share);
  }
}
