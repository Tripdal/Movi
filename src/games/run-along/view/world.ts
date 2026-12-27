import { Group, type Mesh, type MeshStandardMaterial, type Object3D, type Scene, Vector3, type WebGLRenderer } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { Assets } from '../../../engine/assets';
import { Forest } from '../../../engine/forest';
import type { Particles } from '../../../engine/fx/particles';
import { Grass } from '../../../engine/grass';
import { createGround, createHorizon } from '../../../engine/ground';
import { Backdrop, SUNNY, wind } from '../../../engine/look';
import { mergeStill } from '../../../engine/merge';
import type { QualitySettings } from '../../../engine/quality';
import { seeded, type Spot } from '../../../engine/scatter';

/** The land goes round: after this many metres everything repeats and the hero is moved back without anybody noticing. */
export const LOOP = 240;
/** Metres of land that are repeated behind the end, so the way ahead never stops. */
const AHEAD = 125;
/** Metres between two lanes. */
export const LANE = 1.2;

const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const TURN = (2 * Math.PI) / LOOP;
/** Soft waves that fit into the loop. `f` = how often per loop. */
const wave = (x: number, z: number, f = 5) => Math.sin(x * 0.19 + z * TURN * f) * 0.5 + Math.sin(x * 0.08 - z * TURN * (f + 2) + 2) * 0.5;

/** The path runs towards negative z, winds gently and goes up and down a little. */
export const roadX = (z: number): number => 1.9 * Math.sin(z * TURN * 3) + 0.8 * Math.sin(z * TURN * 5 + 1);
const roadY = (z: number): number => 0.75 * Math.sin(z * TURN * 4 + 0.6);
export const groundY = (x: number, z: number): number => {
  const off = Math.abs(x - roadX(z));
  return roadY(z) * smooth(40, 6, off) + smooth(4.5, 26, off) * (1.5 + 2.4 * wave(x, z)) + 0.05 * wave(x * 5, z, 40) * smooth(2.6, 4, off) - 0.06 * smooth(3, 2, off);
};
const HALF = 2.35;
const pathShare = (x: number, z: number) => smooth(HALF + 0.55, HALF - 0.35, Math.abs(x - roadX(z)) + 0.16 * wave(x * 7, z, 60));

/** Which countryside is where: a share of 0 to 1 along the loop. */
const near = (z: number, at: number, wide: number) => {
  const d = Math.abs((((-z - at) % LOOP) + LOOP * 1.5) % LOOP - LOOP / 2);
  return smooth(wide, wide * 0.5, d);
};
const FIELDS = 45;
const ORCHARD = 125;
const HAMLET = 200;

export class World {
  private readonly forest = new Forest();
  private readonly grass: Grass[] = [];
  private readonly horizon: Group;
  private readonly sails: Object3D[] = [];
  private readonly balloons: { group: Group; home: Vector3; phase: number }[] = [];
  private readonly houses: Group[] = [];
  private meadows = 20;
  /** Metres up to which houses are drawn. */
  private view = 140;
  private t = 0;
  private drift = 0;

  private constructor(private readonly scene: Scene, readonly backdrop: Backdrop) {
    this.horizon = createHorizon([
      { distance: 168, height: 30, colour: '#9fd0e6', foot: '#cdeaf3' },
      { distance: 140, height: 19, colour: '#8fcbb8', foot: '#c4e8d9' },
      { distance: 116, height: 11, colour: '#79bd8a', foot: '#a9dba8', trees: true },
    ], 8);
    scene.add(this.horizon);
  }

  static async create(scene: Scene, renderer: WebGLRenderer, assets: Assets, quality: QualitySettings): Promise<World> {
    const surfaces = Promise.all(['meadow', 'meadow_n', 'sand', 'sand_n', 'grass'].map((name) => assets.texture(name)));
    const [backdrop, nature, sunny, maps] = await Promise.all([Backdrop.create(scene, renderer, SUNNY), assets.model('nature'), assets.model('sunny'), surfaces]);
    const world = new World(scene, backdrop);
    scene.add(createGround({
      area: { x: [-48, 48], z: [-LOOP - AHEAD - 11, 24] }, height: groundY, path: pathShare,
      wild: (x, z) => 0.55 * smooth(9, 22, Math.abs(x - roadX(z))) * (0.5 + 0.6 * wave(x * 2, z, 11)),
      maps: { base: maps[0]!, baseNormal: maps[1]!, path: maps[2]!, pathNormal: maps[3]!, wild: maps[4]! },
      scale: { base: 3.2, path: 4.8, wild: 3 }, tint: '#fffdf4',
    }));
    world.plant(nature, sunny);
    world.build(sunny);
    world.setQuality(quality);
    return world;
  }

  private plant(nature: GLTF, sunny: GLTF): void {
    const random = seeded(23);
    const lists: Record<string, Spot[]> = {};
    /** Everything exists once, and again wherever the eye can reach over the end of the loop. */
    const put = (part: string, x: number, z: number, size = 1, sink = 0.03, turn = random() * 6.28) => {
      const spot = { x, y: groundY(x, z) - sink * size, size, turn };
      const list = (lists[part] ??= []);
      list.push({ ...spot, z });
      if (z > -AHEAD) list.push({ ...spot, z: z - LOOP });
      if (z < -LOOP + 16) list.push({ ...spot, z: z + LOOP });
    };
    const taken: [number, number, number][] = BUILDINGS.map(({ x, z, room }) => [x, z, room]);
    const free = (x: number, z: number, r: number) => taken.every(([a, b, c]) => Math.hypot(a - x, b - z) > r + c);

    // Fences keep the fields apart from the path. They make the speed visible.
    for (let z = -2; z > -LOOP; z -= 2.15) {
      for (const side of [-1, 1]) {
        const share = Math.sin(z * TURN * 9 + side) + 0.35;
        if (share < 0 || (near(z, HAMLET, 26) > 0.5 && side > 0)) continue;
        const x = roadX(z) + side * 3.75;
        put('picket', x, z, 1, 0.02, Math.PI / 2 + Math.atan2(roadX(z - 1) - roadX(z + 1), 2));
        taken.push([x, z, 0.5]);
      }
    }
    // Rows of sunflowers.
    for (let z = -FIELDS + 38; z > -FIELDS - 38; z -= 1.5) {
      for (const side of [-1, 1]) {
        for (let row = 0; row < 3; row++) {
          if (random() < 0.2 || near(z, FIELDS, 40) < 0.4) continue;
          const at = -z % LOOP;
          put('sunflower', roadX(z) + side * (5.3 + row * 1.7) + (random() - 0.5) * 0.4, -at + (row % 2) * 0.7, 0.85 + random() * 0.35, 0, (random() - 0.5) * 0.9);
        }
      }
    }
    // An orchard in blossom, planted in lines. Everywhere else trees stand as they like.
    for (let z = -ORCHARD + 36; z > -ORCHARD - 36; z -= 6.2) {
      for (const side of [-1, 1]) for (const row of [0, 1]) {
        const x = roadX(z) + side * (6.4 + row * 5.8);
        put('puff-c', x, z - row * 3, 0.95 + random() * 0.25);
        taken.push([x, z - row * 3, 1.6]);
      }
    }
    for (let i = 0; i < 900; i++) {
      const z = -random() * LOOP;
      const off = 6.5 + random() ** 1.2 * 32;
      const x = roadX(z) + (random() < 0.5 ? -1 : 1) * off;
      if (!free(x, z, 1.9) || (off < 15 && near(z, FIELDS, 44) > 0.2) || random() < 0.45) continue;
      put(random() < 0.62 ? 'puff-a' : 'puff-b', x, z, 0.85 + random() * 0.55);
      taken.push([x, z, 1.9]);
    }
    for (let i = 0; i < 34; i++) {
      const z = -random() * LOOP;
      const x = roadX(z) + (random() < 0.5 ? -1 : 1) * (5.2 + random() * 9);
      if (!free(x, z, 1) || near(z, FIELDS, 40) > 0.3) continue;
      put('hay', x, z, 0.95 + random() * 0.3);
      taken.push([x, z, 0.9]);
    }
    const small = ['bush-a', 'rock-a', 'bush-a', 'rock-c', 'mushroom', 'bush-a'];
    for (let i = 0; i < 260; i++) {
      const z = -random() * LOOP;
      const x = roadX(z) + (random() < 0.5 ? -1 : 1) * (4.4 + random() ** 1.5 * 10);
      if (!free(x, z, 0.4)) continue;
      const part = small[Math.floor(random() * small.length)]!;
      put(part, x, z, part === 'mushroom' ? 1.1 + random() : 0.55 + random() * 0.6, part.startsWith('rock') ? 0.12 : 0.03);
      if (part !== 'mushroom') taken.push([x, z, 0.5]);
    }
    for (let i = 0; i < 620; i++) {
      const middle = -Math.floor(random() * 110) * (LOOP / 110);
      const family = seeded(Math.round(-middle * 10) + 77);
      const x = roadX(middle) + (family() < 0.5 ? -1 : 1) * (2.9 + family() * 3.2) + (random() - 0.5) * 1.8;
      const z = middle - random() * 1.8;
      if (pathShare(x, z) > 0.1) continue;
      put(['flowers-a', 'flowers-b', 'flowers-c'][Math.floor(family() * 3)]!, x, z, 1 + random() * 0.6, 0);
    }
    for (const [part, spots] of Object.entries(lists)) {
      const own = /^(puff|sunflower|hay|picket)/.test(part);
      this.forest.add(own ? sunny : nature, part, spots, part.startsWith('puff') ? `${part}-far` : undefined);
    }
    this.scene.add(...this.forest.build((name) => !name.startsWith('petals') && !name.startsWith('small')));

    const long = 24;
    for (let i = -1; i < (LOOP + AHEAD) / long - 1; i++) {
      const grass = new Grass({
        count: 5200, seed: 40 + ((i + LOOP / long) % (LOOP / long)), height: groundY, area: { x: [-9, 9], z: [-(i + 1) * long, -i * long] }, blade: 0.2, bend: roadX,
        grows: (x, z, r) => {
          if (pathShare(x, z) > 0.2) return false;
          const tall = smooth(2.4, 6, Math.abs(x - roadX(z))) * 0.55 + 0.6 + 0.25 * wave(x * 6, z, 45);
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
    const stand = (name: string, x: number, y: number, z: number, turn = 0, size = 1) => {
      const part = sunny.scene.getObjectByName(name);
      if (!part) throw new Error(`The model has no part called ${name}.`);
      const holder = new Group();
      holder.add(part.clone());
      holder.position.set(x, y, z);
      holder.rotation.y = turn;
      holder.scale.setScalar(size);
      return holder;
    };
    for (const { part, x, z, turn, size } of BUILDINGS) {
      for (const shift of z > -AHEAD ? [0, -LOOP] : [0]) {
        const y = groundY(x, z) - 0.15;
        const still = mergeStill([stand(part, 0, 0, 0)], shared);
        const holder = new Group();
        holder.add(still);
        if (part === 'windmill') {
          const sails = mergeStill([stand('windmill-sails', 0, 0, 0)], shared);
          sails.position.set(0, 6.15, 1.9);
          this.sails.push(sails);
          holder.add(sails);
        }
        holder.position.set(x, y, z + shift);
        holder.rotation.y = turn;
        holder.scale.setScalar(size);
        this.scene.add(holder);
        this.houses.push(holder);
      }
    }
    for (const [x, y, z, size, colour] of [[-21, 8.5, -58, 0.95, '#ffffff'], [27, 11, -78, 1.1, '#8fd8ff'], [7, 17, -104, 1.1, '#ffe48a']] as const) {
      const group = mergeStill([stand('balloon', 0, 0, 0, x, size)], shared);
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
    this.meadows = level === 'high' ? 40 : level === 'medium' ? 28 : 18;
    this.forest.reach = level === 'high' ? { near: 17, far: 100, small: 62 } : level === 'medium' ? { near: 10, far: 85, small: 46 } : { near: 3, far: 56, small: 26 };
    this.view = level === 'low' ? 72 : 140;
    this.backdrop.shadowRange(level === 'low' ? 8 : 12);
  }

  update(dt: number, focus: Vector3, hero: Vector3, particles: Particles, speed: number): void {
    this.t += dt;
    wind.time.value = this.t;
    this.backdrop.follow(focus);
    this.horizon.position.set(focus.x * 0.6, 0, focus.z);
    for (const g of this.grass) {
      g.press.value = [hero.x, hero.z, 1];
      g.mesh.visible = Math.abs(g.middle - focus.z + 6) < this.meadows;
    }
    this.forest.update(focus);
    for (const h of this.houses) h.visible = Math.abs(h.position.z - focus.z) < this.view;
    for (const s of this.sails) s.rotation.z += dt * 0.55;
    // Balloons travel with the hero, much slower than the land, like everything that is far away.
    for (const { group, home, phase } of this.balloons) {
      group.position.set(home.x + focus.x * 0.6 + Math.sin(this.t * 0.07 + phase) * 4, home.y + Math.sin(this.t * 0.4 + phase) * 0.8, focus.z + home.z);
      group.rotation.y = Math.sin(this.t * 0.1 + phase) * 0.5;
    }
    this.drift += dt * (0.6 + speed * 0.12);
    if (this.drift < 0.14) return;
    this.drift = 0;
    const at = new Vector3(focus.x + (Math.random() - 0.5) * 13, groundY(focus.x, focus.z) + 0.6 + Math.random() * 2.6, focus.z - 2 - Math.random() * 14);
    const blossom = near(focus.z, ORCHARD, 44);
    if (Math.random() < 0.15 + blossom * 0.85) {
      particles.burst({ at: at.setY(at.y + 1.2), count: 1 + Math.round(blossom * 2), sprite: 'leaf', light: false, colour: blossom > 0.2 ? ['#ffc3d4', '#ffe3ea', '#ff9dba'] : ['#cfe88a', '#fff3a8'], size: 0.11, grow: 1, life: 4, speed: 0.3, push: new Vector3(0.7, -0.35, 0.3), gravity: 0.12, drag: 0.3, spin: 2.4, swirl: 1.2 });
    } else particles.burst({ at, count: 1, sprite: 'dust', light: false, colour: '#fffbe6', size: 0.07, grow: 1, life: 3.5, speed: 0.15, push: new Vector3(0.3, 0.1, 0), drag: 0.1, swirl: 0.5, alpha: 0.85 });
  }
}

const BUILDINGS: { part: 'windmill' | 'cottage'; x: number; z: number; turn: number; size: number; room: number }[] = [
  { part: 'windmill', x: -15.5, z: -82, turn: 0.45, size: 1.35, room: 5 },
  { part: 'cottage', x: 9.8, z: -HAMLET + 10, turn: -0.5, size: 1.15, room: 3.6 },
  { part: 'cottage', x: -9.5, z: -HAMLET - 8, turn: 0.62, size: 1.05, room: 3.4 },
  { part: 'windmill', x: 19, z: -HAMLET - 26, turn: -0.5, size: 1.2, room: 4.5 },
];
