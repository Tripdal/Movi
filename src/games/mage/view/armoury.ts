import { Color, Quaternion, Vector3, type Mesh, type Camera, type MeshStandardMaterial, type Object3D, type Scene } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { Particles } from '../../../engine/fx/particles';
import { Ribbon } from '../../../engine/fx/ribbon';
import { Sweep } from '../../../engine/fx/sweep';
import type { Hero } from '../../../engine/hero/hero';
import type { PlayerInput, Side } from '../../../tracking/api';
import type { Style } from '../rules/spells';

const UP = new Vector3(0, 1, 0);
const EMBER = '#ffb347';

/** What the hero holds, and how it follows the real hand. */
export class Armoury {
  private readonly tools: Record<Style, Object3D>;
  private readonly sweep = new Sweep(EMBER, 0.24);
  /** The light around the blade. */
  private readonly halo = new Ribbon(EMBER, 0.15, 9);
  private readonly blade: MeshStandardMaterial[] = [];
  private style: Style = 'mage';
  private shown = true;
  private glow = 0;
  private colour = '';

  constructor(scene: Scene, tools: GLTF, private readonly hero: Hero, private readonly particles: Particles) {
    const take = (name: string) => tools.scene.getObjectByName(name)!.clone();
    this.tools = { mage: take('wand'), sword: take('sword'), shadow: take('dagger') };
    this.tools.sword.scale.setScalar(0.86);
    this.tools.shadow.scale.setScalar(0.95);
    this.tools.sword.traverse((o) => {
      const mesh = o as Mesh<Mesh['geometry'], MeshStandardMaterial>;
      if (!mesh.isMesh || mesh.material.name !== 'glowBlade') return;
      mesh.material = mesh.material.clone();
      this.blade.push(mesh.material);
    });
    scene.add(this.sweep.mesh, this.halo.mesh);
    this.hold('mage', 'right');
  }

  hold(style: Style, side: Side): void {
    this.style = style;
    for (const [id, tool] of Object.entries(this.tools)) {
      if (id === style) this.hero.grips[side].add(tool);
      else tool.removeFromParent();
      tool.visible = this.shown;
    }
  }

  show(shown: boolean): void {
    this.shown = shown;
    this.tools[this.style].visible = shown;
  }

  /** A dagger that flies on its own. */
  spare(): Object3D {
    const dagger = this.tools.shadow.clone();
    dagger.visible = true;
    return dagger;
  }

  /** Call after the hero has moved. `charge` is 0 to 1. */
  update(dt: number, input: PlayerInput, charge: number, camera: Camera): void {
    const { hero, particles } = this;
    const tool = this.tools[this.style];
    if (this.style !== 'sword') this.halo.mesh.visible = false;
    if (this.style === 'mage') return;
    const { sword } = input;
    const side = this.style === 'sword' ? sword.hand : input.drawing.hand;
    if (tool.parent !== hero.grips[side]) this.hold(this.style, side);
    if (this.style === 'shadow') return;

    // The blade follows the measured angle exactly. It leans a little into the picture, so it never looks flat.
    const grip = hero.grips[side];
    const way = new Vector3(Math.cos(sword.angle), Math.sin(sword.angle), -0.28).normalize();
    grip.parent!.updateWorldMatrix(true, false);
    const hand = grip.parent!.getWorldQuaternion(new Quaternion());
    grip.quaternion.copy(hand.invert().multiply(new Quaternion().setFromUnitVectors(UP, way)));
    grip.updateWorldMatrix(false, true);
    const hilt = tool.localToWorld(new Vector3(0, 0.34, 0));
    const tip = tool.localToWorld(new Vector3(0, 1.12, 0));
    const speed = input.state.hands[side].visible ? input.state.hands[side].speed : 0;
    this.sweep.add(hilt, tip, Math.min(1, Math.max(0, speed - 1.6) / 3.5));
    this.sweep.update(dt);

    const [low, high] = [tool.localToWorld(new Vector3(0, 0.16, 0)), tool.localToWorld(new Vector3(0, 1.2, 0))];
    this.halo.set(Array.from({ length: 9 }, (_, i) => low.clone().lerp(high, i / 8)));
    this.halo.power = 0.55 + this.glow * 0.5;
    this.halo.update(dt, camera);

    const colour = sword.colour ?? EMBER;
    this.glow += (charge * charge - this.glow) * (1 - Math.exp(-5 * dt));
    if (colour !== this.colour) {
      this.colour = colour;
      this.sweep.colour = colour;
      this.halo.colour = colour;
      for (const m of this.blade) {
        m.emissive.set(colour);
        m.color.copy(new Color(colour).lerp(new Color('#ffffff'), 0.5));
      }
    }
    const pulse = this.glow * (0.8 + 0.4 * Math.sin(performance.now() / 130));
    for (const m of this.blade) m.emissiveIntensity = 1.5 + pulse * 2.4;
    if (Math.random() < dt * (6 + 50 * this.glow)) {
      particles.burst({ at: hilt.clone().lerp(tip, Math.random()), count: 1, sprite: this.glow > 0.5 ? 'spark' : 'glow', colour: [colour, '#fff3d0'], speed: 0.25, push: new Vector3(0, 0.4, 0), size: 0.07 + 0.08 * this.glow, life: 0.6 });
    }
  }

  /** Where the blade is now, for sparks. */
  tip(): Vector3 {
    return this.tools[this.style].localToWorld(new Vector3(0, 0.95, 0));
  }
}
