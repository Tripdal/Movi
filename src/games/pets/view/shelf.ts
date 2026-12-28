import { Box3, Group, Vector3, type Object3D, type Scene } from 'three';
import { damp } from '../../../engine/stage';
import type { HandNow, Hands } from './hands';
import type { Thing, Things } from './things';

/** A hand rests on a thing this long to take it. */
const TAKE_SECONDS = 0.35;
/** How close a hand has to be, as a share of the height of the picture. */
const REACH = 0.125;
const STAND = 0.25;

export interface Item {
  name: Thing;
  object: Group;
  home: Vector3;
  /** `free` things are moved by the story. */
  state: 'home' | 'hand' | 'free';
  hand: HandNow | null;
  /** Seconds a hand has been near. */
  near: number;
  /** Half its height, so it stands on things and does not sink in. */
  low: number;
}

/** Three little crates in front of the pet with things to take. */
export class Shelf {
  items: Item[] = [];
  onTake: (item: Item) => void = () => undefined;
  onBack: (item: Item) => void = () => undefined;
  /** Shakes the thing that the pet is dreaming of. */
  hint: Thing | null = null;
  private readonly stands: Group[] = [];
  private up = 0;
  private wanted = 0;
  private lost = 0;
  private t = 0;

  constructor(private readonly scene: Scene, private readonly things: Things, crate: Object3D) {
    const size = new Box3().setFromObject(crate).getSize(new Vector3());
    for (let i = 0; i < 3; i++) {
      const stand = new Group().add(crate.clone());
      stand.scale.setScalar(STAND / size.y);
      stand.rotation.y = [0.35, -0.12, -0.4][i]!;
      stand.visible = false;
      this.stands.push(stand);
      scene.add(stand);
    }
  }

  show(names: readonly Thing[], places: readonly [x: number, z: number][] = [[-0.52, 0.62], [0, 0.82], [0.52, 0.62]]): void {
    this.clear();
    this.wanted = 1;
    this.up = 0;
    this.hint = null;
    this.items = names.map((name, i) => {
      const object = this.things.make(name);
      const box = new Box3().setFromObject(object);
      const [x, z] = names.length === 1 && places.length === 3 ? [0.5, 0.5] : names.length === 2 && places.length === 3 ? places[i * 2]! : places[i]!;
      object.position.set(x, -0.5, z);
      this.scene.add(object);
      return { name, object, home: new Vector3(x, STAND - box.min.y + 0.012, z), state: 'home' as const, hand: null, near: 0, low: -box.min.y };
    });
  }
  hide(): void {
    this.wanted = 0;
    for (const item of this.items) if (item.state === 'hand') this.release(item);
  }
  clear(): void {
    for (const item of this.items) {
      if (item.hand) item.hand.pose = 'open';
      if (item.object.parent === this.scene) this.scene.remove(item.object);
    }
    this.items = [];
    this.wanted = 0;
  }

  get held(): Item | null {
    return this.items.find((i) => i.state === 'hand') ?? null;
  }

  /** The hand lets go. The story decides what happens to the thing. */
  release(item: Item, next: Item['state'] = 'home'): void {
    if (item.hand) item.hand.pose = 'open';
    item.hand = null;
    item.state = next;
    item.near = 0;
  }

  update(dt: number, hands: Hands): void {
    this.t += dt;
    this.up = damp(this.up, this.wanted, 7, dt);
    if (this.wanted === 0 && this.up < 0.02 && this.items.length) this.clear();
    const down = (1 - this.up) * 0.55;
    this.stands.forEach((stand, i) => {
      const item = this.items[i];
      stand.visible = !!item && this.up > 0.02;
      if (item) stand.position.set(item.home.x, -down, item.home.z);
    });
    const { held } = this;
    for (const item of this.items) {
      const { object, home } = item;
      if (item.state === 'home') {
        const wish = this.hint === item.name ? Math.abs(Math.sin(this.t * 5)) * 0.05 : 0;
        object.position.lerp(home.clone().add(new Vector3(0, wish + Math.sin(this.t * 2 + home.x * 3) * 0.006 - down, 0)), 1 - Math.exp(-dt * 11));
        object.rotation.y = damp(object.rotation.y, Math.sin(this.t * 0.8 + home.x) * 0.3, 6, dt);
        object.rotation.z = damp(object.rotation.z, 0, 8, dt);
        const hand = held || this.wanted === 0 || this.up < 0.8 ? undefined : hands.all.find((h) => h.seen && hands.distance(h, object.position) < REACH);
        item.near = hand ? item.near + dt : Math.max(0, item.near - dt * 2);
        object.scale.setScalar(damp(object.scale.x, 1 + Math.min(1, item.near / TAKE_SECONDS) * 0.3, 14, dt));
        if (hand && item.near >= TAKE_SECONDS) {
          item.state = 'hand';
          item.hand = hand;
          hand.pose = item.name === 'sponge' ? 'scrub' : 'carry';
          this.lost = 0;
          this.onTake(item);
        }
      } else if (item.state === 'hand') {
        const hand = item.hand!;
        const at = hand.at.clone();
        if (item.name === 'sponge') at.addScaledVector(hand.touch?.normal ?? new Vector3(0, 0, 1), -0.045);
        else at.y += item.low + 0.028;
        object.position.lerp(at, 1 - Math.exp(-dt * 32));
        object.scale.setScalar(damp(object.scale.x, 1, 10, dt));
        object.rotation.z = damp(object.rotation.z, -hand.velocity.x * 0.16, 9, dt);
        if (item.name === 'sponge') object.quaternion.slerp(hand.group.quaternion, 1 - Math.exp(-dt * 12));
        // A hand that is gone for a moment is only hidden. After that the thing goes home by itself.
        this.lost = hand.seen ? 0 : this.lost + dt;
        if (this.lost > 0.9) {
          this.release(item);
          this.onBack(item);
        }
      }
    }
  }
}
