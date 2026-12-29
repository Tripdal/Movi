import { Group, type Mesh, type MeshStandardMaterial, type Object3D, type Points, type Scene, Vector3, type WebGLRenderer } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { Assets } from '../../../engine/assets';
import { createCave } from '../../../engine/cave';
import { Forest } from '../../../engine/forest';
import type { Particles } from '../../../engine/fx/particles';
import { Grass } from '../../../engine/grass';
import { createGround, createHorizon } from '../../../engine/ground';
import { createLiquid } from '../../../engine/liquid';
import { Backdrop, wind } from '../../../engine/look';
import { mergeStill } from '../../../engine/merge';
import type { QualitySettings } from '../../../engine/quality';
import { seeded, type Spot } from '../../../engine/scatter';
import { createStars } from '../../../engine/stars';
import type { Far, Land } from './lands';
import { blossom, Hamlet, plantMeadow } from './meadow';
import { AHEAD, caveHigh, caveWide, LOOP, pathShare, roadTurn, roadX } from './terrain';

type Sources = Partial<Record<'land' | 'nature' | 'sunny', GLTF>>;
interface Planted {
  size?: number;
  sink?: number;
  turn?: number;
  /** Height above zero, for things that do not stand on the ground. */
  y?: number;
}
/** What a land needs to plant itself. */
export interface Planter {
  /** Everything exists once, and again wherever the eye can reach over the end of the loop. */
  put: (from: keyof Sources, part: string, x: number, z: number, how?: Planted) => void;
  take: (x: number, z: number, room: number) => void;
  free: (x: number, z: number, room: number) => boolean;
  random: () => number;
}

/** Everything that is drawn around the way. Which land it is stands in `lands.ts`. */
export class World {
  private readonly forest = new Forest();
  private readonly grass: Grass[] = [];
  private readonly horizon: Group;
  private readonly large: Object3D[] = [];
  private readonly far: { group: Group; far: Far }[] = [];
  private stars: Points | null = null;
  private hamlet: Hamlet | null = null;
  private meadows = 20;
  /** Metres up to which large things are drawn. */
  private view = 140;
  private t = 0;
  private drift = 0;

  private constructor(private readonly scene: Scene, readonly backdrop: Backdrop, readonly land: Land) {
    this.horizon = createHorizon(land.horizon, 8);
    scene.add(this.horizon);
  }

  static async create(scene: Scene, renderer: WebGLRenderer, assets: Assets, quality: QualitySettings, land: Land): Promise<World> {
    const g = land.ground;
    const names = [g.base, g.baseNormal, g.path, g.pathNormal, g.wild, ...(land.cave ? ['caverock', 'rock_n'] : [])];
    const model = (name: string, wanted: boolean) => (wanted ? assets.model(name) : undefined);
    const meadow = land.model === null;
    const [backdrop, nature, sunny, own, maps] = await Promise.all([
      Backdrop.create(scene, renderer, land.air), model('nature', meadow), model('sunny', meadow), model(land.model ?? '', !meadow), Promise.all(names.map((name) => assets.texture(name))),
    ]);
    const world = new World(scene, backdrop, land);
    const half = g.half ?? 48;
    const z: [number, number] = [-LOOP - AHEAD - 11, 24];
    scene.add(createGround({
      area: { x: [-half, half], z }, height: land.y, path: g.way ?? pathShare, wild: g.share,
      maps: { base: maps[0]!, baseNormal: maps[1]!, path: maps[2]!, pathNormal: maps[3]!, wild: maps[4]! },
      scale: g.scale, tint: g.tint, pathTint: g.pathTint, wildTint: g.wildTint, cliffs: g.cliffs, cells: g.cells, bend: g.bend ? roadX : undefined, anyBase: !meadow,
    }));
    if (land.liquid) scene.add(createLiquid({ ...land.liquid, floor: land.y, z, bend: roadX }));
    if (land.cave) scene.add(createCave({ bend: roadX, wide: caveWide, high: caveHigh, z, map: maps[5]!, normalMap: maps[6]!, tint: land.cave.tint }));
    if (land.stars) scene.add((world.stars = createStars(land.stars.count, land.stars.colours)));
    world.plant({ ...(own && { land: own }), ...(nature && { nature }), ...(sunny && { sunny }) });
    if (sunny) world.hamlet = new Hamlet(sunny.scene, (thing) => scene.add(thing), land.y);
    if (own) world.build(own);
    world.grow();
    world.setQuality(quality);
    return world;
  }

  /** Height of the ground. */
  y(x: number, z: number): number {
    return this.land.y(x, z);
  }

  private plant(sources: Sources): void {
    const { land } = this;
    const random = seeded(23);
    const lists = new Map<string, { from: keyof Sources; part: string; spots: Spot[] }>();
    // Squares of 8 metres, so that nobody has to compare everything with everything.
    const taken = new Map<string, [number, number, number][]>();
    const cell = (x: number, z: number) => `${Math.floor(x / 8)} ${Math.floor(z / 8)}`;
    const planter: Planter = {
      random,
      put: (from, part, x, z, { size = 1, sink = 0.03, turn = random() * 6.28, y } = {}) => {
        const spot = { x, y: y ?? land.y(x, z) - sink * size, size, turn };
        const key = `${from} ${part}`;
        if (!lists.has(key)) lists.set(key, { from, part, spots: [] });
        const { spots } = lists.get(key)!;
        spots.push({ ...spot, z });
        if (z > -AHEAD) spots.push({ ...spot, z: z - LOOP });
        if (z < -LOOP + 16) spots.push({ ...spot, z: z + LOOP });
      },
      take: (x, z, room) => {
        const key = cell(x, z);
        if (!taken.has(key)) taken.set(key, []);
        taken.get(key)!.push([x, z, room]);
      },
      free: (x, z, room) => {
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
          for (const [a, b, c] of taken.get(cell(x + i * 8, z + j * 8)) ?? []) if (Math.hypot(a - x, b - z) < room + c) return false;
        }
        return true;
      },
    };
    const { put, take, free } = planter;
    if (land.model === null) plantMeadow(planter);
    for (const { z, off, room = 3 } of land.stands) take(roadX(z) + off, z, room);
    for (const { part, from = 'land', every, off, size = 1, sides = [-1, 1], y, ok } of land.rows) {
      for (let i = 0; i < Math.round(LOOP / every); i++) {
        const z = -(i + 0.5) * every;
        for (const side of off === 0 ? [1] : sides) {
          if (ok && !ok(z, side)) continue;
          const x = roadX(z) + side * off;
          // The arm of a lamp or cane reaches over the path.
          put(from, part, x, z, { size, sink: 0, turn: roadTurn(z) + (side > 0 && off > 0 ? Math.PI : 0), y: y?.(z) });
          if (off > 0) take(x, z, 0.35);
        }
      }
    }
    for (const { parts, from = 'land', count, off: [a, b], close = 1, size: [small, big], room = 0, sink = 0.03, side, y, turn, ok } of land.scatter) {
      for (let i = 0; i < count; i++) {
        const z = -random() * LOOP;
        const s = side ?? (random() < 0.5 ? -1 : 1);
        const x = roadX(z) + s * (a + random() ** close * (b - a));
        const size = small + random() * (big - small);
        const part = parts[Math.floor(random() * parts.length)]!;
        if ((ok && !ok(x, z)) || (room > 0 && !free(x, z, room * size * 0.62))) continue;
        put(from, part, x, z, { size, sink, turn: turn === 'road' ? -s * (0.5 + random() * 0.6) : undefined, y: y?.(x, z, random) });
        if (room > 0) take(x, z, room * size * 0.62);
      }
    }
    for (const { from, part, spots } of lists.values()) {
      const source = sources[from]!;
      this.forest.add(source, part, spots, source.scene.getObjectByName(`${part}-far`) ? `${part}-far` : undefined);
    }
    const flat = /^(petals|small|glow)/;
    const meshes = this.forest.build((name) => !flat.test(name));
    for (const mesh of meshes) this.shine(mesh.material as MeshStandardMaterial);
    this.scene.add(...meshes);
  }

  private shine(material: MeshStandardMaterial): void {
    if (material.name.startsWith('glow') && this.land.shine) material.emissiveIntensity = this.land.shine;
  }

  private grow(): void {
    const { grass, y } = this.land;
    if (!grass) return;
    const long = 24;
    for (let i = -1; i < (LOOP + AHEAD) / long - 1; i++) {
      const tufts = new Grass({
        count: grass.count, seed: 40 + ((i + LOOP / long) % (LOOP / long)), height: y, area: { x: [-9, 9], z: [-(i + 1) * long, -i * long] }, blade: grass.blade, bend: roadX,
        grows: (x, z, r) => {
          if (pathShare(x, z) > 0.2) return false;
          const tall = grass.tall(x, z);
          return tall > 0.05 && r() < 0.3 + tall * 0.6 && tall * (0.75 + r() * 0.5);
        },
        root: grass.root, tip: grass.tip,
      });
      this.grass.push(tufts);
      this.scene.add(tufts.mesh);
    }
  }

  /** Large single things. */
  private build(own: GLTF): void {
    const shared = new Map<string, MeshStandardMaterial>();
    const still = (name: string) => {
      const part = own.scene.getObjectByName(name);
      if (!part) throw new Error(`The model has no part called ${name}.`);
      const holder = new Group();
      const copy = part.clone();
      copy.position.set(0, 0, 0);
      holder.add(copy);
      return mergeStill([holder], shared);
    };
    for (const { part, z, off, y, turn, size = 1 } of this.land.stands) {
      for (const shift of z > -AHEAD ? [0, -LOOP] : z < -LOOP + 24 ? [0, LOOP] : [0]) {
        const group = still(part);
        const x = roadX(z) + off;
        group.position.set(x, y ?? this.y(x, z) - 0.12, z + shift);
        group.rotation.y = off === 0 ? roadTurn(z) + (turn ?? 0) : (turn ?? -Math.sign(off) * 0.7);
        group.scale.setScalar(size);
        this.scene.add(group);
        this.large.push(group);
      }
    }
    for (const far of this.land.far) {
      const group = still(far.part);
      group.scale.setScalar(far.size);
      group.rotation.y = far.turn ?? 0;
      for (const m of group.children as Mesh[]) {
        m.castShadow = false;
        m.frustumCulled = false;
      }
      this.scene.add(group);
      this.far.push({ group, far });
    }
    for (const material of shared.values()) this.shine(material);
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
    this.stars?.position.set(focus.x, 0, focus.z);
    for (const g of this.grass) {
      g.press.value = [hero.x, hero.z, 1];
      g.mesh.visible = Math.abs(g.middle - focus.z + 6) < this.meadows;
    }
    this.forest.update(focus);
    for (const h of this.hamlet?.houses ?? this.large) h.visible = Math.abs(h.position.z - focus.z) < this.view;
    this.hamlet?.update(dt, this.t, focus);
    for (const { group, far } of this.far) {
      const [x, y, z] = far.at;
      const free = far.floats ?? 0;
      group.position.set(x + focus.x * 0.6 + Math.sin(this.t * 0.31) * 7 * free, y + Math.sin(this.t * 0.9) * 0.8 * free, focus.z + z + Math.sin(this.t * 0.23) * 5 * free);
      group.rotation.y += (far.spins ?? 0) * dt;
    }
    this.fill(dt * (1 + speed * 0.12), focus, particles);
  }

  /** Pollen, snow, sparks: something is always in the air. */
  private fill(dt: number, focus: Vector3, particles: Particles): void {
    const { rate, what, high: [low, top] = [0.6, 3.2] } = this.land.drift;
    this.drift = Math.min(6, this.drift + dt * rate);
    const ground = this.y(roadX(focus.z), focus.z);
    for (; this.drift >= 1; this.drift--) {
      const at = new Vector3(focus.x + (Math.random() - 0.5) * 13, ground + low + Math.random() * (top - low), focus.z + 2 - Math.random() * 15);
      if (this.hamlet) {
        const petals = blossom(focus.z);
        if (Math.random() < 0.15 + petals * 0.85) {
          particles.burst({ at: at.setY(at.y + 1.2), count: 1 + Math.round(petals * 2), sprite: 'leaf', light: false, colour: petals > 0.2 ? ['#ffc3d4', '#ffe3ea', '#ff9dba'] : ['#cfe88a', '#fff3a8'], size: 0.11, grow: 1, life: 4, speed: 0.3, push: new Vector3(0.7, -0.35, 0.3), gravity: 0.12, drag: 0.3, spin: 2.4, swirl: 1.2 });
        } else particles.burst({ at, count: 1, sprite: 'dust', light: false, colour: '#fffbe6', size: 0.07, grow: 1, life: 3.5, speed: 0.15, push: new Vector3(0.3, 0.1, 0), drag: 0.1, swirl: 0.5, alpha: 0.85 });
        continue;
      }
      const { push, ...one } = what[Math.floor(Math.random() * what.length)]!;
      particles.burst({ ...one, at, count: 1, ...(push && { push: new Vector3(...push) }) });
    }
  }
}

