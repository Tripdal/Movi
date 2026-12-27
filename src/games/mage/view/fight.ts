import { AdditiveBlending, CylinderGeometry, Group, Mesh, MeshBasicMaterial, Sprite, SpriteMaterial, Vector3, type Camera, type Object3D, type Scene } from 'three';
import { scorch, target, type Energy } from '../../../engine/fx/energy';
import type { Particles } from '../../../engine/fx/particles';
import { Ribbon } from '../../../engine/fx/ribbon';
import type { Hero } from '../../../engine/hero/hero';
import { damp } from '../../../engine/stage';
import type { Attack, Battle, BattleEvent, Enemy } from '../rules/battle';
import type { Gloomling, Nursery } from './gloomling';
import { medal } from './glyphs';
import type { Hud } from './hud';
import type { Sounds } from './sounds';
import type { Armoury } from './armoury';
import type { SpellShow } from './spellShow';
import { groundY } from './world';

interface Actor {
  enemy: Enemy;
  body: Gloomling;
  sign: Sprite;
  seen: number;
}

export interface FightParts {
  scene: Scene;
  camera: Camera;
  hero: Hero;
  nursery: Nursery;
  show: SpellShow;
  particles: Particles;
  sounds: Sounds;
  hud: Hud;
  armoury: Armoury;
}

/** Paints one battle: who hops where, what flies, and what the hero feels. */
export class Fight {
  private readonly actors = new Map<number, Actor>();
  private readonly mark: Energy = target('#ff5a36');
  private readonly bar: Mesh<CylinderGeometry, MeshBasicMaterial>;
  private readonly wave = new Ribbon('#c07dff', 0.24, 0.2);
  private readonly shot = new Group();
  private stains: { mesh: Energy; left: number }[] = [];
  private readonly beam: Mesh<CylinderGeometry, MeshBasicMaterial>;
  private readonly cover: Object3D | null;
  /** The friend that is left when the boss has given up. */
  friend: Gloomling | null = null;
  /** Show the shape above an enemy after this many seconds. */
  signAfter = 0.6;

  constructor(private readonly parts: FightParts, readonly battle: Battle, private readonly origin: Vector3, rock: Object3D) {
    const { scene } = parts;
    this.mark.visible = false;
    this.mark.renderOrder = 3;
    // A ribbon at head height around the hero: stay below it.
    this.bar = new Mesh(new CylinderGeometry(0.95, 0.95, 0.16, 48, 1, true), new MeshBasicMaterial({ color: '#ff5a36', transparent: true, opacity: 0.7, side: 2, depthWrite: false }));
    this.bar.visible = false;
    this.shot.visible = false;
    // The look of a creature: a cone of pale light.
    const cone = new CylinderGeometry(0.12, 1.5, 1, 24, 1, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2);
    this.beam = new Mesh(cone, new MeshBasicMaterial({ color: '#e6ff7a', transparent: true, opacity: 0, side: 2, depthWrite: false, blending: AdditiveBlending, fog: false }));
    this.beam.visible = false;
    this.cover = battle.style === 'shadow' ? rock.clone() : null;
    if (this.cover) {
      this.cover.position.set(origin.x, origin.y - 0.06, origin.z - 0.95);
      this.cover.scale.set(1.15, 1.25, 0.8);
      scene.add(this.cover);
    }
    scene.add(this.beam, this.mark, this.bar, this.wave.mesh, this.shot);
  }

  /** Where an enemy stands in the world. */
  place(enemy: Enemy): Vector3 {
    const [x, z] = [this.origin.x + enemy.x, this.origin.z - enemy.ahead];
    return new Vector3(x, groundY(x, z), z);
  }

  aim(enemy: Enemy): Vector3 {
    const body = this.actors.get(enemy.id)?.body;
    return body ? body.face() : this.place(enemy).add(new Vector3(0, 0.5, 0));
  }

  handle(event: BattleEvent, heroAt: Vector3): void {
    const { sounds, hero, show, particles, hud, scene, nursery } = this.parts;
    const ground = this.origin.y;
    switch (event.type) {
      case 'arrive': {
        const { enemy } = event;
        const body = nursery.make(enemy.kind);
        const sign = new Sprite(new SpriteMaterial({ map: medal(enemy.fears), depthTest: false, transparent: true, opacity: 0, fog: false }));
        sign.renderOrder = 20;
        scene.add(body.root, sign);
        this.actors.set(enemy.id, { enemy, body, sign, seen: 0 });
        body.say('laugh', 1.3);
        sounds.voice(enemy.kind, 'hello');
        particles.burst({ at: this.place(enemy).add(new Vector3(0, 0.2, 0)), count: 10, sprite: 'smoke', light: false, colour: ['#8a5c96', '#6b4379'], speed: 1.2, size: 0.4, grow: 1.8, life: 0.6, drag: 3, alpha: 0.7 });
        break;
      }
      case 'hit': {
        const actor = this.actors.get(event.enemy.id);
        if (!actor) break;
        const at = actor.body.face();
        show.impact(at, event.spell, event.strong, ground);
        actor.body.hurt(event.strong);
        sounds.hit(event.spell?.id ?? null, event.strong);
        if (event.enemy.life > 0) sounds.voice(event.enemy.kind, event.strong ? 'ouch' : 'laugh');
        break;
      }
      case 'pop': {
        const actor = this.actors.get(event.enemy.id);
        if (!actor) break;
        this.actors.delete(event.enemy.id);
        scene.remove(actor.sign);
        const at = actor.body.face();
        const hat = actor.body.dropHat();
        const wind = event.enemy.fears === 'wind';
        if (hat) show.toss(hat, new Vector3((Math.random() - 0.5) * 3, wind ? 7.5 : 4.5, wind ? -5 : -1.2), ground);
        show.pop(at, event.enemy.kind === 'boss');
        sounds.pop();
        if (event.enemy.kind === 'boss') {
          // Old Grumble shrinks to a friendly little puddle.
          this.friend = actor.body;
          actor.body.say('laugh', 99);
        } else scene.remove(actor.body.root);
        this.endAttack();
        break;
      }
      case 'attack': {
        const { attack } = event;
        sounds.warn(attack.answer);
        sounds.voice(attack.from.kind, 'attack');
        const at = new Vector3(this.origin.x + attack.x, ground + 0.05, this.origin.z);
        const low = attack.answer !== 'duck';
        this.mark.visible = low;
        this.bar.visible = !low && attack.kind !== 'gaze';
        this.mark.position.copy(at);
        this.mark.scale.setScalar(attack.kind === 'splash' ? 0.85 : 0.62);
        if (attack.kind !== 'swoop' && attack.kind !== 'sweep' && attack.kind !== 'gaze') this.load(attack);
        break;
      }
      case 'avoided':
        this.land(event.attack, event.by === 'shield' || event.by === 'blade' ? heroAt : null);
        if (event.by === 'shield') {
          show.shieldHit();
          sounds.blocked();
        } else if (event.by === 'blade') {
          sounds.clang();
          show.impact(this.parts.armoury.tip(), null, true, ground);
          hero.show('grin', 1);
        } else {
          sounds.whoosh();
          hero.show('grin', 1.2);
        }
        this.endAttack();
        break;
      case 'splat':
        this.land(event.attack, null);
        sounds.splat();
        hero.bonk();
        hud.splat();
        this.actors.get(event.attack.from.id)?.body.say('laugh', 1.4);
        particles.burst({ at: heroAt.clone().add(new Vector3(0, 0.8, 0)), count: 26, sprite: 'drop', light: false, colour: ['#5c3568', '#33213f', '#9a62a6'], speed: 2.8, push: new Vector3(0, 1.6, 0.5), size: 0.17, grow: 0.6, life: 0.8, gravity: 8 });
        show.shake = 0.8;
        this.endAttack();
        break;
      case 'wave':
        show.wave(heroAt, this.colour, ground);
        sounds.wave();
        break;
      case 'throw':
      case 'bounce':
        show.dagger(this.parts.armoury.spare(), this.from(), this.aim(event.enemy), 0.32, event.type === 'bounce');
        sounds.dagger();
        if (event.type === 'bounce') this.actors.get(event.enemy.id)?.body.say('laugh', 1.2);
        break;
    }
  }

  /** Colour of the magic sword. */
  colour = '#ffb347';
  /** Where daggers start. The game says which hand throws. */
  from: () => Vector3 = () => this.origin;

  private load(attack: Attack): void {
    this.shot.clear();
    if (attack.kind === 'roll') {
      // It throws its own straw. The hat of a second straw creature is exactly the right thing.
      const hat = this.parts.nursery.make('straw').dropHat();
      if (hat) {
        hat.position.set(0, -0.12, 0);
        this.shot.add(hat);
      }
    } else {
      this.shot.add(this.parts.nursery.make('umbrella').inkBall());
    }
  }

  private endAttack(): void {
    this.mark.visible = this.bar.visible = this.shot.visible = this.beam.visible = false;
    this.wave.clear();
    this.parts.hud.warn(null);
  }

  /** What was thrown reaches the ground or the shield. */
  private land(attack: Attack, shield: Vector3 | null): void {
    const { particles, scene } = this.parts;
    const at = shield ? shield.clone().add(new Vector3(0, 0.7, -0.95)) : new Vector3(this.origin.x + attack.x, this.origin.y + 0.1, this.origin.z);
    if (attack.answer === 'duck') return;
    const straw = attack.kind === 'roll';
    particles.burst({
      at, count: straw ? 22 : 26, sprite: straw ? 'streak' : 'drop', light: false, colour: straw ? ['#f3cf6b', '#e2b24a', '#ffe08c'] : ['#5c3568', '#33213f', '#9a62a6'],
      speed: 2.6, push: new Vector3(0, 1.8, shield ? -2 : 0), size: 0.16, grow: 0.7, life: 0.8, gravity: 7, spin: straw ? 6 : 0,
    });
    if (straw || shield) return;
    const stain = scorch('#33213f');
    stain.position.copy(at).setY(this.origin.y + 0.035);
    stain.scale.setScalar(attack.kind === 'splash' ? 1.25 : 0.75);
    scene.add(stain);
    this.stains.push({ mesh: stain, left: 4 });
  }

  update(real: number, heroAt: Vector3): void {
    // Slow time is for everybody except the hero.
    const dt = this.battle.slow > 0 ? real * 0.4 : real;
    const { camera, hud } = this.parts;
    const { battle } = this;
    const { attack } = battle;
    for (const { enemy, body, sign } of this.actors.values()) {
      const at = this.place(enemy);
      const arriving = enemy.arriving / 1.1;
      const mine = attack?.from === enemy ? attack : null;
      const done = mine ? 1 - mine.left / mine.total : 0;
      let hover = 0;
      if (mine?.kind === 'swoop' && done > 0.55) {
        // It dives over the head of the hero and turns back.
        const k = Math.min(1.15, (done - 0.55) / 0.45);
        at.lerp(new Vector3(heroAt.x, at.y, heroAt.z - 0.35), k ** 1.6);
        hover = 1.3 * Math.sin(Math.min(1, k * 1.1) * Math.PI) + 0.35 * k;
      }
      at.z -= arriving * 5;
      body.hover = damp(body.hover, hover, 14, dt);
      const p = body.root.position;
      const speed = mine?.kind === 'swoop' ? 22 : 7;
      p.set(damp(p.x || at.x, at.x, speed, dt), at.y, p.z === 0 ? at.z : damp(p.z, at.z, speed, dt));
      // Whoever is sneaked up on looks the other way, most of the time.
      const away = battle.style === 'shadow' && arriving === 0 && !mine && !(attack?.kind === 'gaze' && attack.left < attack.total * 0.75);
      const wanted = away ? Math.PI * 0.86 * (p.x >= heroAt.x ? 1 : -1) : Math.atan2(heroAt.x - p.x, heroAt.z - p.z) * 0.7;
      body.root.rotation.y = damp(body.root.rotation.y, wanted, 9, dt);
      body.update(dt, { arriving, windUp: mine && done < 0.9 ? done : 0, dizzy: enemy.dizzy > 0 });
      this.sign(enemy, body, sign, dt, !battle.watched);
    }
    this.friend?.update(dt, { arriving: 0.5 + 0.5 * Math.sin(performance.now() / 260), windUp: 0, dizzy: false });
    if (this.friend) {
      const { root } = this.friend;
      root.scale.setScalar(damp(root.scale.x, 0.5, 2.5, dt));
      root.position.x = damp(root.position.x, this.origin.x + 1.5, 2.5, dt);
      root.position.z = damp(root.position.z, this.origin.z - 1.6, 2.5, dt);
      root.position.y = groundY(root.position.x, root.position.z) + Math.abs(Math.sin(performance.now() / 230)) * 0.22;
    }

    if (attack) this.fly(attack, heroAt, dt);
    const u = this.mark.material.uniforms;
    u['time']!.value += dt;
    if (attack) {
      const left = Math.max(0, attack.left / attack.total);
      u['power']!.value = 1 - left;
      hud.warn(attack.answer === 'duck' ? 'duckStart' : attack.answer === 'block' ? 'block' : heroAt.x > this.origin.x + 0.15 ? 'dodgeLeft' : 'dodgeRight', left);
      this.bar.position.set(heroAt.x, this.origin.y + 1.02 + left * 0.35, heroAt.z);
      this.bar.material.opacity = 0.25 + 0.4 * (1 - left) + 0.12 * Math.sin(attack.left * 9);
    }
    this.wave.update(dt, camera);
    for (const s of this.stains) {
      s.left -= dt;
      s.mesh.material.uniforms['power']!.value = Math.min(0.85, s.left);
      if (s.left <= 0) this.parts.scene.remove(s.mesh);
    }
    this.stains = this.stains.filter((s) => s.left > 0);
  }

  private sign(enemy: Enemy, body: Gloomling, sign: Sprite, dt: number, useful: boolean): void {
    const actor = this.actors.get(enemy.id)!;
    actor.seen += dt;
    const map = medal(enemy.fears);
    if (sign.material.map !== map) {
      sign.material.map = map;
      actor.seen = 0;
    }
    const shown = useful && actor.seen > this.signAfter && enemy.arriving === 0 && enemy.dizzy === 0;
    sign.material.opacity = damp(sign.material.opacity, shown ? 1 : 0, 9, dt);
    const boss = enemy.kind === 'boss';
    const size = (boss ? 1.25 : 0.62) * (0.85 + 0.15 * sign.material.opacity + 0.03 * Math.sin(actor.seen * 3));
    sign.scale.setScalar(size);
    const p = body.root.position;
    // The boss is tall. His sign floats beside him, so it stays inside the picture.
    sign.position.set(p.x + (boss ? 2.0 : 0), p.y + (boss ? 2.1 : body.top + body.hover + 0.42), p.z + (boss ? 0.9 : 0));
  }

  private fly(attack: Attack, heroAt: Vector3, dt: number): void {
    const { particles } = this.parts;
    const done = 1 - attack.left / attack.total;
    const from = this.aim(attack.from);
    const to = new Vector3(this.origin.x + attack.x, this.origin.y + 0.2, this.origin.z);
    // The last part of the time belongs to the flight. Before that, the creature gets ready.
    const k = (done - 0.5) / 0.5;
    if (attack.kind === 'swoop') return;
    if (attack.kind === 'gaze') {
      const { beam } = this;
      beam.visible = true;
      beam.position.copy(from);
      const goal = new Vector3(heroAt.x + Math.sin(done * 9) * 0.5 * (1 - done), this.origin.y + 1.1, heroAt.z);
      beam.lookAt(goal);
      beam.scale.set(1, 1, from.distanceTo(goal) + 1);
      beam.material.opacity = 0.2 * Math.max(0, Math.min(1, (done - 0.3) * 4));
      return;
    }
    if (attack.kind === 'sweep') {
      if (k < 0) return;
      const z = from.z + (heroAt.z + 0.6 - from.z) * Math.min(1.1, k);
      const points = Array.from({ length: 22 }, (_, i) => {
        const a = (i / 21 - 0.5) * 2;
        return new Vector3(heroAt.x + a * 2.7, this.origin.y + 1.12 + 0.05 * Math.sin(i + done * 40), z - (1 - a * a) * -0.7);
      });
      this.wave.set(points);
      particles.burst({ at: points[Math.floor(Math.random() * 22)]!, count: 2, sprite: 'smoke', light: false, colour: ['#7c4a86', '#a678b4'], speed: 0.6, size: 0.35, grow: 1.6, life: 0.4, alpha: 0.6 });
      return;
    }
    this.shot.visible = k > 0;
    if (k <= 0) return;
    const e = Math.min(1, k);
    if (attack.kind === 'splash') {
      const up = from.clone().add(new Vector3(0, 6, 1));
      if (e < 0.35) this.shot.position.lerpVectors(from, up, e / 0.35);
      else this.shot.position.lerpVectors(to.clone().setY(this.origin.y + 7), to, ((e - 0.35) / 0.65) ** 1.7);
      this.shot.scale.setScalar(2.3);
    } else {
      this.shot.position.lerpVectors(from, to, e);
      this.shot.position.y += attack.kind === 'roll' ? Math.abs(Math.sin(e * Math.PI * 3)) * 0.35 * (1 - e) + 0.12 : Math.sin(e * Math.PI) * 1.1;
      this.shot.scale.setScalar(attack.kind === 'roll' ? 0.85 : 1);
    }
    this.shot.rotation.x += dt * 9;
    if (attack.kind !== 'roll') particles.burst({ at: this.shot.position, count: 1, sprite: 'drop', light: false, colour: ['#5c3568', '#7c4a86'], speed: 0.4, size: 0.12, life: 0.5, gravity: 5 });
    else particles.burst({ at: this.shot.position, count: 1, sprite: 'streak', light: false, colour: ['#f3cf6b', '#ffe08c'], speed: 0.9, size: 0.14, life: 0.5, gravity: 4, spin: 5 });
  }

  dispose(): void {
    const { scene } = this.parts;
    this.endAttack();
    if (this.cover) scene.remove(this.cover);
    scene.remove(this.beam, this.mark, this.bar, this.wave.mesh, this.shot, ...this.stains.map((s) => s.mesh));
    for (const { body, sign } of this.actors.values()) scene.remove(body.root, sign);
    if (this.friend) scene.remove(this.friend.root);
  }
}
