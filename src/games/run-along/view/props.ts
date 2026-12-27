import { DynamicDrawUsage, Group, InstancedMesh, Matrix4, Object3D, Vector3, type Mesh, type MeshStandardMaterial, type Scene } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { Particles } from '../../../engine/fx/particles';
import { characterLook } from '../../../engine/look';
import { mergeStill } from '../../../engine/merge';
import type { Coin, Course, Hurdle } from '../rules/course';
import { groundY, LANE, roadX } from './world';

const BEHIND = 7;

/** Where the middle of the three lanes is, as seen from the hero. */
const laneMiddle = (lanes: readonly number[]) => (lanes.reduce((a, b) => a + b, 0) / lanes.length) * LANE;
export const COIN = { path: [0, 0.72], high: [0, 1.98], left: [-0.98, 1.12], right: [0.98, 1.12] } as const;

interface Thing {
  hurdle: Hurdle;
  root: Group;
  /** The part that moves by itself. */
  body: Object3D;
  /** Seconds since the bonk, or null. */
  hit: number | null;
  side: number;
}
interface Loose {
  at: Vector3;
  speed: Vector3;
  life: number;
}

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
  private readonly dummy = new Object3D();
  /** Metres ahead up to which things are shown. */
  seen = 95;

  constructor(private readonly scene: Scene, model: GLTF, private readonly particles: Particles) {
    const shared = new Map<string, MeshStandardMaterial>();
    for (const name of ['log', 'bar', 'bonker', 'cart', 'swing-frame', 'swing-bag', 'finish']) {
      const part = model.scene.getObjectByName(name);
      if (!part) throw new Error(`The model has no part called ${name}.`);
      this.parts.set(name, mergeStill([part], shared));
    }
    const coin = model.scene.getObjectByName('coin')!.getObjectByProperty('type', 'Mesh') as Mesh;
    const merged = mergeStill([coin], shared).children[0] as Mesh;
    for (const [name, m] of shared) {
      m.envMapIntensity = name === 'gold' ? 1.5 : 1;
      if (/^(stripes|toy)/.test(name)) characterLook(m, '#fff4d6', 0.4);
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
    } else {
      body = this.parts.get(hurdle.kind)!.clone();
      body.position.x = laneMiddle(hurdle.lanes);
    }
    root.add(body);
    this.scene.add(root);
    return { hurdle, root, body, hit: null, side: hurdle.lanes.length === 2 ? Math.sign(laneMiddle(hurdle.lanes)) : hurdle.id % 2 ? 1 : -1 };
  }

  /** The thing answers to the bump: it rolls away, swings or wobbles. */
  hit(hurdle: Hurdle): void {
    const thing = this.things.get(hurdle.id);
    if (thing) thing.hit = 0;
  }

  /** Returns where the coin was, for the sparkle. */
  take(coin: Coin, distance: number, heroZ: number): Vector3 {
    this.taken.add(coin.id);
    return this.place(coin, distance, heroZ);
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
    return new Vector3(at, groundY(roadX(z), z) + y + coin.arc, z);
  }

  update(dt: number, distance: number, heroZ: number): void {
    if (!this.course) return;
    this.t += dt;
    const { hurdles, coins, length } = this.course;
    const seen = (at: number, behind = BEHIND) => at - distance < this.seen && at - distance > -behind;
    for (const hurdle of hurdles) {
      const thing = this.things.get(hurdle.id);
      if (seen(hurdle.at) && hurdle.id >= this.first) this.move(thing ?? this.show(hurdle), dt, heroZ - (hurdle.at - distance));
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
      put(at, this.t * 3 + coin.at * 0.35, coin.place === 'path' ? 1 : 1.3);
    }
    for (const c of this.loose) {
      c.life -= dt;
      c.speed.y -= 12 * dt;
      c.at.addScaledVector(c.speed, dt);
      const floor = groundY(c.at.x, c.at.z) + 0.25;
      if (c.at.y < floor && c.speed.y < 0) {
        c.at.y = floor;
        c.speed.y *= -0.55;
      }
      put(c.at, this.t * 9, Math.min(1, c.life * 3));
    }
    while (this.loose[0] && this.loose[0].life <= 0) this.loose.shift();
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
      fan.position.x += side * 3.5;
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
    root.position.set(roadX(z), groundY(roadX(z), z), z);
    root.rotation.y = Math.atan2(roadX(z) - roadX(z - 1), 1);
  }

  private move(thing: Thing, dt: number, z: number): void {
    const { hurdle, root, body, side } = thing;
    // The rules decide a moment later than the line, so that a late jump still counts. That is where the thing stands.
    this.stand(root, z - (hurdle.kind === 'cart' || hurdle.kind === 'bonker' ? 1.25 : 0.95));
    const wobble = Math.sin(this.t * 3 + hurdle.id);
    const middle = laneMiddle(hurdle.lanes);
    const k = thing.hit === null ? -1 : (thing.hit += dt);
    if (hurdle.kind === 'swing') {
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
      this.particles.burst({ at, count: 26, sprite: 'dust', light: false, colour: ['#ff9a2e', '#ffb347', '#5f9a3f'], size: 0.24, grow: 0.7, speed: 3.4, push: new Vector3(0, 2.5, -1), gravity: 9, life: 0.9, spin: 4 });
    }
  }
}
