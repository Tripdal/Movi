import { PointLight, Vector3, type Camera, type Object3D, type Scene } from 'three';
import { bubble, orb, scorch, shockRing, type Energy } from '../../../engine/fx/energy';
import type { Particles } from '../../../engine/fx/particles';
import { Ribbon } from '../../../engine/fx/ribbon';
import type { Spell } from '../rules/spells';

interface Running {
  t: number;
  life: number;
  step: (k: number, dt: number) => void;
  end?: () => void;
}

const UP = new Vector3(0, 1, 0);
const between = (a: Vector3, b: Vector3, k: number) => new Vector3().lerpVectors(a, b, k);
const jitter = (size: number) => new Vector3((Math.random() - 0.5) * size, (Math.random() - 0.5) * size, (Math.random() - 0.5) * size);
const ease = (k: number) => k * k * (3 - 2 * k);

/** What spells look like. The rules decide when they hit, this only paints. */
export class SpellShow {
  /** Decays by itself. The camera uses it for a small shake. */
  shake = 0;
  private readonly running: Running[] = [];
  private readonly bolts = Array.from({ length: 4 }, (_, i) => new Ribbon('#b9a4ff', i === 0 ? 0.075 : 0.035, 0.2));
  private readonly gusts = Array.from({ length: 3 }, () => new Ribbon('#7df0c8', 0.055, 0.35));
  private readonly dome: Energy;
  private readonly glow = new PointLight('#ffffff', 0, 9, 1.6);
  private glowPower = 0;
  private readonly domeAt = { on: 0, hit: 0 };

  constructor(private readonly scene: Scene, private readonly particles: Particles, private readonly calm: boolean) {
    this.dome = bubble(1, '#ffcf5a', '#fff0b8');
    this.dome.visible = false;
    scene.add(this.dome, this.glow, ...this.bolts.map((b) => b.mesh), ...this.gusts.map((g) => g.mesh));
  }

  private run(life: number, step: Running['step'], end?: () => void): void {
    this.running.push({ t: 0, life, step, end });
  }

  private light(at: Vector3, colour: string, power: number): void {
    this.glow.position.copy(at);
    this.glow.color.set(colour);
    this.glowPower = Math.max(this.glowPower, power * (this.calm ? 0.4 : 1));
  }

  private addFor(life: number, mesh: Energy, step: (k: number, dt: number) => void): void {
    this.scene.add(mesh);
    this.run(life, (k, dt) => {
      mesh.material.uniforms['time']!.value += dt;
      step(k, dt);
    }, () => {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    });
  }

  ring(at: Vector3, colour: string, spark: string, size: number, life = 0.6): void {
    const mesh = shockRing(colour, spark);
    mesh.position.copy(at).y += 0.06;
    this.addFor(life, mesh, (k) => {
      mesh.scale.setScalar(size * (0.15 + 0.85 * (1 - (1 - k) ** 3)));
      mesh.material.uniforms['power']!.value = (1 - k) ** 1.5;
    });
  }

  private mark(at: Vector3, size: number): void {
    const mesh = scorch('#1d1426');
    mesh.position.copy(at).y += 0.035;
    mesh.scale.setScalar(size);
    this.addFor(5, mesh, (k) => (mesh.material.uniforms['power']!.value = 0.55 * Math.min(1, (1 - k) * 2.5)));
  }

  /** `ground` is the height of the road there. */
  cast(spell: Spell, from: Vector3, targets: Vector3[], ground: number): void {
    const { particles } = this;
    const ends = targets.length ? targets : [new Vector3(from.x, from.y + 0.4, from.z - 7)];
    particles.burst({ at: from, count: 16, colour: [spell.colour, spell.spark], sprite: 'spark', speed: 1.6, size: 0.12, life: 0.45, drag: 4 });
    this.light(from, spell.colour, 14);
    switch (spell.id) {
      case 'shield':
        this.domeAt.on = spell.guards!;
        break;
      case 'lightning':
        for (const to of ends) this.lightning(from, to, spell);
        break;
      case 'fire':
        for (const to of ends) this.fire(from, to, spell);
        break;
      case 'meteor':
        this.meteor(ends, spell, ground);
        break;
      case 'wind':
        for (const to of ends) this.wind(from, to, spell);
        break;
    }
  }

  private lightning(from: Vector3, to: Vector3, spell: Spell): void {
    const { bolts, particles } = this;
    let redraw = 0;
    const sky = new Vector3(to.x + 1.2, to.y + 5.5, to.z - 1);
    const zig = (bolt: Ribbon, a: Vector3, b: Vector3, rough: number, n: number) =>
      bolt.set(Array.from({ length: n + 1 }, (_, i) => between(a, b, i / n).add(i === 0 || i === n ? new Vector3() : jitter(rough))));
    bolts.forEach((b, i) => (b.colour = i ? spell.colour : spell.spark));
    this.run(spell.flight + 0.22, (k, dt) => {
      redraw -= dt;
      if (redraw > 0) return;
      // Few, slow changes. Real flicker could be dangerous for some children.
      redraw = this.calm ? 0.4 : 0.09;
      zig(bolts[0]!, from, to, 0.5, 9);
      zig(bolts[1]!, from, to, 0.75, 11);
      if (k > 0.35) {
        zig(bolts[2]!, sky, to, 0.7, 9);
        zig(bolts[3]!, between(sky, to, 0.4), between(to, from, 0.25).add(jitter(1.5)), 0.6, 6);
      }
      particles.burst({ at: between(from, to, Math.random()), count: 3, sprite: 'spark', colour: [spell.colour, '#ffffff'], speed: 1, size: 0.14, life: 0.25 });
    }, () => bolts.forEach((b) => b.clear()));
  }

  private fire(from: Vector3, to: Vector3, spell: Spell): void {
    const ball = orb(0.17, spell.colour, spell.spark);
    const top = between(from, to, 0.5).add(new Vector3(0, 0.8, 0));
    const at = new Vector3();
    this.addFor(spell.flight, ball, (k) => {
      const e = k * k * 0.5 + k * 0.5;
      at.copy(between(between(from, top, e), between(top, to, e), e));
      ball.position.copy(at);
      ball.scale.setScalar(0.8 + 0.5 * Math.min(1, k * 4));
      this.light(at, spell.colour, 16);
      this.particles.burst({ at, count: 4, sprite: 'flame', colour: ['#ff8a34', '#ffb648', '#ff5a2a'], speed: 0.35, push: new Vector3(0, 0.7, 0.4), size: 0.26, grow: 0.15, life: 0.42, spread: 0.12, spin: 2, alpha: 0.85 });
      this.particles.burst({ at, count: 1, colour: spell.spark, speed: 0.8, size: 0.06, life: 0.6, gravity: 1.5 });
    });
  }

  private wind(from: Vector3, to: Vector3, spell: Spell): void {
    const way = new Vector3().subVectors(to, from).normalize();
    const side = new Vector3().crossVectors(way, UP).normalize();
    const up = new Vector3().crossVectors(side, way);
    this.gusts.forEach((g) => (g.colour = spell.colour));
    this.run(spell.flight + 0.3, (k) => {
      const e = Math.min(1.25, k * 1.3);
      this.gusts.forEach((g, i) => {
        const a = e * 15 + (i * Math.PI * 2) / 3;
        const r = 0.12 + e * 0.42;
        g.add(between(from, to, e).addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r));
      });
      const at = between(from, to, e).add(jitter(0.6));
      this.particles.burst({ at, count: 1, sprite: 'leaf', light: false, colour: ['#a8b557', '#e0a040', '#d9762f'], push: way.clone().multiplyScalar(6), speed: 1.4, size: 0.14, grow: 1, life: 0.9, drag: 1.6, spin: 7, gravity: 1 });
      this.particles.burst({ at, count: 2, sprite: 'dust', colour: [spell.colour, spell.spark], push: way.clone().multiplyScalar(4), speed: 0.5, size: 0.35, grow: 1.8, life: 0.4, alpha: 0.25 });
    });
  }

  private meteor(targets: Vector3[], spell: Spell, ground: number): void {
    const middle = targets.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(targets.length).setY(ground);
    const from = middle.clone().add(new Vector3(4.5, 9.5, -5));
    const rock = orb(0.46, spell.colour, spell.spark);
    const at = new Vector3();
    this.addFor(spell.flight, rock, (k) => {
      at.copy(between(from, middle, k * k));
      rock.position.copy(at);
      this.light(at, spell.colour, 26);
      this.particles.burst({ at, count: 6, sprite: 'flame', colour: ['#ff5fa8', '#ff9acb', '#ffb05a'], speed: 0.7, push: new Vector3(1.4, 2.6, -1.4), size: 0.62, grow: 0.15, life: 0.55, spread: 0.3, spin: 3, alpha: 0.8 });
      this.particles.burst({ at, count: 2, sprite: 'spark', colour: spell.spark, speed: 1.4, push: new Vector3(1, 2, -1), size: 0.16, life: 0.7 });
    });
    this.run(spell.flight, () => undefined, () => {
      this.shake = 1;
      this.light(middle.clone().setY(ground + 0.8), spell.colour, 60);
      this.ring(middle, spell.colour, spell.spark, 4.2, 0.9);
      this.ring(middle, spell.spark, '#ffffff', 2.4, 0.5);
      this.mark(middle, 1.7);
      const boom = middle.clone().setY(ground + 0.3);
      this.particles.burst({ at: boom, count: 46, sprite: 'spark', colour: [spell.colour, spell.spark, '#ffb05a'], speed: 5.5, push: new Vector3(0, 2.4, 0), size: 0.2, life: 0.9, gravity: 6, drag: 1.2 });
      this.particles.burst({ at: boom, count: 16, sprite: 'smoke', light: false, colour: ['#6d5870', '#8a6f86'], speed: 2.2, push: new Vector3(0, 0.8, 0), size: 0.7, grow: 2.2, life: 1.3, drag: 2.5, spin: 0.7, alpha: 0.5 });
    });
  }

  /** The moment a spell reaches an enemy. */
  impact(at: Vector3, spell: Spell | null, strong: boolean, ground: number): void {
    const [colour, spark] = spell ? [spell.colour, spell.spark] : ['#fff0b8', '#ffffff'];
    this.particles.burst({ at, count: strong ? 26 : 9, sprite: 'spark', colour: [colour, spark], speed: strong ? 4 : 2, size: strong ? 0.2 : 0.12, life: 0.5, drag: 3 });
    this.particles.burst({ at, count: strong ? 3 : 1, colour, speed: 0.1, size: strong ? 1.6 : 0.8, grow: 1.4, life: 0.25, alpha: 0.7 });
    if (!strong) return;
    this.shake = Math.max(this.shake, 0.45);
    this.light(at, colour!, 26);
    if (spell?.id === 'fire') {
      this.particles.burst({ at, count: 18, sprite: 'flame', colour: ['#ff8a34', '#ffc45a', '#ff5a2a'], speed: 1.8, push: new Vector3(0, 1.7, 0), size: 0.45, grow: 0.2, life: 0.6, spread: 0.3, spin: 3 });
      this.mark(at.clone().setY(ground), 0.8);
    }
    this.ring(at.clone().setY(ground), colour!, spark!, 1.3, 0.45);
  }

  /** Ink turns into fireflies that rise and spread. */
  pop(at: Vector3, big: boolean): void {
    const n = big ? 3 : 1;
    this.particles.burst({ at, count: 12 * n, sprite: 'drop', light: false, colour: ['#7c4a86', '#4a2c5a', '#9a62a6'], speed: 2.6 + n, push: new Vector3(0, 1.8, 0), size: 0.15, grow: 0.5, life: 0.7, gravity: 8, drag: 0.6 });
    this.particles.burst({ at, count: 7 * n, sprite: 'smoke', light: false, colour: ['#8a5c96', '#6b4379'], speed: 1.4 * n, size: 0.45, grow: 2, life: 0.6, drag: 3, alpha: 0.75, spin: 1 });
    this.particles.burst({ at, count: 22 * n, colour: ['#ffe08a', '#fff3b8', '#d8ff9a'], speed: 1.6 * n, push: new Vector3(0, 1.0, 0), size: 0.13, grow: 0.7, life: 2.4, drag: 1.3, gravity: -0.35, swirl: 3.2 });
    this.light(at, '#ffe08a', 22);
  }

  shieldHit(): void {
    this.domeAt.hit = 1;
    this.shake = Math.max(this.shake, 0.3);
  }

  /** Lets a thing fly away, tumble and disappear. */
  toss(thing: Object3D, push: Vector3, ground: number): void {
    const speed = push.clone();
    const turn = jitter(9);
    const size = thing.scale.x;
    this.run(1.7, (k, dt) => {
      speed.y -= 7.5 * dt;
      thing.position.addScaledVector(speed, dt);
      const y = thing.getWorldPosition(new Vector3()).y;
      if (y < ground + 0.15 && speed.y < 0) {
        speed.y *= -0.45;
        speed.x *= 0.6;
        speed.z *= 0.6;
        turn.multiplyScalar(0.55);
      }
      thing.rotation.x += turn.x * dt;
      thing.rotation.z += turn.z * dt;
      thing.scale.setScalar(size * Math.min(1, (1 - k) * 5));
    }, () => thing.removeFromParent());
  }

  update(dt: number, camera: Camera, hero: Vector3): void {
    for (const r of this.running) {
      r.t += dt;
      r.step(Math.min(1, r.t / r.life), dt);
    }
    const over = this.running.filter((r) => r.t >= r.life);
    this.running.splice(0, Infinity, ...this.running.filter((r) => r.t < r.life));
    for (const r of over) r.end?.();
    for (const ribbon of [...this.bolts, ...this.gusts]) ribbon.update(dt, camera);
    this.shake *= Math.exp(-6 * dt);
    this.glowPower *= Math.exp(-7 * dt);
    this.glow.intensity = this.glowPower;

    const { dome, domeAt } = this;
    domeAt.on = Math.max(0, domeAt.on - dt);
    domeAt.hit *= Math.exp(-6 * dt);
    const u = dome.material.uniforms;
    const shown = Math.min(1, domeAt.on * 3) + domeAt.hit * 0.8;
    u['power']!.value += (shown - (u['power']!.value as number)) * (1 - Math.exp(-14 * dt));
    u['time']!.value += dt;
    dome.visible = (u['power']!.value as number) > 0.02;
    dome.position.set(hero.x, hero.y + 0.62, hero.z);
    const wide = 0.95 + ease(Math.min(1, u['power']!.value as number)) * 0.05 + domeAt.hit * 0.08;
    dome.scale.set(wide, wide * 1.06, wide);
  }
}
