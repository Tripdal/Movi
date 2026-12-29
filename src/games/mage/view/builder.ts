import { Box3, Plane, Raycaster, Vector2, Vector3, type Group, type PerspectiveCamera, type Scene } from 'three';
import type { Difficulty } from '../../../engine/game';
import type { Particles } from '../../../engine/fx/particles';
import { Ribbon } from '../../../engine/fx/ribbon';
import type { Spot } from '../../../engine/smoothPoint';
import { damp } from '../../../engine/stage';
import { Lifter, type LiftEvent, type LiftHand, type Loose } from '../rules/lifter';

const NORMAL = new Vector3(0, 0, 1);

/** One thing that floats from where it lies to where it belongs. */
export class Carry {
  readonly loose: Loose;
  readonly lifter: Lifter;
  private readonly plane: Plane;
  private readonly ray = new Raycaster();
  private readonly tether = new Ribbon('#ffd98a', 0.045, 0.3);
  private readonly middle: Vector3;
  private readonly rest: Vector3;
  private readonly full: number;
  private t = 0;
  private near = 0;
  /** Where the light of the hand is, in the world. */
  readonly light = new Vector3();
  /** Which of the hands is nearest to the thing. */
  leading = 0;
  /** Middle of the floating thing as we see it. */
  readonly shine = new Vector3();
  lit = false;

  /**
   * `thing` stands where it belongs. It is moved to `start` and waits there. `small` is its size while it is loose,
   * because a whole wall in front of the camera would hide everything else.
   */
  constructor(private readonly scene: Scene, private readonly particles: Particles, readonly thing: Group, readonly ghost: Group, start: Vector3, difficulty: Difficulty, private readonly small: number) {
    thing.visible = true;
    thing.updateWorldMatrix(true, true);
    const box = new Box3().setFromObject(thing);
    this.middle = box.getCenter(new Vector3());
    const half = box.getSize(new Vector3()).multiplyScalar(small / 2);
    this.rest = thing.position.clone();
    this.full = thing.scale.x;
    this.plane = new Plane(NORMAL, -this.middle.z);
    this.loose = { id: thing.name, x: start.x, y: start.y, goal: { x: this.middle.x, y: this.middle.y }, done: false, half: { x: half.x, y: half.y } };
    this.lifter = new Lifter([this.loose], difficulty);
    scene.add(ghost, this.tether.mesh);
    this.show(0, null);
  }

  /** From the screen (0 to 1, from the top left) to the plane where things float. */
  private onPlane(at: { x: number; y: number }, camera: PerspectiveCamera): Vector3 {
    this.ray.setFromCamera(new Vector2(at.x * 2 - 1, 1 - at.y * 2), camera);
    return this.ray.ray.intersectPlane(this.plane, new Vector3()) ?? this.middle.clone();
  }

  update(dt: number, hands: { x: number; y: number; closed: boolean | null; from: Vector3 }[], camera: PerspectiveCamera): LiftEvent[] {
    this.t += dt;
    const lifted: (LiftHand & { from: Vector3 })[] = hands.map((h) => {
      const p = this.onPlane(h, camera);
      return { x: p.x, y: p.y, closed: h.closed, from: h.from };
    });
    const events = this.lifter.update(dt, lifted);
    const { loose, lifter } = this;
    const best = [...lifted].sort((a, b) => Math.hypot(a.x - loose.x, a.y - loose.y) - Math.hypot(b.x - loose.x, b.y - loose.y))[0];
    if (best) this.leading = lifted.indexOf(best);
    this.lit = best !== undefined && !loose.done;
    if (best) this.light.set(best.x, best.y, this.middle.z).lerp(camera.position, 0.42);
    this.show(dt, camera);
    const at = new Vector3(loose.x, loose.y, this.middle.z + 0.5);
    if (best && (lifter.held || lifter.progress > 0.05)) {
      const bow = new Vector3().lerpVectors(best.from, at, 0.5).add(new Vector3(Math.sin(this.t * 3) * 0.25, 0.7, 0));
      this.tether.power = lifter.held ? 1 : lifter.progress * 0.7;
      this.tether.set(Array.from({ length: 24 }, (_, i) => {
        const k = i / 23;
        return new Vector3().lerpVectors(new Vector3().lerpVectors(best.from, bow, k), new Vector3().lerpVectors(bow, at, k), k);
      }));
    } else this.tether.clear();
    this.tether.update(dt, camera);
    if (!loose.done && dt > 0) {
      const beat = 0.8 + 0.2 * Math.sin(this.t * 5) + lifter.progress * 0.5;
      this.particles.burst({ at: this.shine, count: 1, colour: '#ffc65a', speed: 0, size: 1.5 * beat, grow: 1, life: 0.12, alpha: 0.35 });
      if (Math.random() < dt * 34) {
        const a = Math.random() * Math.PI * 2;
        const from = this.shine.clone().add(new Vector3(Math.cos(a) * 0.62, Math.sin(a) * 0.45, 0));
        this.particles.burst({ at: from, count: 1, sprite: 'spark', colour: ['#ffd98a', '#fff0b8'], push: new Vector3(0, 0.5, 0), speed: 0.2, size: 0.12, life: 0.9, swirl: 2 });
      }
    }
    return events;
  }

  private show(dt: number, camera: PerspectiveCamera | null): void {
    const { loose, thing, lifter } = this;
    const far = Math.hypot(loose.x - loose.goal.x, loose.y - loose.goal.y);
    const wanted = loose.done ? 1 : Math.max(0, 1 - far / 3.2) ** 1.5 * 0.8;
    this.near = dt === 0 ? wanted : damp(this.near, wanted, loose.done ? 16 : 7, dt);
    const size = this.full * (this.small + (1 - this.small) * this.near);
    thing.scale.setScalar(size);
    // The model turns around its own foot, so the middle has to be put back where the hand wants it.
    const float = loose.done ? 0 : 1 - this.near;
    const lift = Math.sin(this.t * 2.2) * 0.07 * float;
    const share = size / this.full;
    thing.position.set(
      loose.x - (this.middle.x - this.rest.x) * share,
      loose.y - (this.middle.y - this.rest.y) * share + lift,
      this.middle.z - (this.middle.z - this.rest.z) * share ,
    );
    // Nearer to the camera and smaller at the same time: it looks the same, but nothing can stand in front of it.
    if (camera && !loose.done) {
      const k = 0.42 * (1 - this.near);
      thing.position.lerp(camera.position, k);
      thing.scale.multiplyScalar(1 - k);
      this.shine.copy(new Vector3(loose.x, loose.y + lift, this.middle.z)).lerp(camera.position, k + 0.01);
    }
    thing.rotation.z = Math.sin(this.t * 1.5) * 0.07 * float * (lifter.held ? 1.6 : 1);
    if (loose.done && this.near > 0.985) {
      thing.position.copy(this.rest);
      thing.scale.setScalar(this.full);
      thing.rotation.z = 0;
    }
    this.ghost.visible = !loose.done;
    const glow = 0.2 + 0.12 * Math.sin(this.t * 3.5) + (lifter.held ? 0.15 : 0);
    this.ghost.traverse((o) => {
      const { material } = o as { material?: { opacity: number } };
      if (material) material.opacity = glow;
    });
  }

  /** Where the thing and its place are in the picture, 0 to 1 from the top left. */
  onScreen(camera: PerspectiveCamera): { thing: Spot; goal: Spot } {
    const spot = (v: Vector3): Spot => {
      const p = v.clone().project(camera);
      return { x: (p.x + 1) / 2, y: (1 - p.y) / 2 };
    };
    return { thing: spot(this.shine), goal: spot(this.middle) };
  }

  dispose(): void {
    const { thing } = this;
    thing.position.copy(this.rest);
    thing.scale.setScalar(this.full);
    thing.rotation.z = 0;
    this.scene.remove(this.ghost, this.tether.mesh);
  }
}
