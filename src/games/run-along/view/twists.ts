import { AdditiveBlending, CanvasTexture, Group, MathUtils, PointLight, Sprite, SpriteMaterial, Vector3, type MeshStandardMaterial, type Scene } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { Particles } from '../../../engine/fx/particles';
import type { Hero } from '../../../engine/hero/hero';
import { characterLook } from '../../../engine/look';
import { mergeStill } from '../../../engine/merge';
import { damp } from '../../../engine/stage';
import type { Run } from '../rules/run';
import type { Land } from './lands';
import type { Sounds } from './sounds';
import { offRoad, roadX } from './terrain';

export interface Moment {
  dt: number;
  run: Run;
  hero: Hero;
  /** Where the hero stands on the ground. */
  at: Vector3;
  running: boolean;
  /** The hero has turned round and shows the face. */
  finish: boolean;
  /** Both arms are out. */
  spread: boolean;
}

const BOULDER = 1.02;

/** A small hot middle in a wide soft light. */
function halo(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d')!;
  const light = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, colour] of [[0, 'rgb(255 236 170 / 0.95)'], [0.1, 'rgb(255 214 110 / 0.8)'], [0.2, 'rgb(255 176 50 / 0.4)'], [0.5, 'rgb(255 140 30 / 0.12)'], [1, 'rgb(255 160 60 / 0)']] as const) light.addColorStop(at, colour);
  c.fillStyle = light;
  c.fillRect(0, 0, 128, 128);
  return new CanvasTexture(canvas);
}

/** The things that belong to one level only: sledge, wings, light, boulder, falling stars and a volcano that coughs. */
export class Twists {
  private readonly parts = new Map<string, Group>();
  private readonly lamp: PointLight | null = null;
  private readonly orb = new Sprite();
  private readonly meteors: { group: Group; speed: Vector3; live: boolean }[] = [];
  /** Metres between the hero and the boulder. */
  private gap = 30;
  private rolling = false;
  private open = 0;
  private glow = 0;
  private wait = 3;
  private beat = 0;
  private t = 0;

  constructor(scene: Scene, own: GLTF | null, private readonly land: Land, private readonly particles: Particles, private readonly sounds: Sounds) {
    const shared = new Map<string, MeshStandardMaterial>();
    const take = (name: string, copies = 1): Group[] => {
      const part = own?.scene.getObjectByName(name);
      if (!part) return [];
      const made = mergeStill([part], shared);
      return Array.from({ length: copies }, (_, i) => {
        const group = i ? made.clone() : made;
        group.visible = false;
        group.rotation.order = 'YXZ';
        scene.add(group);
        this.parts.set(copies > 1 ? `${name}${i}` : name, group);
        return group;
      });
    };
    take('sledge');
    take('boulder')[0]?.scale.setScalar(BOULDER);
    take('wing', 2);
    this.meteors = take('meteor', 3).map((group) => ({ group, speed: new Vector3(), live: false }));
    for (const m of shared.values()) {
      if (m.name.startsWith('toy') || m.name.startsWith('stripes')) characterLook(m, '#fff4d6', 0.4);
      if (m.name.startsWith('feather') || m.name.startsWith('wing')) characterLook(m, '#ffffff', 0.8);
      if (m.name.startsWith('glow') && land.shine) m.emissiveIntensity = land.shine;
    }
    if (land.dark) {
      this.lamp = new PointLight('#ffe6a8', 0, 16, 1.5);
      this.orb.material = new SpriteMaterial({ map: halo(), blending: AdditiveBlending, depthWrite: false, transparent: true });
      this.orb.renderOrder = 13;
      scene.add(this.lamp, this.orb);
    }
  }

  /** The boulder breaks into dust, because it lost or because it won. */
  crumble(): void {
    const boulder = this.parts.get('boulder');
    if (!boulder || !this.rolling) return;
    this.rolling = false;
    boulder.visible = false;
    this.sounds.boom();
    const { position: at } = boulder;
    this.particles.burst({ at, count: 46, sprite: 'dust', light: false, colour: ['#d98a5a', '#b8683e', '#f3cb98'], size: 0.85, grow: 1.7, speed: 4, push: new Vector3(0, 2, -1), gravity: 5, life: 1.2, drag: 1.4, alpha: 0.9 });
    this.particles.burst({ at, count: 20, sprite: 'star', light: false, colour: ['#fff', '#ffe37a'], size: 0.26, speed: 4.5, life: 0.8, drag: 2, spin: 4 });
  }

  update(now: Moment): void {
    this.t += now.dt;
    this.sledge(now);
    this.boulder(now);
    this.wings(now);
    this.light(now);
    this.sky(now);
  }

  private sledge({ dt, run, hero, at, running }: Moment): void {
    const sledge = this.parts.get('sledge');
    if (!sledge) return;
    const on = running && run.part?.kind === 'sledge';
    if (on && !sledge.visible) this.particles.burst({ at: at.clone(), count: 26, sprite: 'dust', light: false, colour: '#ffffff', size: 0.5, grow: 1.8, speed: 3, life: 0.7, drag: 3, alpha: 0.85 });
    sledge.visible = on;
    if (!on) return;
    sledge.position.copy(at);
    sledge.rotation.set(0, hero.root.rotation.y, 0);
    for (const side of [-1, 1]) {
      this.particles.burst({ at: at.clone().add(new Vector3(side * 0.34, 0.08, 0.7)), count: 2, sprite: 'dust', light: false, colour: '#ffffff', size: 0.24, grow: 2.2, speed: 0.6, push: new Vector3(side * 1.3, 1.1, 2.4), gravity: 3, life: 0.55, alpha: 0.8 });
    }
    this.beat -= dt;
    if (this.beat < 0) {
      this.beat = 0.45;
      this.sounds.wind(0.6);
    }
  }

  private boulder({ dt, run, at, running }: Moment): void {
    const boulder = this.parts.get('boulder');
    if (!boulder) return;
    const chasing = running && run.part?.kind === 'chase';
    if (chasing && !this.rolling && run.danger < 1 && run.danger > 0 && !boulder.visible && run.distance < run.part!.from + 4) {
      this.rolling = true;
      this.gap = 24;
    }
    if (!this.rolling) return;
    boulder.visible = true;
    this.gap = damp(this.gap, MathUtils.lerp(9.5, 2.5, run.danger), 1.6, dt);
    const z = at.z + this.gap;
    const x = roadX(z);
    const y = this.land.y(x, z);
    boulder.position.set(x, y + 1.42 * BOULDER + Math.abs(Math.sin(this.t * 5.3)) * 0.12, z);
    boulder.rotation.x -= (run.speed * dt) / 1.5;
    if (Math.random() < dt * 30) this.particles.burst({ at: new Vector3(x + (Math.random() - 0.5) * 2, y + 0.15, z - 0.6), count: 2, sprite: 'dust', light: false, colour: this.land.dust, size: 0.55, grow: 2, speed: 1, push: new Vector3(0, 1, 1), life: 0.8, drag: 2, alpha: 0.6 });
    this.beat -= dt;
    if (this.beat < 0) {
      this.beat = 0.19;
      this.sounds.rumble(run.danger);
    }
  }

  private wings({ dt, run, hero, running, spread }: Moment): void {
    const [one, two] = [this.parts.get('wing0'), this.parts.get('wing1')];
    if (!one || !two) return;
    const gliding = running && run.part?.kind === 'glide';
    this.open = damp(this.open, gliding ? (spread ? 1 : 0.55) : 0.22, 6, dt);
    const flap = Math.sin(this.t * (gliding ? 5 : 2)) * (gliding && spread ? 0.22 : 0.06);
    [one, two].forEach((wing, i) => {
      const side = i ? -1 : 1;
      wing.visible = true;
      wing.position.copy(hero.chest).add(new Vector3(side * 0.05, 0.05, 0.2));
      wing.rotation.set(0, hero.root.rotation.y - Math.PI + side * (1 - this.open) * -0.75, side * (MathUtils.lerp(0.75, 0.12, this.open) + flap));
      wing.scale.set(side * (0.35 + this.open * 0.6), 0.45 + this.open * 0.45, 1);
    });
    if (gliding && run.air > 0.3 && Math.random() < dt * 16) {
      this.particles.burst({ at: hero.chest.clone().add(new Vector3((Math.random() - 0.5) * 2.4, 0, 0.4)), count: 1, sprite: 'feather', light: false, colour: '#ffffff', size: 0.2, life: 1.4, speed: 0.3, push: new Vector3(0, -0.4, 1.5), spin: 3 });
    }
  }

  /** A raised hand carries a little sun. */
  private light({ run, hero, dt, finish }: Moment): void {
    if (!this.lamp) return;
    if (finish) {
      this.orb.visible = false;
      this.lamp.position.copy(hero.head).add(new Vector3(1.1, 0.5, -1.7));
      this.lamp.intensity = damp(this.lamp.intensity, 9, 2, dt);
      return;
    }
    const hand = hero.hands.left.y > hero.hands.right.y ? hero.hands.left : hero.hands.right;
    const { light } = run;
    const orb = this.orb.position.copy(hand).add(new Vector3(0, 0.24, -0.05));
    // The light itself hangs a little in front, so it falls on the way and not only on the hair.
    this.lamp.position.copy(orb).add(new Vector3(0, 0.7, -1.5));
    this.lamp.intensity = damp(this.lamp.intensity, light * 42, 8, dt);
    this.glow = damp(this.glow, light * 1.7, 9, dt);
    this.orb.scale.setScalar(this.glow * (1 + Math.sin(this.t * 9) * 0.05));
    this.orb.visible = this.glow > 0.05;
    if (light < 0.06) return;
    const at = orb.clone();
    if (Math.random() < dt * 20 * light) this.particles.burst({ at, count: 1, sprite: 'spark', colour: ['#fff2a0', '#d8ffb0'], size: 0.16, life: 0.8, speed: 0.9, drag: 1, swirl: 1.5 });
  }

  /** Falling stars on the moon, sparks out of the volcano. Only to look at. */
  private sky({ dt, at, running }: Moment): void {
    this.wait -= dt;
    const volcano = this.land.far.find((f) => f.part === 'volcano');
    if (volcano && this.wait < 0) {
      this.wait = 0.12;
      const loud = Math.sin(this.t * 0.7) > 0.35;
      const [x, y, z] = volcano.at;
      this.particles.burst({ at: new Vector3(x + at.x * 0.6, y + volcano.size * 10.4, at.z + z), count: loud ? 5 : 1, sprite: loud ? 'spark' : 'smoke', light: loud, colour: loud ? ['#ffb03a', '#ff6a1e'] : '#6a4a50', size: loud ? 2.6 : 9, grow: loud ? 0.4 : 2.2, life: loud ? 2.6 : 4, speed: loud ? 5 : 0.8, push: new Vector3(0, loud ? 13 : 3, 0), gravity: loud ? 9 : 0, alpha: loud ? 1 : 0.35 });
    }
    if (this.meteors.length > 0 && this.wait < 0) {
      this.wait = 1.6 + Math.random() * 2.2;
      const meteor = this.meteors.find((m) => !m.live);
      if (meteor && running) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const z = at.z - 32 - Math.random() * 22;
        const target = new Vector3(roadX(z) + side * (9 + Math.random() * 12), 0, z);
        meteor.speed.set(-side * (5 + Math.random() * 4), -13, 5);
        meteor.group.position.copy(target).addScaledVector(meteor.speed, -1.9);
        meteor.group.scale.setScalar(1.1 + Math.random() * 0.9);
        meteor.live = meteor.group.visible = true;
      }
    }
    for (const m of this.meteors) {
      if (!m.live) continue;
      const { position } = m.group;
      position.addScaledVector(m.speed, dt);
      m.group.rotation.x += dt * 5;
      m.group.rotation.z += dt * 3;
      this.particles.burst({ at: position, count: 2, sprite: 'flame', colour: ['#ffb060', '#ff7ac0', '#ffe0a0'], size: 1.1, grow: 0.2, life: 0.5, speed: 0.5 });
      const ground = this.land.y(position.x, position.z);
      if (position.y > ground || Math.abs(offRoad(position.x, position.z)) < 3) continue;
      m.live = m.group.visible = false;
      this.particles.burst({ at: position.clone().setY(ground + 0.3), count: 26, sprite: 'dust', light: false, colour: this.land.dust, size: 0.9, grow: 2, speed: 3.4, push: new Vector3(0, 3, 0), gravity: 2, life: 1.5, drag: 1.2, alpha: 0.8 });
    }
  }
}
