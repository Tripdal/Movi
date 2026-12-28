import { Box3, Group, PointLight, Vector3, type MeshStandardMaterial, type Object3D, type Scene, type WebGLRenderer } from 'three';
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

const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const wave = (x: number, z: number) => Math.sin(x * 0.21 + z * 0.13) * 0.5 + Math.sin(x * 0.09 - z * 0.17 + 2) * 0.5;
const roadX = (z: number) => 0.3 + 1.1 * Math.sin((-z - 2) * 0.32) * smooth(1, 5, -z);
/** The garden is flat. Hills begin behind the fence. */
const groundY = (x: number, z: number) => smooth(9.5, 24, Math.hypot(x, z + 2)) * (2.2 + 1.6 * wave(x, z)) - 0.03 * smooth(1.8, 1.2, Math.hypot(x, z));
const patio = (x: number, z: number) => smooth(1.75, 1.45, Math.hypot(x * 0.82, z + 0.15) + 0.16 * wave(x * 11, z * 11));
const pathShare = (x: number, z: number) => Math.max(patio(x, z), z < 0 ? smooth(0.85, 0.45, Math.abs(x - roadX(z)) + 0.16 * wave(x * 9, z * 8)) : 0);

/** Places to hide behind, and how high a pet has to stretch to look over the top. */
export const HIDING: readonly { at: Vector3; over: number }[] = [
  { at: new Vector3(-1.15, 0, -1.55), over: 0.42 }, { at: new Vector3(0.05, 0, -2.5), over: 0.5 }, { at: new Vector3(1.15, 0, -1.6), over: 0.42 },
];

/** The cottage garden: the same valley, houses and evening light as in Emberwick. */
export class World {
  readonly hideouts: Group[] = [];
  private readonly forest = new Forest();
  private readonly grass: Grass[] = [];
  private readonly lamp = new PointLight('#ffb45e', 7, 7, 1.6);
  /** A soft light in front of the pets, like a reflector in a film. It lifts them off the background. */
  private readonly fill = new PointLight('#ffe9cf', 2.6, 5, 1.4);
  private readonly wobble = [0, 0, 0];
  private t = 0;
  private dust = 0;

  private constructor(private readonly scene: Scene, readonly backdrop: Backdrop) {}

  static async create(scene: Scene, renderer: WebGLRenderer, assets: Assets, quality: QualitySettings): Promise<World> {
    const surfaces = Promise.all(['grass', 'grass_n', 'cobble', 'cobble_n', 'forest'].map((name) => assets.texture(name)));
    const light = { ...EMBERWICK, sun: { ...EMBERWICK.sun, from: [-5.5, 5.2, 3.2] as [number, number, number] } };
    const [backdrop, nature, houses, village, maps] = await Promise.all([
      Backdrop.create(scene, renderer, light), assets.model('nature'), assets.model('houses'), assets.model('village'), surfaces,
    ]);
    backdrop.shadowRange(5);
    const world = new World(scene, backdrop);
    scene.add(createHorizon([
      { distance: 165, height: 34, colour: '#8590bb', foot: '#c9a7a0' },
      { distance: 135, height: 21, colour: '#6c7ba6', foot: '#bf9f9e' },
      { distance: 108, height: 13, colour: '#566a86', foot: '#a08f98', trees: true },
    ]));
    scene.add(createGround({
      area: { x: [-34, 34], z: [-52, 12] }, height: groundY, path: pathShare, wild: (x, z) => smooth(9, 15, Math.hypot(x, z + 2)) * 0.9,
      maps: { base: maps[0]!, baseNormal: maps[1]!, path: maps[2]!, pathNormal: maps[3]!, wild: maps[4]! }, scale: { base: 2.6, path: 1.75, wild: 3 }, tint: '#f4efe2',
    }));
    world.build(nature, houses, village);
    world.plant(nature);
    world.setQuality(quality);
    return world;
  }

  private build(nature: GLTF, houses: GLTF, village: GLTF): void {
    const shared = new Map<string, MeshStandardMaterial>();
    const stand = (source: GLTF, name: string, x: number, z: number, turn = 0, size = 1): Group => {
      const holder = new Group();
      holder.add(source.scene.getObjectByName(name)!.clone());
      holder.position.set(x, groundY(x, z), z);
      holder.rotation.y = turn;
      holder.scale.setScalar(size);
      return holder;
    };
    const still: Object3D[] = [];
    const put = (name: string, x: number, z: number, turn = 0, size = 1) => still.push(stand(village, name, x, z, turn, size));
    for (const piece of ['base', 'walls', 'frame', 'roofL', 'roofR', 'chimney']) {
      still.push(stand(houses, `houseA-${piece}`, -4.3, -6.6, 0.55, 1), stand(houses, `houseB-${piece}`, 5.4, -9.6, -0.5, 1));
    }
    put('gate', 0.35, -7.4, 0, 0.95);
    put('well', 3.5, -4.9, -0.4, 0.8);
    put('post', -2.55, -3.6, 0, 0.92);
    put('post', 2.9, -7.2, Math.PI, 0.92);
    for (const [x, z, turn] of [[2.6, -7.5, 0.04], [4.6, -7, -0.25], [6.3, -5.4, -1.0], [6.9, -3.2, -1.4], [-1.9, -7.7, -0.05], [-6.9, -3, 1.35], [-6.8, -0.9, 1.6]] as const) put('fence', x, z, turn);
    put('barrel', -2.75, -4.75, 0.4, 0.85);
    put('crate', 4.75, -3.7, 0.5, 0.8);
    put('crate', 5.3, -4.3, 0.9, 0.7);
    this.scene.add(mergeStill(still, shared));
    // The three hiding places move when something giggles behind them, so they stay separate.
    for (const [i, [source, name, size]] of ([[nature, 'bush-a', 0.62], [village, 'barrel', 0.7], [village, 'crate', 0.62]] as const).entries()) {
      const { at } = HIDING[i]!;
      const place = i === 0 ? new Group().add(stand(source, name, 0, 0, 0.6, 1)) : mergeStill([stand(source, name, 0, 0, 0.3, 1)], shared);
      const box = new Box3().setFromObject(place);
      place.scale.setScalar(size / (box.max.y - box.min.y));
      place.position.copy(at);
      place.traverse((o) => Object.assign(o, { castShadow: true, receiveShadow: true }));
      this.hideouts.push(place);
      this.scene.add(place);
    }
    this.lamp.position.set(-2.1, 1.6, -3.1);
    this.fill.position.set(0.9, 1.15, 2.1);
    this.scene.add(this.lamp, this.fill);
    for (const [name, material] of shared) {
      material.envMapIntensity = 0.95;
      if (name.startsWith('glow')) material.emissiveIntensity = 1.9;
    }
  }

  private plant(nature: GLTF): void {
    const random = seeded(23);
    const lists: Record<string, Spot[]> = {};
    const taken: [x: number, z: number, radius: number][] = [[-4.3, -6.6, 2.6], [5.4, -9.6, 2.8], [3.5, -4.9, 0.9], [-2.75, -4.75, 0.5], [4.9, -4, 0.8], ...HIDING.map(({ at }): [number, number, number] => [at.x, at.z, 0.42])];
    const free = (x: number, z: number, r: number) => taken.every(([a, b, c]) => Math.hypot(a - x, b - z) > r + c);
    const put = (part: string, x: number, z: number, size = 1, sink = 0.04) => (lists[part] ??= []).push({ x, z, y: groundY(x, z) - sink * size, size, turn: random() * 6.28 });
    for (const [part, x, z, size] of [['oak-a', -7.6, -8.6, 1.25], ['oak-c', 7.9, -6.4, 1.1], ['oak-b', 1.9, -13, 1.3], ['oak-b', -8.6, -3.2, 1.1], ['oak-a', 9.6, -11.5, 1.35], ['oak-c', -2.4, -12.4, 1.2]] as const) {
      put(part, x, z, size);
      taken.push([x, z, 1.5]);
    }
    for (let i = 0; i < 700; i++) {
      const [x, z] = [(random() - 0.5) * 62, -9 - random() ** 1.2 * 40];
      if (Math.hypot(x, z + 2) < 13.5 || Math.abs(x - roadX(z)) < 2.6 || !free(x, z, 1.7)) continue;
      put(random() < 0.25 ? 'oak-c' : random() < 0.55 ? 'oak-a' : 'oak-b', x, z, 1 + random() * 0.6);
      taken.push([x, z, 1.6]);
    }
    const small = ['bush-a', 'bush-b', 'rock-a', 'rock-b', 'mushroom', 'stump', 'bush-a'];
    for (let i = 0; i < 90; i++) {
      const [x, z] = [(random() - 0.5) * 20, -2.5 - random() * 14];
      if (Math.hypot(x, z) < 3.4 || pathShare(x, z) > 0.02 || Math.abs(x - roadX(z)) < 1.3 || !free(x, z, 0.5)) continue;
      const part = small[Math.floor(random() * small.length)]!;
      put(part, x, z, part === 'mushroom' ? 1.2 + random() : 0.5 + random() * 0.45, part.startsWith('rock') ? 0.12 : 0.03);
      taken.push([x, z, 0.5]);
    }
    // Flower beds: along the edge of the stones, at the houses and at the fence.
    const flowers = ['flowers-a', 'flowers-b', 'flowers-c'];
    for (let i = 0; i < 150; i++) {
      const kind = flowers[Math.floor(i / 9) % 3]!;
      const a = -0.25 - (Math.floor(i / 9) * 0.42 + random() * 0.34);
      const bed = i % 3;
      const [x, z] = bed === 0 ? [Math.cos(a) * (2.35 + random() * 0.7), Math.sin(a) * (1.9 + random() * 0.7)] : bed === 1 ? [-2 - random() * 3.2, -4.6 + random() * 0.7] : [-3 + random() * 9, -6.9 + random() * 0.5];
      if (pathShare(x, z) > 0.1 || HIDING.some(({ at }) => Math.hypot(at.x - x, at.z - z) < 0.5) || Math.abs(x) < 0.5) continue;
      put(kind, x, z, 0.75 + random() * 0.5, 0);
    }
    for (const [part, spots] of Object.entries(lists)) this.forest.add(nature, part, spots, part.startsWith('oak') ? `${part}-far` : undefined);
    this.scene.add(...this.forest.build((name) => !name.startsWith('petals') && !name.startsWith('small')));
    const grass = new Grass({
      count: 9000, seed: 5, height: groundY, area: { x: [-7, 7], z: [-9, 1.6] }, blade: 0.15, bend: () => 0,
      grows: (x, z, r) => {
        if (pathShare(x, z) > 0.2 || !free(x, z, -0.2)) return false;
        const tall = 0.62 + 0.3 * wave(x * 6, z * 6);
        return r() < 0.4 + tall * 0.6 && tall * (0.7 + r() * 0.5);
      },
      root: '#4d6130', tip: ['#93a94c', '#d2bd5f'],
    });
    this.grass.push(grass);
    this.scene.add(grass.mesh);
  }

  /** Something moves behind a hiding place. */
  rustle(i: number, amount = 1): void {
    this.wobble[i] = amount;
  }

  setQuality(quality: QualitySettings): void {
    for (const g of this.grass) g.density(quality.plants);
    const { level } = quality;
    this.forest.reach = level === 'high' ? { near: 15, far: 95 } : level === 'medium' ? { near: 9, far: 70 } : { near: 2, far: 30 };
  }

  update(dt: number, pet: Vector3, particles: Particles): void {
    this.t += dt;
    wind.time.value = this.t;
    this.backdrop.follow(new Vector3(0, 0, -1));
    this.forest.update(new Vector3(0, 0, 1));
    for (const g of this.grass) g.press.value = [pet.x, pet.z, 1];
    this.hideouts.forEach((place, i) => {
      this.wobble[i] = Math.max(0, this.wobble[i]! - dt * 1.6);
      const w = this.wobble[i]!;
      place.rotation.z = Math.sin(this.t * 27) * 0.07 * w;
      place.position.y = HIDING[i]!.at.y + Math.abs(Math.sin(this.t * 13)) * 0.03 * w;
    });
    this.dust += dt;
    if (this.dust < 0.2) return;
    this.dust = 0;
    const at = new Vector3((Math.random() - 0.5) * 7, 0.3 + Math.random() * 1.8, -0.8 - Math.random() * 5);
    particles.burst({ at, count: 1, colour: ['#ffd98a', '#ffe9b8', '#d8ff9a'], size: 0.04, grow: 1, life: 4, speed: 0.12, drag: 0.1, swirl: 0.4, alpha: 0.85 });
    if (Math.random() < 0.12) particles.burst({ at: at.setY(2.6), count: 1, sprite: 'leaf', light: false, colour: ['#d9762f', '#e0a040', '#a8b557'], size: 0.09, grow: 1, life: 6, speed: 0.15, push: new Vector3(0.35, -0.25, 0.1), gravity: 0.1, drag: 0.3, spin: 2, swirl: 1 });
  }
}
