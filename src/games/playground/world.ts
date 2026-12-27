import { Group, type Mesh, type MeshStandardMaterial, type Object3D, type Scene, Vector3, type WebGLRenderer } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { Assets } from '../../engine/assets';
import { Forest } from '../../engine/forest';
import type { Particles } from '../../engine/fx/particles';
import { Grass } from '../../engine/grass';
import { createGround, createHorizon } from '../../engine/ground';
import { Backdrop, SUNNY, wind } from '../../engine/look';
import { mergeStill } from '../../engine/merge';
import type { QualitySettings } from '../../engine/quality';
import { seeded, type Spot } from '../../engine/scatter';

const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const wave = (x: number, z: number) => Math.sin(x * 0.31 + z * 0.17) * 0.5 + Math.sin(x * 0.13 - z * 0.29 + 2) * 0.5;

/** A flat round place in the middle, soft hills around it. */
const groundY = (x: number, z: number): number => {
  const r = Math.hypot(x, z);
  return smooth(5, 24, r) * (0.9 + 1.5 * wave(x, z)) + 0.04 * wave(x * 5, z * 5) * smooth(3, 5, r);
};
/** A sandy circle to play on, and a path that leads from it to the cottage. */
const pathX = (z: number) => 1.6 * Math.sin(z * 0.2) - z * 0.16;
const sand = (x: number, z: number): number => {
  const ragged = 0.22 * wave(x * 6, z * 6);
  const circle = smooth(3.7, 2.9, Math.hypot(x, z * 1.35) + ragged);
  const way = z < 0 && z > -21 ? smooth(1.35, 0.8, Math.abs(x - pathX(z)) + ragged) : 0;
  return Math.max(circle, way);
};

const HOUSES = [
  { part: 'cottage', x: 4.6, z: -22, turn: -0.35, size: 1.2, room: 4 },
  { part: 'windmill', x: -10.5, z: -27, turn: 0.4, size: 1.3, room: 5 },
] as const;

/** The village green on a sunny morning. */
export class World {
  private readonly forest = new Forest();
  private readonly grass: Grass[] = [];
  private readonly sails: Object3D[] = [];
  private readonly balloons: { group: Group; home: Vector3; phase: number }[] = [];
  private t = 0;
  private drift = 0;

  private constructor(private readonly scene: Scene, readonly backdrop: Backdrop) {}

  static async create(scene: Scene, renderer: WebGLRenderer, assets: Assets, quality: QualitySettings): Promise<World> {
    const surfaces = Promise.all(['meadow', 'meadow_n', 'sand', 'sand_n', 'grass'].map((name) => assets.texture(name)));
    const [backdrop, nature, sunny, maps] = await Promise.all([Backdrop.create(scene, renderer, SUNNY), assets.model('nature'), assets.model('sunny'), surfaces]);
    const world = new World(scene, backdrop);
    scene.add(
      createHorizon([
        { distance: 168, height: 30, colour: '#9fd0e6', foot: '#cdeaf3' },
        { distance: 140, height: 19, colour: '#8fcbb8', foot: '#c4e8d9' },
        { distance: 116, height: 11, colour: '#79bd8a', foot: '#a9dba8', trees: true },
      ], 5),
      createGround({
        area: { x: [-46, 46], z: [-72, 12] }, height: groundY, path: sand,
        wild: (x, z) => 0.5 * smooth(8, 20, Math.hypot(x, z)) * (0.5 + 0.6 * wave(x * 2, z * 2)),
        maps: { base: maps[0]!, baseNormal: maps[1]!, path: maps[2]!, pathNormal: maps[3]!, wild: maps[4]! },
        scale: { base: 3.2, path: 4.8, wild: 3 }, tint: '#fffdf4',
      }),
    );
    world.plant(nature, sunny);
    world.build(sunny);
    world.setQuality(quality);
    return world;
  }

  private plant(nature: GLTF, sunny: GLTF): void {
    const random = seeded(12);
    const lists: Record<string, Spot[]> = {};
    const put = (part: string, x: number, z: number, size = 1, sink = 0.03, turn = random() * 6.28) =>
      (lists[part] ??= []).push({ x, y: groundY(x, z) - sink * size, z, size, turn });
    const taken: [number, number, number][] = HOUSES.map(({ x, z, room }) => [x, z, room]);
    const free = (x: number, z: number, r: number) => sand(x, z) < 0.05 && taken.every(([a, b, c]) => Math.hypot(a - x, b - z) > r + c);
    const own = (part: string, x: number, z: number, r: number, size = 1, turn?: number) => {
      put(part, x, z, size, 0.03, turn);
      taken.push([x, z, r]);
    };

    // The frame of the picture: placed by hand, so the hero always stands in front of something calm.
    own('puff-c', -8.4, -10.5, 2, 1.15);
    own('puff-a', 9.6, -12, 2, 1.25);
    own('puff-b', -12.5, -16, 2.2, 1.3);
    own('puff-c', 13.5, -17.5, 2.2, 1.3);
    own('hay', -4.2, -8.2, 1.2, 1.05, 1.9);
    own('hay', 5.4, -10.6, 1.2, 1.1, 1.9);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 7; i++) {
        const angle = side * (0.42 + i * 0.2);
        const x = Math.sin(angle) * 6.6;
        const z = -Math.cos(angle) * 5.6 + 0.6;
        if (taken.some(([a, b, c]) => c > 1 && Math.hypot(a - x, b - z) < 1.1)) continue;
        own('picket', x, z, 0.6, 1, -angle);
      }
      for (let i = 0; i < 26; i++) {
        const x = side * (4.6 + random() * 5.4);
        const z = -3.6 - random() * 3.4;
        if (free(x, z, 0.12)) own('sunflower', x, z, 0.3, 0.7 + random() * 0.3, (random() - 0.5) * 0.7);
      }
    }
    for (let i = 0; i < 420; i++) {
      const x = (random() - 0.5) * 84;
      const z = -9 - random() ** 0.8 * 60;
      if (Math.abs(x) < 4 + -z * 0.12 || !free(x, z, 2.1)) continue;
      own(random() < 0.25 ? 'puff-c' : random() < 0.6 ? 'puff-a' : 'puff-b', x, z, 2, 0.9 + random() * 0.5);
    }
    const small = ['bush-a', 'rock-a', 'bush-a', 'rock-c', 'mushroom'];
    for (let i = 0; i < 110; i++) {
      const x = (random() - 0.5) * 26;
      const z = 1 - random() * 24;
      const part = small[Math.floor(random() * small.length)]!;
      if (Math.hypot(x, z) < 4.4 || !free(x, z, 0.35)) continue;
      put(part, x, z, 0.5 + random() * 0.6, part.startsWith('rock') ? 0.12 : 0.03);
      taken.push([x, z, 0.4]);
    }
    for (let i = 0; i < 300; i++) {
      const family = seeded(Math.floor(i / 7) + 70);
      const angle = family() * Math.PI * 2;
      const r = 4 + family() * 9;
      const x = Math.sin(angle) * r + (random() - 0.5) * 1.7;
      const z = Math.cos(angle) * r * 0.85 - 1 + (random() - 0.5) * 1.7;
      if (z < 3.5 && sand(x, z) < 0.05) put(['flowers-a', 'flowers-b', 'flowers-c'][Math.floor(family() * 3)]!, x, z, 1 + random() * 0.6, 0);
    }
    for (const [part, spots] of Object.entries(lists)) {
      const source = /^(puff|sunflower|hay|picket)/.test(part) ? sunny : nature;
      this.forest.add(source, part, spots, part.startsWith('puff') ? `${part}-far` : undefined);
    }
    this.scene.add(...this.forest.build((name) => !name.startsWith('petals') && !name.startsWith('small')));

    for (const [from, to, half, count] of [[-9, 3.5, 10, 9500], [-24, -9, 15, 7000]] as const) {
      const grass = new Grass({
        count, seed: 40 - from, height: groundY, area: { x: [-half, half], z: [from, to] }, blade: 0.2,
        grows: (x, z, r) => {
          if (sand(x, z) > 0.2) return false;
          const tall = smooth(3, 7, Math.hypot(x, z)) * 0.55 + 0.6 + 0.25 * wave(x * 6, z * 6);
          return r() < 0.3 + tall * 0.6 && tall * (0.75 + r() * 0.5);
        },
        root: '#4f9040', tip: ['#86c64c', '#c6e070'],
      });
      this.grass.push(grass);
      this.scene.add(grass.mesh);
    }
  }

  private build(sunny: GLTF): void {
    const shared = new Map<string, MeshStandardMaterial>();
    const still = (name: string) => {
      const part = sunny.scene.getObjectByName(name);
      if (!part) throw new Error(`The model has no part called ${name}.`);
      const holder = new Group();
      holder.add(part.clone());
      return mergeStill([holder], shared);
    };
    for (const { part, x, z, turn, size } of HOUSES) {
      const holder = new Group();
      holder.add(still(part));
      if (part === 'windmill') {
        const sails = still('windmill-sails');
        sails.position.set(0, 6.15, 1.9);
        this.sails.push(sails);
        holder.add(sails);
      }
      holder.position.set(x, groundY(x, z) - 0.15, z);
      holder.rotation.y = turn;
      holder.scale.setScalar(size);
      this.scene.add(holder);
    }
    for (const [x, y, z, colour] of [[-15, 11.5, -46, '#ffffff'], [14, 14, -60, '#8fd8ff'], [27, 9, -52, '#ffe48a']] as const) {
      const group = still('balloon');
      for (const m of group.children as Mesh[]) {
        m.castShadow = false;
        if (!m.name.startsWith('stripes')) continue;
        m.material = (m.material as MeshStandardMaterial).clone();
        (m.material as MeshStandardMaterial).color.set(colour);
      }
      this.scene.add(group);
      this.balloons.push({ group, home: new Vector3(x, y, z), phase: x });
    }
    for (const material of shared.values()) material.envMapIntensity = 0.95;
  }

  setQuality(quality: QualitySettings): void {
    for (const g of this.grass) g.density(quality.plants);
    const { level } = quality;
    this.forest.reach = level === 'high' ? { near: 18, far: 100, small: 62 } : level === 'medium' ? { near: 12, far: 85, small: 46 } : { near: 5, far: 62, small: 24 };
    this.backdrop.shadowRange(level === 'low' ? 8 : 11);
  }

  update(dt: number, hero: Vector3, camera: Vector3, particles: Particles): void {
    this.t += dt;
    wind.time.value = this.t;
    this.backdrop.follow(new Vector3());
    for (const g of this.grass) g.press.value = [hero.x, hero.z, 1];
    this.forest.update(camera);
    for (const s of this.sails) s.rotation.z += dt * 0.55;
    for (const { group, home, phase } of this.balloons) {
      group.position.set(home.x + Math.sin(this.t * 0.07 + phase) * 4, home.y + Math.sin(this.t * 0.4 + phase) * 0.8, home.z);
      group.rotation.y = Math.sin(this.t * 0.1 + phase) * 0.5;
    }
    this.drift += dt;
    if (this.drift < 0.3) return;
    this.drift = 0;
    const at = new Vector3((Math.random() - 0.5) * 12, 0.8 + Math.random() * 3, 1 - Math.random() * 9);
    if (Math.random() < 0.5) particles.burst({ at, count: 1, sprite: 'leaf', light: false, colour: ['#ffc3d4', '#ffe3ea', '#ff9dba'], size: 0.1, grow: 1, life: 4, speed: 0.3, push: new Vector3(0.7, -0.35, 0.2), gravity: 0.12, drag: 0.3, spin: 2.4, swirl: 1.2 });
    else particles.burst({ at, count: 1, sprite: 'dust', light: false, colour: '#fffbe6', size: 0.07, grow: 1, life: 3.5, speed: 0.15, push: new Vector3(0.3, 0.1, 0), drag: 0.1, swirl: 0.5, alpha: 0.85 });
  }
}
