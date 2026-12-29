import { DynamicDrawUsage, Group, InstancedMesh, Matrix4, Object3D, Vector3, type Mesh, MeshStandardMaterial, type Scene } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { Particles } from '../../../engine/fx/particles';
import { characterLook } from '../../../engine/look';
import { mergeStill } from '../../../engine/merge';
import { createPool, liquidMaterial } from '../../../engine/liquid';
import type { Coin, Course, Hurdle, HurdleKind } from '../rules/course';
import type { Land } from './lands';
import { LANE, roadTurn, roadX } from './terrain';

const BEHIND = 7;

/** Where the middle of the three lanes is, as seen from the hero. */
const laneMiddle = (lanes: readonly number[]) => (lanes.reduce((a, b) => a + b, 0) / lanes.length) * LANE;
export const COIN = { path: [0, 0.72], high: [0, 1.98], left: [-0.98, 1.12], right: [0.98, 1.12], air: [0, 0.95], glow: [0, 1.35] } as const;
/** How high the hero gets on a long flight, in metres. */
export const FLY = { jelly: 2.5, leap: 2.1, glide: 2.2 } as const;
/** Bark, stone and other surfaces that are not toys. */
const TOYS = /^(stripes|toy|icingToy|cap|jelly)/;

interface Thing {
  hurdle: Hurdle;
  root: Group;
  /** The part that moves by itself. */
  body: Object3D;
  /** Seconds since the bonk, or null. */
  hit: number | null;
  side: number;
  /** Pieces that can fly apart. */
  pieces: { mesh: Object3D; speed: Vector3; spin: Vector3 }[];
}
interface Loose {
  at: Vector3;
  speed: Vector3;
  life: number;
  /** Flies to this place instead of falling. */
  to?: Vector3;
}

/** The rules decide a moment later than the line. This is how far behind it the thing stands, in metres. */
const DEEP: Record<HurdleKind, number> = { log: 0.95, bar: 0.95, swing: 0.95, bonker: 1.25, cart: 1.25, wave: 1.1, jelly: 0.75, wall: 1.3, lava: 1.2 };
const smoothLight = (x: number) => Math.min(1, Math.max(0, (x - 0.12) / 0.3));

/** Hurdles, coins and the finish gate. They exist only while the camera can see them. */
export class Props {
  private readonly parts = new Map<string, Group>();
  private things = new Map<number, Thing>();
  private readonly coins: InstancedMesh;
  private readonly taken = new Set<number>();
  private readonly loose: Loose[] = [];
  private readonly gate: Group;
  private readonly crowd: Group[] = [];
  private course: Course | null = null;
  private first = 0;
  private t = 0;
  private lava: MeshStandardMaterial | null = null;
  /** 0 to 1: how much of the hidden coins can be seen. */
  light = 0;
  private readonly dummy = new Object3D();
  /** Metres ahead up to which things are shown. */
  seen = 95;

  /** `model` has the things that are the same everywhere, `skin` the hurdles of this land. */
  constructor(private readonly scene: Scene, model: GLTF, skin: GLTF | null, private readonly particles: Particles, private readonly land: Land) {
    const shared = new Map<string, MeshStandardMaterial>();
    const take = (source: GLTF, name: string, as = name) => {
      const part = source.scene.getObjectByName(name);
      if (!part) throw new Error(`The model has no part called ${name}.`);
      this.parts.set(as, mergeStill([part], shared));
    };
    take(model, 'finish');
    for (const name of ['swing-frame', 'swing-bag']) if (!skin) take(model, name);
    for (const name of ['log', 'bar', 'bonker', 'cart']) take(skin ?? model, name);
    for (const name of ['wave', 'jelly', 'slab', 'wall-0', 'wall-1', 'wall-2', 'wall-3', 'wall-4', 'wall-5']) if (skin?.scene.getObjectByName(name)) take(skin, name);
    if (land.liquid?.kind === 'lava') this.lava = liquidMaterial('lava', land.liquid.colours);
    const coin = model.scene.getObjectByName('coin')!.getObjectByProperty('type', 'Mesh') as Mesh;
    const merged = mergeStill([coin], shared).children[0] as Mesh;
    for (const [name, m] of shared) {
      m.envMapIntensity = name === 'gold' ? 1.5 : 1;
      if (name.startsWith('glow') && land.shine) m.emissiveIntensity = land.shine;
      if (TOYS.test(name)) characterLook(m, '#fff4d6', 0.4);
    }
    this.coins = new InstancedMesh(merged.geometry, merged.material, 90);
    this.coins.instanceMatrix.setUsage(DynamicDrawUsage);
    this.coins.castShadow = true;
    this.coins.frustumCulled = false;
    this.gate = this.parts.get('finish')!;
    scene.add(this.coins, this.gate);
    for (let i = 0; i < 6; i++) {
      const fan = this.parts.get('bonker')!.clone();
      this.crowd.push(fan);
      scene.add(fan);
    }
  }

  /** `first` = the first hurdle that counts, after a break in the middle of a run. */
  start(course: Course, first = 0): void {
    this.course = course;
    this.first = first;
    this.taken.clear();
    this.loose.length = 0;
    for (const t of this.things.values()) this.scene.remove(t.root);
    this.things.clear();
  }

  private make(hurdle: Hurdle): Thing {
    const root = new Group();
    let body: Object3D;
    if (hurdle.kind === 'swing') {
      root.add(this.parts.get('swing-frame')!.clone());
      body = this.parts.get('swing-bag')!.clone();
      body.position.set(laneMiddle(hurdle.lanes), 2.8, 0);
    } else if (hurdle.kind === 'wall') {
      body = new Group();
      for (let i = 0; i < 6; i++) body.add(this.parts.get(`wall-${i}`)!.clone());
    } else if (hurdle.kind === 'lava') {
      body = this.pool(hurdle);
    } else {
      body = this.parts.get(hurdle.kind)!.clone();
      body.position.x = laneMiddle(hurdle.lanes);
    }
    root.add(body);
    this.scene.add(root);
    return { hurdle, root, body, hit: null, side: hurdle.lanes.length === 2 ? Math.sign(laneMiddle(hurdle.lanes)) : hurdle.id % 2 ? 1 : -1, pieces: [] };
  }

  /** Lava across the way with one stone to step on. */
  private pool(hurdle: Hurdle): Group {
    const group = new Group();
    const crust = createPool(this.crust, 6.4, 3.3, hurdle.id, 1.12);
    crust.position.y = 0.035;
    const hot = createPool(this.lava!, 6.4, 3.3, hurdle.id);
    hot.position.y = 0.055;
    group.add(crust, hot);
    for (const lane of [-1, 0, 1] as const) {
      if (hurdle.lanes.includes(lane)) continue;
      for (const [i, z] of [-0.95, 0.55].entries()) {
        const slab = this.parts.get('slab')!.clone();
        slab.position.set(lane * LANE + (i ? 0.08 : -0.08), 0.02, z);
        slab.rotation.y = hurdle.id * 1.7 + i * 2.2;
        slab.scale.set(0.82, 1, 0.95);
        group.add(slab);
      }
    }
    return group;
  }
  private readonly crust = new MeshStandardMaterial({ color: '#241214', roughness: 1, name: 'crust' });

  /** The thing answers to the bump: it rolls away, swings or wobbles. */
  hit(hurdle: Hurdle): void {
    const thing = this.things.get(hurdle.id);
    if (thing) thing.hit = 0;
  }

  /** The hero has jumped on it, broken it or splashed through it. `clean` = with a swing. */
  use(hurdle: Hurdle, clean = true): void {
    const thing = this.things.get(hurdle.id);
    if (!thing) return;
    thing.hit = 0;
    if (hurdle.kind !== 'wall') return;
    thing.pieces = thing.body.children.map((mesh, i) => {
      const out = (i - 2.5) / 2.5;
      const force = clean ? 1 : 0.6;
      return { mesh, speed: new Vector3(out * 5 + Math.random() - 0.5, 3.5 + Math.random() * 3, -4 - Math.random() * 4 * (1 - Math.abs(out))).multiplyScalar(force), spin: new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(9) };
    });
  }

  /** Returns where the coin was, for the sparkle. */
  take(coin: Coin, distance: number, heroZ: number): Vector3 {
    this.taken.add(coin.id);
    return this.place(coin, distance, heroZ);
  }

  /** A coin that flies into the hand. */
  call(from: Vector3, to: Vector3): void {
    this.loose.push({ at: from.clone(), speed: new Vector3(0, 1.5, 0), life: 0.34, to });
  }

  /** Coins that jump out of the pocket after a bonk. */
  spill(from: Vector3, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * 6.28 + 0.4;
      this.loose.push({ at: from.clone().add(new Vector3(0, 0.5, 0)), speed: new Vector3(Math.cos(a) * 2, 4.4 + Math.random(), Math.sin(a) * 1.4 - 2.5), life: 1.3 });
    }
  }

  private place(coin: Coin, distance: number, heroZ: number): Vector3 {
    const z = heroZ - (coin.at - distance);
    const [x, y] = COIN[coin.place];
    const at = roadX(z) + coin.lane * LANE + x;
    let up = y + coin.arc;
    if (coin.place === 'air') {
      const part = this.course?.parts.find((p) => coin.at >= p.from && coin.at <= p.to + 9)?.kind;
      up = y + FLY[part === 'jelly' || part === 'leap' ? part : 'glide'] * (1 + coin.arc);
    }
    return new Vector3(at, this.land.y(roadX(z), z) + up, z);
  }

  update(dt: number, distance: number, heroZ: number): void {
    if (!this.course) return;
    this.t += dt;
    const { hurdles, coins, length } = this.course;
    const seen = (at: number, behind = BEHIND) => at - distance < this.seen && at - distance > -behind;
    for (const hurdle of hurdles) {
      const thing = this.things.get(hurdle.id);
      if (seen(hurdle.at) && hurdle.id >= this.first) this.move(thing ?? this.show(hurdle), dt, heroZ - (hurdle.at - distance), hurdle.at - distance);
      else if (thing) {
        this.scene.remove(thing.root);
        this.things.delete(hurdle.id);
      }
    }
    let n = 0;
    const put = (at: Vector3, turn: number, size: number) => {
      if (n >= 90) return;
      this.dummy.position.copy(at);
      this.dummy.rotation.set(0, turn, 0);
      this.dummy.scale.setScalar(size);
      this.dummy.updateMatrix();
      this.coins.setMatrixAt(n++, this.dummy.matrix as Matrix4);
    };
    for (const coin of coins) {
      if (this.taken.has(coin.id) || !seen(coin.at, 3)) continue;
      const at = this.place(coin, distance, heroZ);
      at.y += Math.sin(this.t * 2.6 + coin.at) * 0.045;
      const hidden = coin.place === 'glow' ? smoothLight(this.light) : 1;
      if (hidden > 0.02) put(at, this.t * 3 + coin.at * 0.35, (coin.place === 'path' ? 1 : 1.3) * hidden);
    }
    for (const c of this.loose) {
      c.life -= dt;
      if (c.to) {
        c.at.addScaledVector(c.speed, dt).lerp(c.to, 1 - Math.exp(-13 * dt));
        put(c.at, this.t * 9, Math.min(1.2, 0.3 + c.life * 3));
        continue;
      }
      c.speed.y -= 12 * dt;
      c.at.addScaledVector(c.speed, dt);
      const floor = this.land.y(c.at.x, c.at.z) + 0.25;
      if (c.at.y < floor && c.speed.y < 0) {
        c.at.y = floor;
        c.speed.y *= -0.55;
      }
      put(c.at, this.t * 9, Math.min(1, c.life * 3));
    }
    for (let i = this.loose.length; i--; ) if (this.loose[i]!.life <= 0) this.loose.splice(i, 1);
    this.coins.count = n;
    this.coins.instanceMatrix.needsUpdate = true;

    const end = heroZ - (length - distance);
    this.gate.visible = seen(length, 14);
    this.stand(this.gate, end);
    this.crowd.forEach((fan, i) => {
      fan.visible = this.gate.visible;
      const side = i % 2 ? 1 : -1;
      const z = end - 1.5 + Math.floor(i / 2) * 2.1;
      this.stand(fan, z);
      fan.position.x += side * 3.2;
      fan.position.y += Math.abs(Math.sin(this.t * 5 + i)) * 0.3;
      fan.rotation.z = Math.sin(this.t * 5 + i) * 0.12;
      fan.rotation.y -= side * 0.5;
      fan.scale.setScalar(0.72);
    });
  }

  private show(hurdle: Hurdle): Thing {
    const thing = this.make(hurdle);
    this.things.set(hurdle.id, thing);
    return thing;
  }

  private stand(root: Object3D, z: number): void {
    root.position.set(roadX(z), this.land.y(roadX(z), z), z);
    root.rotation.y = roadTurn(z);
  }

  private move(thing: Thing, dt: number, z: number, ahead: number): void {
    const { hurdle, root, body, side } = thing;
    // The rules decide a moment later than the line, so that a late jump still counts. That is where the thing stands.
    this.stand(root, z - DEEP[hurdle.kind]);
    const wobble = Math.sin(this.t * 3 + hurdle.id);
    const middle = laneMiddle(hurdle.lanes);
    const k = thing.hit === null ? -1 : (thing.hit += dt);
    if (hurdle.kind === 'wave') {
      // It rolls in from the sea and reaches the path together with the hero.
      body.position.x = -Math.max(0, ahead - 1.2) * 0.42 + Math.max(0, 1.2 - ahead) * 0.12;
      body.position.y = 0.05 * Math.sin(this.t * 3 + hurdle.id) - Math.max(0, -ahead) * 0.12 - 0.62 * Math.min(1, Math.max(0, (-body.position.x - 1.5) / 4));
      body.rotation.z = Math.min(0.12, Math.max(0, ahead - 1.2) * 0.01);
      if (Math.random() < dt * 26 && ahead < 40) this.particles.burst({ at: root.position.clone().add(new Vector3(body.position.x + (Math.random() - 0.5) * 5, 0.6, 0)), count: 1, sprite: 'drop', light: false, colour: ['#ffffff', '#c8f6f4'], size: 0.13, grow: 0.7, life: 0.6, speed: 0.8, push: new Vector3(0.6, 1.4, 0.3), gravity: 6 });
    } else if (hurdle.kind === 'jelly') {
      const press = k < 0 ? 0.035 * Math.sin(this.t * 4 + hurdle.id) : 0.55 * Math.cos(k * 15) * Math.exp(-k * 3.2);
      body.scale.set(1 + press * 0.22, 1 - press * 0.75, 1 + press * 0.22);
    } else if (hurdle.kind === 'wall') {
      for (const { mesh, speed, spin } of thing.pieces) {
        speed.y -= 13 * dt;
        mesh.position.addScaledVector(speed, dt);
        if (mesh.position.y < -0.2 && speed.y < 0) {
          mesh.position.y = -0.2;
          speed.multiplyScalar(0.45).setY(-speed.y * 0.35);
          spin.multiplyScalar(0.5);
        }
        mesh.rotation.x += spin.x * dt;
        mesh.rotation.y += spin.y * dt;
        mesh.rotation.z += spin.z * dt;
      }
    } else if (hurdle.kind === 'lava') {
      if (Math.random() < dt * 5 && ahead < 45) this.particles.burst({ at: root.position.clone().add(new Vector3((Math.random() - 0.5) * 5, 0.1, (Math.random() - 0.5) * 2)), count: 3, sprite: 'spark', colour: ['#ffb03a', '#ff6a1e'], size: 0.15, life: 0.9, speed: 0.8, push: new Vector3(0, 1.7, 0), gravity: 2.5 });
    } else if (hurdle.kind === 'swing') {
      const free = Math.sin(this.t * 2.1 + hurdle.id) * 0.2;
      body.rotation.z = k < 0 ? free : free * Math.min(1, k * 0.4);
      body.rotation.x = k < 0 ? 0 : 1.15 * Math.sin(k * 4.2) * Math.exp(-k * 0.8);
    } else if (hurdle.kind === 'bonker') {
      body.rotation.z = wobble * 0.09 + (k < 0 ? 0 : side * 1.15 * Math.sin(k * 6.5) * Math.exp(-k * 1.1));
      body.position.x = middle + (k < 0 ? 0 : side * Math.min(1.7, k * 3.4));
      body.position.y = k < 0 ? Math.abs(wobble) * 0.03 : Math.max(0, 1.6 * k * (1 - k * 1.7));
    } else if (hurdle.kind === 'log' && k >= 0) {
      body.position.set(side * k * 2.2, Math.max(0, 3.4 * k * (1 - k * 1.25)), -k * 6.5);
      body.rotation.set(-k * 9, k * 1.5 * side, side * k * 0.8);
    } else if (hurdle.kind === 'bar' && k >= 0) {
      body.rotation.x = -0.75 * Math.sin(k * 7) * Math.exp(-k * 1.6);
    } else if (hurdle.kind === 'cart' && k >= 0) {
      body.position.x = middle + side * 1.5 * (1 - Math.exp(-k * 3.5));
      body.rotation.z = -side * 0.28 * Math.sin(k * 11) * Math.exp(-k * 2.4);
      body.position.y = Math.abs(Math.sin(k * 11)) * 0.18 * Math.exp(-k * 2.4);
    }
    if (hurdle.kind === 'cart' && k >= 0 && k < dt * 1.5) {
      const at = body.getWorldPosition(new Vector3()).setY(root.position.y + 1.2);
      this.particles.burst({ at, count: 26, sprite: 'dust', light: false, colour: this.land.model ? [this.land.dust, '#ffffff'] : ['#ff9a2e', '#ffb347', '#5f9a3f'], size: 0.24, grow: 0.7, speed: 3.4, push: new Vector3(0, 2.5, -1), gravity: 9, life: 0.9, spin: 4 });
    }
  }
}
