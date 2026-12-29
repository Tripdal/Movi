import { BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshStandardMaterial } from 'three';
import { patch, wind } from './look';

export interface LiquidColours {
  /** Far from the edge. */
  deep: string;
  /** Close to the edge. */
  shallow: string;
  /** Foam of water, or the brightest heat of lava. */
  bright: string;
}

/** Repeats after 240 metres along z, for worlds that go round. */
const NOISE = `
  float spot(vec2 c, float round) { c.y = mod(c.y, round); return fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453); }
  float cloudy(vec2 p, float scale) {
    float round = 240.0 * scale; p *= scale; vec2 c = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(spot(c, round), spot(c + vec2(1, 0), round), f.x), mix(spot(c + vec2(0, 1), round), spot(c + vec2(1, 1), round), f.x), f.y);
  }`;

/** Sea or lava. Needs an attribute `depth`: metres to the ground, small at the edge. */
export function liquidMaterial(kind: 'water' | 'lava', { deep, shallow, bright }: LiquidColours): MeshStandardMaterial {
  const water = kind === 'water';
  const material = new MeshStandardMaterial({ color: '#ffffff', roughness: water ? 0.16 : 0.85, envMapIntensity: water ? 0.75 : 0.4 });
  material.name = kind;
  const c = (name: string) => `vec3(${new Color(name).toArray().map((v) => v.toFixed(4)).join(',')})`;
  patch(material, `liquid${kind}${deep}${shallow}${bright}`, (shader) => {
    shader.uniforms['liquidTime'] = wind.time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float depth; varying float vDepth; varying vec2 vPlace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDepth = depth; vPlace = (modelMatrix * vec4(position, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vDepth; varying vec2 vPlace; uniform float liquidTime; ${NOISE}`)
      .replace('#include <map_fragment>', water ? `
        float t = liquidTime;
        float lap = vDepth + 0.10 * sin(t * 0.9 + vPlace.y * 0.2618) + 0.16 * (cloudy(vPlace + vec2(t * 0.25, 0.0), 1.0) - 0.5);
        vec3 tone = mix(${c(shallow)}, ${c(deep)}, smoothstep(0.1, 1.9, vDepth));
        // Soft bands of light, like a painted sea.
        tone *= 0.93 + 0.16 * smoothstep(0.45, 0.7, cloudy(vec2(vPlace.x * 0.5 + t * 0.2, vPlace.y), 0.5));
        float foam = smoothstep(0.17, 0.09, lap) + smoothstep(0.07, 0.02, abs(lap - 0.42)) * 0.75;
        float crest = cloudy(vec2(vPlace.x * 0.8 - t * 0.6, vPlace.y * 0.5 + t * 0.1), 1.0) * cloudy(vPlace + 40.0, 0.25);
        foam += smoothstep(0.62, 0.70, crest) * smoothstep(0.7, 1.4, vDepth) * 0.8;
        diffuseColor.rgb *= mix(tone, ${c(bright)}, clamp(foam, 0.0, 1.0));` : `
        float t = liquidTime;
        vec2 flow = vPlace + vec2(sin(vPlace.y * 0.1309 + t * 0.10), t * 0.12);
        float slow = cloudy(flow, 0.25) * 0.55 + cloudy(flow * vec2(1.0, 1.0) + 7.0, 0.5) * 0.3 + cloudy(vPlace, 2.0) * 0.15;
        float crack = 1.0 - smoothstep(0.0, 0.085, abs(slow - 0.5));
        float hot = clamp(crack + smoothstep(0.56, 0.72, slow) * 0.75 + smoothstep(0.55, 0.05, vDepth) * 0.55, 0.0, 1.0);
        vec3 crust = ${c(deep)} * (0.7 + 0.6 * cloudy(vPlace, 1.0));
        diffuseColor.rgb = crust * (1.0 - hot);`)
      .replace('#include <normal_fragment_maps>', water ? `
        vec2 slope = vec2(0.0);
        slope += vec2(0.8, 0.31) * cos(vPlace.x * 0.9 + vPlace.y * 0.3403 + t * 1.3) * 0.05;
        slope += vec2(-0.6, 0.8) * cos(-vPlace.x * 1.9 + vPlace.y * 2.0158 + t * 1.9) * 0.05;
        slope += vec2(0.3, -1.0) * cos(vPlace.x * 1.3 - vPlace.y * 3.5082 + t * 2.4) * 0.04;
        slope += (vec2(cloudy(vPlace + vec2(t * 0.4, 0.0), 2.0), cloudy(vPlace + vec2(9.0, t * 0.4), 2.0)) - 0.5) * 0.22;
        slope *= 1.0 - smoothstep(20.0, 90.0, length(vViewPosition)) * 0.75;
        normal = normalize((viewMatrix * vec4(normalize(vec3(-slope.x, 1.0, -slope.y)), 0.0)).xyz);` : '')
      .replace('#include <emissivemap_fragment>', water ? '' : `
        float beat = 0.88 + 0.12 * sin(t * 1.1 + cloudy(vPlace, 0.25) * 9.0);
        totalEmissiveRadiance += mix(${c(shallow)}, ${c(bright)}, smoothstep(0.45, 1.0, hot)) * hot * beat * 1.5;`);
  });
  return material;
}

/** A flat sheet of water or lava. Cut into strips along z, so that only what is seen gets drawn. */
export function createLiquid({ kind, colours, level, floor, x, z, bend = () => 0 }: {
  kind: 'water' | 'lava'; colours: LiquidColours; level: number; floor: (x: number, z: number) => number;
  /** Lines across, from left to right. Close together where the edge is. */
  x: number[]; z: [number, number]; bend?: (z: number) => number;
}): Group {
  const group = new Group();
  const material = liquidMaterial(kind, colours);
  const long = 30;
  for (let from = z[0]; from < z[1]; from += long) {
    const place: number[] = [];
    const depth: number[] = [];
    const index: number[] = [];
    const rows = long / 1.5;
    for (let j = 0; j <= rows; j++) {
      const at = from + (j / rows) * long;
      x.forEach((across, i) => {
        const wx = across + bend(at);
        place.push(wx, level, at);
        depth.push(Math.min(4, level - floor(wx, at)));
        if (j < rows && i < x.length - 1) {
          const a = j * x.length + i;
          index.push(a, a + x.length, a + 1, a + 1, a + x.length, a + x.length + 1);
        }
      });
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(place), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(place.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3));
    geometry.setAttribute('depth', new BufferAttribute(new Float32Array(depth), 1));
    geometry.setIndex(index);
    const mesh = new Mesh(geometry, material);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

/** A puddle with an uneven edge that lies flat on the ground, for example a hot pool on the way. */
export function createPool(material: MeshStandardMaterial, width: number, length: number, seed: number, rim = 1): Mesh {
  const n = 40;
  const place = [0, 0, 0];
  const depth = [1];
  const index: number[] = [];
  for (const [ring, d] of [[0.72, 0.6], [1, 0]] as const) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const wobble = 1 + 0.07 * Math.sin(a * 3 + seed) + 0.05 * Math.sin(a * 7 + seed * 2) + 0.03 * Math.sin(a * 11 + seed);
      const box = 1 / Math.max(Math.abs(Math.cos(a)) ** 3 + Math.abs(Math.sin(a)) ** 3, 0.001) ** (1 / 3);
      place.push(Math.cos(a) * width * 0.5 * ring * wobble * box * rim, 0, Math.sin(a) * length * 0.5 * ring * wobble * box * rim);
      depth.push(d);
    }
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    index.push(0, 1 + j, 1 + i, 1 + i, 1 + j, 1 + n + i, 1 + j, 1 + n + j, 1 + n + i);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(place), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(place.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3));
  geometry.setAttribute('depth', new BufferAttribute(new Float32Array(depth), 1));
  geometry.setIndex(index);
  const mesh = new Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}
