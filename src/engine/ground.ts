import {
  BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Texture,
} from 'three';
import { seeded } from './scatter';

export interface GroundOptions {
  area: { x: [number, number]; z: [number, number] };
  height: (x: number, z: number) => number;
  /** 0 to 1: how much of the path and of the wild ground shows at a place. */
  path: (x: number, z: number) => number;
  wild: (x: number, z: number) => number;
  maps: { base: Texture; baseNormal: Texture; path: Texture; pathNormal: Texture; wild: Texture };
  /** Metres that one repeat of a texture covers. */
  scale?: { base: number; path: number; wild: number };
  tint?: string;
  pathTint?: string;
  wildTint?: string;
  /** Lets the grid follow a winding road, so that an edge along the road is clean. */
  bend?: (z: number) => number;
  /** Squares per 16 metres close to the middle. */
  cells?: number;
  /** Steep places take the wild texture, laid on from the side. For canyons and edges. */
  cliffs?: boolean;
  /** The torn edge of the path follows the light and dark of any painting, not only of bright grass. */
  anyBase?: boolean;
}

const CHUNK = 16;

/** Hills with a path. Cut into squares, so that only what the camera sees is drawn. */
export function createGround({
  area, height, path, wild, maps, scale = { base: 3.2, path: 2.6, wild: 3 }, tint = '#ffffff', pathTint = '#ffffff', wildTint = '#ffffff',
  bend = () => 0, cells: fine = 20, cliffs = false, anyBase = false,
}: GroundOptions): Group {
  const group = new Group();
  const material = new MeshStandardMaterial({ map: maps.base, normalMap: maps.baseNormal, roughness: 1, color: '#ffffff', envMapIntensity: 0.9 });
  const colour = (c: string) => `vec3(${new Color(c).toArray().map((v) => v.toFixed(4)).join(',')})`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { pathMap: { value: maps.path }, pathNormal: { value: maps.pathNormal }, wildMap: { value: maps.wild } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 blend; varying vec2 vBlend; varying vec3 vPlace; varying vec3 vUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBlend = blend; vPlace = position; vUp = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vBlend; varying vec3 vPlace; varying vec3 vUp; uniform sampler2D pathMap; uniform sampler2D pathNormal; uniform sampler2D wildMap;
        float pathShare = 0.0;`)
      .replace('#include <map_fragment>', `
        vec3 baseColour = texture2D(map, vPlace.xz / ${scale.base.toFixed(2)}).rgb;
        vec3 pathColour = texture2D(pathMap, vPlace.xz / ${scale.path.toFixed(2)}).rgb;
        vec3 wildColour = texture2D(wildMap, vPlace.xz / ${scale.wild.toFixed(2)}).rgb;
        float steep = 0.0;
        ${cliffs ? `vec3 up = normalize(vUp);
        steep = smoothstep(0.86, 0.62, up.y);
        vec3 fromSide = texture2D(wildMap, vPlace.zy / ${scale.wild.toFixed(2)}).rgb, fromFront = texture2D(wildMap, vPlace.xy / ${scale.wild.toFixed(2)}).rgb;
        wildColour = mix(wildColour, mix(fromFront, fromSide, smoothstep(0.35, 0.65, abs(up.x) / (abs(up.x) + abs(up.z) + 0.001))), steep);` : ''}
        // The bright strokes of the painting decide where the edge runs, so it looks torn and not blurred.
        float stroke = ${anyBase
          ? `clamp((dot(baseColour, vec3(0.4, 0.5, 0.1)) / max(0.01, dot(texture2D(map, vPlace.xz / ${scale.base.toFixed(2)}, 9.0).rgb, vec3(0.4, 0.5, 0.1))) - 1.0) * 0.7, -0.4, 0.4)`
          : 'dot(baseColour, vec3(0.4, 0.5, 0.1)) * 1.6 - 0.35'};
        float wildShare = max(steep, smoothstep(0.32, 0.68, vBlend.y + stroke * 0.5));
        pathShare = smoothstep(0.36, 0.62, vBlend.x - stroke * 0.45);
        vec3 mixed = mix(mix(baseColour * ${colour(tint)}, wildColour * ${colour(wildTint)}, wildShare), pathColour * ${colour(pathTint)}, pathShare);
        // Large soft patches hide the repetition.
        // Repeats after 240 metres, for worlds that go round.
        float patches = sin(vPlace.x * 0.31 + 1.3 * sin(vPlace.z * 0.20944)) * sin(vPlace.z * 0.2618 + 0.8 * sin(vPlace.x * 0.17));
        mixed *= 1.0 + patches * 0.13;
        mixed *= mix(1.0, 0.80, smoothstep(0.02, 0.4, vBlend.x) * (1.0 - pathShare));
        diffuseColor.rgb *= mixed;`)
      .replace('#include <normal_fragment_maps>', `
        vec3 mapN = mix(texture2D(normalMap, vPlace.xz / ${scale.base.toFixed(2)}).xyz, texture2D(pathNormal, vPlace.xz / ${scale.path.toFixed(2)}).xyz, pathShare) * 2.0 - 1.0;
        mapN.xy *= 0.9;
        // The ground is almost flat: the texture runs along x and z.
        vec3 along = normalize((viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
        vec3 across = normalize(cross(along, normal));
        normal = normalize(along * mapN.x + across * -mapN.y + normal * mapN.z);`);
  };
  // The normal map is read by the code above, so the usual path through texture coordinates must stay out of the way.
  material.customProgramCacheKey = () => `ground${tint}${pathTint}${wildTint}${cliffs}${anyBase}${Object.values(scale).join()}`;
  const size = (range: [number, number]) => Math.ceil((range[1] - range[0]) / CHUNK);
  for (let cx = 0; cx < size(area.x); cx++) {
    for (let cz = 0; cz < size(area.z); cz++) {
      const [x0, z0] = [area.x[0] + cx * CHUNK, area.z[0] + cz * CHUNK];
      const middle = Math.abs(x0 + CHUNK / 2) < CHUNK * 1.1;
      const cells = middle ? fine : 8;
      const step = CHUNK / cells;
      const place: number[] = [];
      const normals: number[] = [];
      const blend: number[] = [];
      const uv: number[] = [];
      const index: number[] = [];
      for (let i = 0; i <= cells; i++) {
        for (let j = 0; j <= cells; j++) {
          const z = z0 + j * step;
          const x = x0 + i * step + bend(z);
          place.push(x, height(x, z), z);
          const [dx, dz] = [height(x - 0.2, z) - height(x + 0.2, z), height(x, z - 0.2) - height(x, z + 0.2)];
          const l = Math.hypot(dx, 0.4, dz);
          normals.push(dx / l, 0.4 / l, dz / l);
          blend.push(path(x, z), wild(x, z));
          uv.push(x, z);
          if (i < cells && j < cells) {
            const a = i * (cells + 1) + j;
            index.push(a, a + 1, a + cells + 1, a + 1, a + cells + 2, a + cells + 1);
          }
        }
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(new Float32Array(place), 3));
      geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
      geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
      geometry.setAttribute('blend', new BufferAttribute(new Float32Array(blend), 2));
      geometry.setIndex(index);
      const mesh = new Mesh(geometry, material);
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
  return group;
}

/** Layers of far hills in the colours of the haze, like cut paper. They move along with the camera. */
export function createHorizon(layers: { distance: number; height: number; colour: string; foot: string; trees?: boolean }[], seed = 3): Group {
  const group = new Group();
  const random = seeded(seed);
  layers.forEach(({ distance, height, colour, foot, trees }, index) => {
    const waves = Array.from({ length: 7 }, () => [Math.round(2 + random() * 9), random() * 6.28, random()] as const);
    const n = trees ? 420 : 160;
    const place: number[] = [];
    const colours: number[] = [];
    const order: number[] = [];
    const [top, low] = [new Color(colour), new Color(foot)];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      let h = 0.55;
      for (const [f, p, w] of waves) h += (Math.sin(a * f + p) * w * 0.42) / Math.sqrt(f);
      if (trees) h += 0.10 * Math.abs(Math.sin(a * 61 + Math.sin(a * 23) * 2)) + 0.05 * Math.abs(Math.sin(a * 143));
      h = Math.max(0.12, h) * height;
      const [x, z] = [Math.cos(a) * distance, Math.sin(a) * distance];
      place.push(x, -4, z, x, h, z);
      colours.push(...low.toArray(), ...top.toArray());
      if (i < n) order.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(place), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(colours), 3));
    geometry.setIndex(order);
    const mesh = new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, fog: false, side: 2, depthWrite: false }));
    mesh.renderOrder = -9 + index;
    mesh.frustumCulled = false;
    group.add(mesh);
  });
  return group;
}
