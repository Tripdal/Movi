import { Group, MathUtils, Mesh, Vector3, type MeshStandardMaterial, type Object3D, type Texture } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { characterLook } from '../../../engine/look';
import { mergeStill } from '../../../engine/merge';
import { damp } from '../../../engine/stage';
import type { EnemyKind } from '../rules/spells';

const PARTS = ['body', 'eyes', 'armL', 'armR', 'hat', 'bell'] as const;
type Part = (typeof PARTS)[number];
const MOUTHS = { grin: [0, 0], oh: [0.5, 0], grit: [0, 0.5], laugh: [0.5, 0.5] } as const;
export type Mouth = keyof typeof MOUTHS;

/** Middle of the eyes and the height of the shoulders, so these parts turn around the right point. */
const JOINTS: Record<EnemyKind, { eyes: number; arms: [number, number]; top: number; hat: number }> = {
  bucket: { eyes: 0.415, arms: [0.27, 0.32], top: 1.05, hat: 0.6 },
  straw: { eyes: 0.375, arms: [0.26, 0.28], top: 1.1, hat: 0.5 },
  umbrella: { eyes: 0.375, arms: [0.23, 0.33], top: 1.45, hat: 0.66 },
  boss: { eyes: 1.28, arms: [0.95, 1.0], top: 3.7, hat: 1.9 },
};

/** Big enough to read their faces from the sofa. */
const SIZE: Record<EnemyKind, number> = { bucket: 1.4, straw: 1.4, umbrella: 1.35, boss: 1 };

export interface Doing {
  /** 1 while it hops to its place, then 0. */
  arriving: number;
  /** 0 to 1 while it prepares an attack. */
  windUp: number;
  dizzy: boolean;
  /** 0 to 1: how far it has opened the eyes. Used by the shadow game. */
  awake?: number;
}

/** Makes creatures out of the models. Shapes are shared, only the mouths are their own. */
export class Nursery {
  private readonly shapes = new Map<string, Group>();
  private readonly shared = new Map<string, MeshStandardMaterial>();

  constructor(small: GLTF, boss: GLTF) {
    for (const [source, kinds] of [[small, ['bucket', 'straw', 'umbrella']], [boss, ['boss']]] as const) {
      for (const kind of kinds) {
        for (const part of PARTS) {
          const found = source.scene.getObjectByName(`${kind}-${part}`);
          if (found) this.shapes.set(`${kind}-${part}`, mergeStill([found], this.shared));
        }
      }
    }
    for (const [name, m] of this.shared) {
      if (name === 'ink') {
        characterLook(m, '#e9b8ff', 1.7);
        m.emissive.set('#3a1a48');
        m.emissiveIntensity = 0.35;
        m.roughness = 0.28;
        m.envMapIntensity = 1.3;
      }
      if (name === 'gloomMouth') Object.assign(m, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
      if (name === 'glowGloom') m.emissiveIntensity = 0.75;
    }
  }

  make(kind: EnemyKind): Gloomling {
    return new Gloomling(kind, (part) => this.shapes.get(`${kind}-${part}`)?.clone());
  }
}

/** A naughty puddle of storm ink. Squashes, stretches, laughs, and turns into fireflies. */
export class Gloomling {
  /** Its feet. Set the position from outside. */
  readonly root = new Group();
  readonly top: number;
  private readonly inner = new Group();
  private readonly part: Partial<Record<Part, Object3D>> = {};
  private readonly joint: (typeof JOINTS)[EnemyKind];
  private mouthMap: Texture | null = null;
  private mouthFor = 0;
  private t = Math.random() * 10;
  private squash = 0;
  private squashSpeed = 0;
  private blink = 1 + Math.random() * 3;
  private shake = 0;
  private armLift = 0;
  /** Extra height, for swooping and hopping. */
  hover = 0;

  constructor(readonly kind: EnemyKind, shape: (part: Part) => Group | undefined) {
    this.joint = JOINTS[kind];
    this.top = this.joint.top * SIZE[kind];
    this.root.add(this.inner);
    this.root.scale.setScalar(SIZE[kind]);
    const { eyes, arms, hat } = this.joint;
    const pivots: Record<Part, Vector3> = {
      body: new Vector3(), eyes: new Vector3(0, eyes, 0), armL: new Vector3(-arms[0], arms[1], 0), armR: new Vector3(arms[0], arms[1], 0), hat: new Vector3(0, hat, 0), bell: new Vector3(0, 1.87, 1),
    };
    for (const name of PARTS) {
      const mesh = shape(name);
      if (!mesh) continue;
      const pivot = new Group();
      pivot.position.copy(pivots[name]);
      mesh.position.sub(pivots[name]);
      pivot.add(mesh);
      this.inner.add(pivot);
      this.part[name] = pivot;
      mesh.traverse((o) => {
        const m = o as Mesh<Mesh['geometry'], MeshStandardMaterial>;
        if (!m.isMesh || !m.material.name.startsWith('gloomMouth')) return;
        m.castShadow = false;
        m.renderOrder = 1;
        m.material = m.material.clone();
        m.material.map = m.material.map!.clone();
        m.material.map.needsUpdate = true;
        this.mouthMap = m.material.map;
      });
    }
  }

  say(mouth: Mouth, seconds = 0.8): void {
    this.mouthMap?.offset.fromArray([...MOUTHS[mouth]]);
    this.mouthFor = seconds;
  }

  /** A push downwards (positive) or upwards. The body answers like jelly. */
  jolt(amount: number): void {
    this.squashSpeed += amount;
  }

  hurt(strong: boolean): void {
    this.jolt(strong ? 9 : 4);
    this.shake = strong ? 1 : 0.5;
    this.say(strong ? 'oh' : 'grit', 0.9);
  }

  /** Where its eyes are, in the world. */
  face(target = new Vector3()): Vector3 {
    return target.set(this.root.position.x, this.root.position.y + (this.hover + this.joint.eyes + (this.kind === 'umbrella' ? 0.45 : 0)) * this.root.scale.y, this.root.position.z + 0.3);
  }

  update(dt: number, { arriving, windUp, dizzy, awake = 1 }: Doing): void {
    this.t += dt;
    const { t, part } = this;
    const boss = this.kind === 'boss';
    const tempo = boss ? 2.2 : 4.2;
    for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 120) {
      const step = Math.min(left, 1 / 120);
      this.squashSpeed += (-this.squash * 190 - this.squashSpeed * 11) * step;
      this.squash += this.squashSpeed * step;
    }
    const breath = Math.sin(t * tempo) * (boss ? 0.018 : 0.035);
    // It swells before an attack. That is the first sign, long before anything flies.
    const swell = windUp > 0 ? Math.sin(Math.min(1, windUp * 1.2) * Math.PI * 0.5) * 0.16 + Math.sin(t * 26) * 0.012 * windUp : 0;
    const flat = MathUtils.clamp(this.squash, -0.35, 0.5) - breath - swell * 0.7;
    this.inner.scale.set(1 + flat * 0.6 + swell * 0.8, 1 - flat, 1 + flat * 0.6 + swell * 0.8);
    this.shake = damp(this.shake, 0, 5, dt);
    this.inner.position.x = Math.sin(t * 45) * 0.05 * this.shake * (boss ? 2.5 : 1);
    const floating = this.kind === 'umbrella';
    this.inner.position.y = this.hover + (floating ? 0.45 + Math.sin(t * 1.7) * 0.1 : Math.abs(Math.sin(arriving * Math.PI * 3)) * 0.7 * Math.min(1, arriving * 3));
    this.inner.rotation.set(windUp * -0.22, dizzy ? Math.sin(t * 5) * 0.3 : Math.sin(t * 0.9) * 0.1, dizzy ? Math.sin(t * 7) * 0.14 : Math.sin(t * tempo * 0.5) * (floating ? 0.12 : 0.05));

    this.blink -= dt;
    if (this.blink < 0) this.blink = 2 + Math.random() * 3;
    const open = dizzy ? 0.45 : (this.blink < 0.13 ? 0.08 : 1) * (0.1 + 0.9 * awake) * (1 + windUp * 0.15);
    part.eyes?.scale.set(1, damp(part.eyes.scale.y, open, 26, dt), 1);
    this.armLift = damp(this.armLift, windUp > 0 ? 1.9 : dizzy ? -0.4 : 0.15 + Math.sin(t * tempo * 0.5 + 1) * 0.2, 9, dt);
    if (part.armL) part.armL.rotation.z = -this.armLift;
    if (part.armR && !floating) part.armR.rotation.z = this.armLift;
    if (part.hat) {
      part.hat.rotation.set(Math.sin(t * tempo + 0.7) * 0.035 + this.squash * 0.25, 0, Math.sin(t * tempo * 0.5 + 0.5) * 0.05 + this.shake * Math.sin(t * 30) * 0.18);
      part.hat.position.y = this.joint.hat + Math.max(0, -this.squash) * 0.25;
    }
    if (part.bell) part.bell.rotation.set(0, 0, Math.sin(t * 2.4) * (0.1 + this.shake * 0.8));
    this.mouthFor -= dt;
    if (this.mouthFor < 0) this.mouthMap?.offset.fromArray([...MOUTHS[windUp > 0 ? 'laugh' : dizzy ? 'grit' : 'grin']]);
  }

  /** Takes off what it has stolen. The hat flies away when the ink is gone. */
  dropHat(): Object3D | null {
    const { hat } = this.part;
    if (!hat) return null;
    this.root.updateWorldMatrix(true, true);
    const loose = new Group();
    this.root.parent?.add(loose);
    loose.attach(hat);
    delete this.part.hat;
    return hat;
  }

  /** A blob of the same ink: the body without face and arms, rolled into a ball. */
  inkBall(): Object3D {
    const blob = this.part.body!.clone();
    blob.traverse((o) => {
      const mesh = o as Mesh<Mesh['geometry'], MeshStandardMaterial>;
      if (mesh.isMesh) mesh.visible = mesh.material.name.startsWith('ink');
    });
    const holder = new Group();
    blob.position.set(0, -0.3, 0);
    holder.add(blob);
    holder.scale.set(0.62, 0.55, 0.62);
    return holder;
  }
}
