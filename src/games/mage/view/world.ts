import {
  AdditiveBlending, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, PointLight, ShaderMaterial, Vector3,
  type MeshStandardMaterial, type Object3D, type Scene, type WebGLRenderer,
} from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { Assets } from '../../../engine/assets';
import type { Particles } from '../../../engine/fx/particles';
import { Forest } from '../../../engine/forest';
import { Grass } from '../../../engine/grass';
import { createGround, createHorizon } from '../../../engine/ground';
import { Backdrop, EMBERWICK, wind } from '../../../engine/look';
import { mergeStill } from '../../../engine/merge';
import type { QualitySettings } from '../../../engine/quality';
import { seeded, type Spot } from '../../../engine/scatter';
import { QUEST } from '../rules/spells';
import { BUILDINGS, isBuilt, type VillageState } from '../rules/village';

const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const wave = (x: number, z: number) => Math.sin(x * 0.21 + z * 0.13) * 0.5 + Math.sin(x * 0.09 - z * 0.17 + 2) * 0.5;

/** The road runs away from the camera, towards negative z, and winds a little. */
export const roadX = (z: number): number => 1.7 * Math.sin((-z - 8) * 0.143) * smooth(8, 20, -z);
export const groundY = (x: number, z: number): number => {
  const off = Math.abs(x - roadX(z));
  const village = smooth(17, 8, Math.hypot(x, z + 5));
  const hills = smooth(5.5, 20, off) * (1.6 + 1.5 * wave(x, z)) * (1 - village * 0.92);
  return hills + 0.05 * wave(x * 5, z * 5) * smooth(1.2, 3, off) - 0.05 * smooth(1.5, 0.6, off);
};
const plaza = (x: number, z: number) => smooth(4.6, 3.0, Math.hypot(x * 0.75, z + 3.2) + 0.35 * wave(x * 9, z * 9));
const pathShare = (x: number, z: number) => Math.max(plaza(x, z), smooth(1.75, 0.75, Math.abs(x - roadX(z)) + 0.25 * wave(x * 7, z * 6)));

/** Where the houses stand. The hero stands at the origin and looks towards negative z. */
export const SITES: Record<string, { at: Vector3; turn: number }> = {
  houseA: { at: new Vector3(-3.5, 0, -8.2), turn: 0.36 },
  houseB: { at: new Vector3(4.6, 0, -9.0), turn: -0.42 },
};

/** Lanterns along the road and around the village square: side of the road, z, turn. */
const POSTS: [number, number, number][] = [
  [-5.1, -5.2, 0], [2.3, -7.2, Math.PI], [-1.9, -16.4, 0],
  ...QUEST.map(({ at }, i): [number, number, number] => [(i % 2 ? -1 : 1) * 2.6, -at + 2.2, i % 2 ? 0 : Math.PI]),
];

export class World {
  readonly sites = new Map<string, Map<string, Group>>();
  private village = new Group();
  private readonly rubble = new Map<string, Group>();
  private readonly forest = new Forest();
  private readonly grass: Grass[] = [];
  private meadows = 20;
  private readonly shafts: Mesh[] = [];
  private readonly horizon: Group;
  private readonly glows: MeshStandardMaterial[] = [];
  private readonly lamp = new PointLight('#ffb45e', 0, 9, 1.6);
  private t = 0;
  private dust = 0;

  private constructor(private readonly scene: Scene, readonly backdrop: Backdrop) {
    this.horizon = createHorizon([
      { distance: 165, height: 34, colour: '#8590bb', foot: '#c9a7a0' },
      { distance: 135, height: 21, colour: '#6c7ba6', foot: '#bf9f9e' },
      { distance: 108, height: 13, colour: '#566a86', foot: '#a08f98', trees: true },
    ]);
    scene.add(this.horizon, this.lamp);
  }

  static async create(scene: Scene, renderer: WebGLRenderer, assets: Assets, quality: QualitySettings): Promise<World> {
    const surfaces = Promise.all(['grass', 'grass_n', 'cobble', 'cobble_n', 'forest'].map((name) => assets.texture(name)));
    const [backdrop, nature, houses, village, maps] = await Promise.all([
      Backdrop.create(scene, renderer, EMBERWICK), assets.model('nature'), assets.model('houses'), assets.model('village'), surfaces,
    ]);
    const world = new World(scene, backdrop);
    scene.add(createGround({
      area: { x: [-40, 40], z: [-152, 24] }, height: groundY, path: pathShare,
      wild: (x, z) => smooth(4, 11, Math.abs(x - roadX(z))) * smooth(-10, -24, z) * (0.75 + 0.4 * wave(x * 2, z * 2)),
      maps: { base: maps[0]!, baseNormal: maps[1]!, path: maps[2]!, pathNormal: maps[3]!, wild: maps[4]! },
      tint: '#f4efe2',
    }));
    world.plant(nature);
    world.build(houses, village);
    world.light();
    world.setQuality(quality);
    return world;
  }

  private plants!: GLTF;

  private plant(nature: GLTF): void {
    this.plants = nature;
    const random = seeded(11);
    const lists: Record<string, Spot[]> = {};
    const put = (part: string, x: number, z: number, size = 1, sink = 0.04) =>
      (lists[part] ??= []).push({ x, z, y: groundY(x, z) - sink * size, size, turn: random() * 6.28 });
    const taken: [x: number, z: number, radius: number][] = [];
    const free = (x: number, z: number, r: number) => taken.every(([a, b, c]) => Math.hypot(a - x, b - z) > r + c);
    const inVillage = (x: number, z: number, more = 0) => Math.hypot(x * 0.8, z + 6) < 9.5 + more;
    // Composed by hand: trees that frame the village and every stop.
    const framing: [string, number, number, number][] = [
      ['oak-a', -8.2, -3.4, 1.15], ['oak-c', 8.6, -4, 1.1], ['oak-b', 3.4, -20.5, 1.25], ['oak-b', 9.6, -14, 1.2], ['oak-a', -10.5, -13, 1.3],
    ];
    QUEST.forEach(({ at }, i) => {
      const [x, s] = [roadX(-at), i % 2 ? 1 : -1];
      framing.push(['oak-c', x + s * 6.1, -at - 5.5, 1.15], ['oak-a', x - s * 6.1, -at - 2.5, 1.2], ['oak-b', x - s * 7.7, -at - 11, 1.3]);
    });
    for (const [part, x, z, size] of framing) {
      put(part, x, z, size);
      taken.push([x, z, 1.7]);
    }
    for (let i = 0; i < 1500; i++) {
      const z = 14 - random() * 164;
      const off = 5.6 + random() ** 1.4 * 30;
      const x = roadX(z) + (random() < 0.5 ? -1 : 1) * off;
      if (inVillage(x, z, 2) || (z > -3 && Math.abs(x) < 9) || !free(x, z, 1.6)) continue;
      const kind = random() < 0.24 ? 'oak-c' : random() < 0.55 ? 'oak-a' : 'oak-b';
      put(kind, x, z, 0.95 + random() * 0.6);
      taken.push([x, z, 1.6]);
    }
    const small = ['bush-a', 'bush-b', 'rock-a', 'rock-b', 'rock-c', 'mushroom', 'mushroom', 'stump', 'bush-a', 'bush-a'];
    for (let i = 0; i < 330; i++) {
      const z = 8 - random() * 150;
      const x = roadX(z) + (random() < 0.5 ? -1 : 1) * (2.5 + random() ** 1.6 * 10);
      if ((inVillage(x, z) && Math.abs(z + 8.5) < 3.6) || plaza(x, z) > 0.05 || !free(x, z, 0.3)) continue;
      const part = small[Math.floor(random() * small.length)]!;
      put(part, x, z, part === 'mushroom' ? 1 + random() : part === 'stump' ? 0.6 + random() * 0.3 : 0.55 + random() * 0.7, part.startsWith('rock') ? 0.12 : 0.03);
      if (part !== 'mushroom') taken.push([x, z, 0.5]);
    }
    for (let i = 0; i < 560; i++) {
      // Flowers grow in families.
      const middle = 5 - Math.floor(random() * 70) * 2.1;
      const family = seeded(Math.round(middle * 10) + 900);
      const x = roadX(middle) + (family() < 0.5 ? -1 : 1) * (2 + family() * 3.5) + (random() - 0.5) * 1.6;
      const z = middle + (random() - 0.5) * 1.8;
      if (pathShare(x, z) > 0.1 || !free(x, z, 0.1)) continue;
      put(['flowers-a', 'flowers-b', 'flowers-c'][Math.floor(family() * 3)]!, x, z, 0.8 + random() * 0.5, 0);
    }
    for (const [part, spots] of Object.entries(lists)) this.forest.add(nature, part, spots, part.startsWith('oak') ? `${part}-far` : undefined);
    this.scene.add(...this.forest.build((name) => !name.startsWith('petals') && !name.startsWith('small')));
    // One meadow for the village and one for each stop. In between, the camera moves too fast to miss it.
    const meadow = (z: [number, number], count: number, seed: number) => {
      const grass = new Grass({
        count, seed, height: groundY, area: { x: [-9.5, 9.5], z }, blade: 0.21, bend: roadX,
        grows: (x, z, r) => {
          if (pathShare(x, z) > 0.22 || !free(x, z, -0.9)) return false;
          const tall = smooth(1.2, 5, Math.abs(x - roadX(z))) * 0.6 + 0.55 + 0.3 * wave(x * 6, z * 6);
          return r() < 0.35 + tall * 0.6 && tall * (0.75 + r() * 0.5);
        },
        root: '#4d6130', tip: ['#93a94c', '#d2bd5f'],
      });
      this.grass.push(grass);
      this.scene.add(grass.mesh);
    };
    meadow([-15, 4], 7000, 5);
    QUEST.forEach(({ at }, i) => meadow([-at - 12, -at + 5], 6000, 20 + i));
  }

  private build(houses: GLTF, village: GLTF): void {
    const shared = new Map<string, MeshStandardMaterial>();
    const stand = (source: GLTF, name: string, x: number, y: number, z: number, turn = 0, size = 1): Group => {
      const part = source.scene.getObjectByName(name);
      if (!part) throw new Error(`The model has no part called ${name}.`);
      const holder = new Group();
      holder.add(part.clone());
      holder.position.set(x, y, z);
      holder.rotation.y = turn;
      holder.scale.setScalar(size);
      return holder;
    };
    const still: Object3D[] = [];
    const put = (name: string, x: number, z: number, turn = 0, size = 1) => still.push(stand(village, name, x, groundY(x, z), z, turn, size));
    put('gate', 0, -14.2, 0.05, 1.12);
    put('well', -6.6, -3.0, 0.5, 0.92);
    put('sign', -1.75, -11.6, -0.3);
    for (const [x, z, turn] of POSTS) put('post', roadX(z) + x, z, turn);
    const fences: [number, number, number][] = [[-6.4, -4.2, 0.9], [-7.4, -6.1, 1.2], [6.6, -5, -0.8], [7.9, -6.6, -0.85], [-3.6, -13.6, 0.1], [3.9, -14, -0.15], [-5.7, -13.4, -0.05]];
    for (const [x, z, turn] of fences) put('fence', x, z, turn);
    put('crate', -1.55, -5.9, 0.3, 0.85);
    put('crate', -1.35, -6.75, 0.8, 0.7);
    put('barrel', 6.1, -6.6, 0, 0.95);
    put('barrel', 2.35, -8.1, 1, 0.9);
    // An unharmed neighbour, so the village never looks empty.
    for (const piece of BUILDINGS[1].pieces) still.push(stand(houses, `houseB-${piece}`, -9.4, groundY(-9.4, -12.2), -12.2, 0.75, 1.02));
    for (const { at } of QUEST.slice(0, 4)) {
      put('fence', roadX(-at) - 3.7, -at - 1.2, 0.35);
      put('fence', roadX(-at) + 3.9, -at - 3, -0.3);
    }
    // What stands in the village and what stands along the road are never seen together.
    const [near, along] = [still.filter((o) => o.position.z > -20), still.filter((o) => o.position.z <= -20)].map((list) => mergeStill(list, shared));
    this.village = near!;
    this.scene.add(near!, along!);
    for (const building of BUILDINGS) {
      const { at, turn } = SITES[building.id]!;
      const y = groundY(at.x, at.z);
      const parts = new Map<string, Group>();
      for (const piece of building.pieces) {
        const group = mergeStill([stand(houses, `${building.id}-${piece}`, 0, 0, 0)], shared);
        group.position.set(at.x, y, at.z);
        group.rotation.y = turn;
        group.visible = false;
        this.scene.add(group);
        parts.set(piece, group);
      }
      this.sites.set(building.id, parts);
      // What the storm has left: fallen beams, a barrel and a crate.
      const leftover = (name: string, x: number, z: number, size: number, fallen: [number, number, number], up = 0) => {
        const thing = stand(village, name, at.x + x, y + up, at.z + z, 0, size);
        thing.rotation.set(...fallen);
        return thing;
      };
      const heap = mergeStill([
        leftover('crate', 1.1, 0.7, 0.8, [0, 0.5, 0]), leftover('barrel', -1, 0.2, 0.8, [0, 0.4, 0]), leftover('fence', 0.1, -0.6, 1.1, [1.25, 0.4, 0.1], 0.16),
        leftover('fence', -0.4, 1.1, 1, [1.45, -0.6, -0.1], 0.16), leftover('sign', 0.4, -0.2, 1, [0.2, 0.9, 1.35], 0.16),
      ], shared);
      this.scene.add(heap);
      this.rubble.set(building.id, heap);
    }
    for (const [name, material] of shared) {
      material.envMapIntensity = 0.95;
      if (name.startsWith('glow')) this.glows.push(material);
    }
  }

  /** Beams of evening light between the trees. */
  private light(): void {
    const material = new ShaderMaterial({
      uniforms: { time: wind.time },
      vertexShader: 'varying vec2 vUv; varying float vFar; void main() { vUv = uv; vec4 p = modelViewMatrix * vec4(position, 1.0); vFar = -p.z; gl_Position = projectionMatrix * p; }',
      fragmentShader: `uniform float time; varying vec2 vUv; varying float vFar;
        void main() {
          float across = sin(vUv.x * 9.0 + sin(time * 0.10) * 1.2) * 0.5 + sin(vUv.x * 23.0 - time * 0.07) * 0.3 + 0.5;
          float a = across * smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x) * smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
          gl_FragColor = vec4(vec3(1.0, 0.78, 0.46), max(0.0, a) * 0.17 * smoothstep(2.5, 7.0, vFar));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    });
    const spots: [number, number][] = [[-5.5, -11], [3.5, -17], ...QUEST.map(({ at }, i): [number, number] => [roadX(-at) + (i % 2 ? -3.5 : 3.2), -at - 8])];
    for (const [x, z] of spots) {
      const beam = new Mesh(new PlaneGeometry(5, 11), material);
      beam.position.set(x, 3.6, z);
      beam.rotation.set(0, 0.25, -0.75);
      beam.renderOrder = 6;
      this.shafts.push(beam);
      this.scene.add(beam);
    }
  }

  /** Shows what has been built. Windows and lanterns shine brighter with every finished house. */
  show(village: VillageState): void {
    for (const [id, parts] of this.sites) {
      for (const [piece, group] of parts) group.visible = village.built.includes(`${id}-${piece}`);
      this.rubble.get(id)!.visible = !village.built.some((b) => b.startsWith(id));
    }
    const done = BUILDINGS.filter((b) => isBuilt(village, b.id)).length;
    this.lamp.intensity = 9 + done * 7;
    for (const m of this.glows) m.emissiveIntensity = 1.1 + done * 0.5;
  }

  setQuality(quality: QualitySettings): void {
    for (const g of this.grass) g.density(quality.plants);
    for (const s of this.shafts) s.visible = quality.level !== 'low';
    const { level } = quality;
    this.meadows = level === 'high' ? 24 : 12;
    this.forest.reach = level === 'high' ? { near: 15, far: 95 } : level === 'medium' ? { near: 9, far: 70 } : { near: 3, far: 48 };
  }

  update(dt: number, focus: Vector3, hero: Vector3, particles: Particles): void {
    this.t += dt;
    wind.time.value = this.t;
    this.backdrop.follow(focus);
    this.horizon.position.set(focus.x, 0, focus.z);
    for (const g of this.grass) {
      g.press.value = [hero.x, hero.z, 1];
      g.mesh.visible = Math.abs(g.middle - focus.z) < this.meadows;
    }
    this.forest.update(focus);
    this.village.visible = focus.z > -40;
    this.lamp.position.set(roadX(focus.z) - 1.7, 1.75, focus.z - 3.4);
    this.dust += dt;
    if (this.dust < 0.12) return;
    // Fireflies and a few falling leaves.
    this.dust = 0;
    const at = new Vector3(focus.x + (Math.random() - 0.5) * 12, 0.4 + Math.random() * 2.6, focus.z - 1 - Math.random() * 10);
    particles.burst({ at, count: 1, colour: ['#ffd98a', '#ffe9b8', '#d8ff9a'], size: 0.055, grow: 1, life: 4, speed: 0.18, drag: 0.1, swirl: 0.5, alpha: 0.9 });
    if (Math.random() > 0.3) return;
    particles.burst({
      at: at.setY(3.5 + Math.random()), count: 1, sprite: 'leaf', light: false, colour: ['#d9762f', '#e0a040', '#a8b557'], size: 0.13, grow: 1, life: 5.5, speed: 0.2,
      push: new Vector3(0.5, -0.3, 0.2), gravity: 0.12, drag: 0.3, spin: 2, swirl: 1.3,
    });
  }

  /** One plant or stone, for things that a game puts somewhere itself. */
  nature(name: string): Object3D {
    const holder = new Group();
    holder.add(this.plants.scene.getObjectByName(name)!.clone());
    return holder;
  }

  /** A see-through copy that shows where a piece belongs. */
  ghost(id: string, piece: string): Group {
    const material = new MeshBasicMaterial({ color: '#ffd98a', transparent: true, opacity: 0.25, depthWrite: false, blending: AdditiveBlending, fog: false });
    const copy = this.sites.get(id)!.get(piece)!.clone();
    copy.visible = true;
    copy.traverse((o) => {
      const mesh = o as Mesh;
      if (mesh.isMesh) Object.assign(mesh, { material, castShadow: false, receiveShadow: false, renderOrder: 9 });
    });
    return copy;
  }
}
