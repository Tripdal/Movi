import { Group, type Mesh, type MeshStandardMaterial, type Object3D, Vector3 } from 'three';
import { mergeStill } from '../../../engine/merge';
import { seeded } from '../../../engine/scatter';
import { LOOP, near, pathShare, roadX, TURN, AHEAD } from './terrain';
import type { Planter } from './world';

/** Which countryside is where along the loop, in metres. */
const FIELDS = 45;
const ORCHARD = 125;
const HAMLET = 200;
/** How much blossom is in the air. */
export const blossom = (z: number) => near(z, ORCHARD, 44);

const BUILDINGS: { part: 'windmill' | 'cottage'; x: number; z: number; turn: number; size: number; room: number }[] = [
  { part: 'windmill', x: -15.5, z: -82, turn: 0.45, size: 1.35, room: 5 },
  { part: 'cottage', x: 9.8, z: -HAMLET + 10, turn: -0.5, size: 1.15, room: 3.6 },
  { part: 'cottage', x: -9.5, z: -HAMLET - 8, turn: 0.62, size: 1.05, room: 3.4 },
  { part: 'windmill', x: 19, z: -HAMLET - 26, turn: -0.5, size: 1.2, room: 4.5 },
];

export function plantMeadow({ put, take, free, random }: Planter): void {
  for (const { x, z, room } of BUILDINGS) take(x, z, room);
  // Fences keep the fields apart from the path. They make the speed visible.
  for (let z = -2; z > -LOOP; z -= 2.15) {
    for (const side of [-1, 1]) {
      const share = Math.sin(z * TURN * 9 + side) + 0.35;
      if (share < 0 || (near(z, HAMLET, 26) > 0.5 && side > 0)) continue;
      const x = roadX(z) + side * 3.75;
      put('sunny', 'picket', x, z, { sink: 0.02, turn: Math.PI / 2 + Math.atan2(roadX(z - 1) - roadX(z + 1), 2) });
      take(x, z, 0.5);
    }
  }
  // Rows of sunflowers.
  for (let z = -FIELDS + 38; z > -FIELDS - 38; z -= 1.5) {
    for (const side of [-1, 1]) {
      for (let row = 0; row < 3; row++) {
        if (random() < 0.2 || near(z, FIELDS, 40) < 0.4) continue;
        const at = -z % LOOP;
        put('sunny', 'sunflower', roadX(z) + side * (5.3 + row * 1.7) + (random() - 0.5) * 0.4, -at + (row % 2) * 0.7, { size: 0.85 + random() * 0.35, sink: 0, turn: (random() - 0.5) * 0.9 });
      }
    }
  }
  // An orchard in blossom, planted in lines. Everywhere else trees stand as they like.
  for (let z = -ORCHARD + 36; z > -ORCHARD - 36; z -= 6.2) {
    for (const side of [-1, 1]) for (const row of [0, 1]) {
      const x = roadX(z) + side * (6.4 + row * 5.8);
      put('sunny', 'puff-c', x, z - row * 3, { size: 0.95 + random() * 0.25 });
      take(x, z - row * 3, 1.6);
    }
  }
  for (let i = 0; i < 900; i++) {
    const z = -random() * LOOP;
    const off = 6.5 + random() ** 1.2 * 32;
    const x = roadX(z) + (random() < 0.5 ? -1 : 1) * off;
    if (!free(x, z, 1.9) || (off < 15 && near(z, FIELDS, 44) > 0.2) || random() < 0.45) continue;
    put('sunny', random() < 0.62 ? 'puff-a' : 'puff-b', x, z, { size: 0.85 + random() * 0.55 });
    take(x, z, 1.9);
  }
  for (let i = 0; i < 34; i++) {
    const z = -random() * LOOP;
    const x = roadX(z) + (random() < 0.5 ? -1 : 1) * (5.2 + random() * 9);
    if (!free(x, z, 1) || near(z, FIELDS, 40) > 0.3) continue;
    put('sunny', 'hay', x, z, { size: 0.95 + random() * 0.3 });
    take(x, z, 0.9);
  }
  const small = ['bush-a', 'rock-a', 'bush-a', 'rock-c', 'mushroom', 'bush-a'];
  for (let i = 0; i < 260; i++) {
    const z = -random() * LOOP;
    const x = roadX(z) + (random() < 0.5 ? -1 : 1) * (4.4 + random() ** 1.5 * 10);
    if (!free(x, z, 0.4)) continue;
    const part = small[Math.floor(random() * small.length)]!;
    put('nature', part, x, z, { size: part === 'mushroom' ? 1.1 + random() : 0.55 + random() * 0.6, sink: part.startsWith('rock') ? 0.12 : 0.03 });
    if (part !== 'mushroom') take(x, z, 0.5);
  }
  for (let i = 0; i < 620; i++) {
    const middle = -Math.floor(random() * 110) * (LOOP / 110);
    const family = seeded(Math.round(-middle * 10) + 77);
    const x = roadX(middle) + (family() < 0.5 ? -1 : 1) * (2.9 + family() * 3.2) + (random() - 0.5) * 1.8;
    const z = middle - random() * 1.8;
    if (pathShare(x, z) > 0.1) continue;
    put('nature', ['flowers-a', 'flowers-b', 'flowers-c'][Math.floor(family() * 3)]!, x, z, { size: 1 + random() * 0.6, sink: 0 });
  }
}

/** Windmills that turn, cottages and hot-air balloons. */
export class Hamlet {
  private readonly sails: Object3D[] = [];
  private readonly balloons: { group: Group; home: Vector3; phase: number }[] = [];
  readonly houses: Group[] = [];

  constructor(sunny: Object3D, private readonly add: (thing: Object3D) => void, height: (x: number, z: number) => number) {
    const shared = new Map<string, MeshStandardMaterial>();
    const still = (name: string, turn = 0, size = 1) => {
      const part = sunny.getObjectByName(name);
      if (!part) throw new Error(`The model has no part called ${name}.`);
      const holder = new Group();
      holder.add(part.clone());
      holder.rotation.y = turn;
      holder.scale.setScalar(size);
      return mergeStill([holder], shared);
    };
    for (const { part, x, z, turn, size } of BUILDINGS) {
      for (const shift of z > -AHEAD ? [0, -LOOP] : [0]) {
        const holder = new Group();
        holder.add(still(part));
        if (part === 'windmill') {
          const sails = still('windmill-sails');
          sails.position.set(0, 6.15, 1.9);
          this.sails.push(sails);
          holder.add(sails);
        }
        holder.position.set(x, height(x, z) - 0.15, z + shift);
        holder.rotation.y = turn;
        holder.scale.setScalar(size);
        this.add(holder);
        this.houses.push(holder);
      }
    }
    for (const [x, y, z, size, colour] of [[-21, 8.5, -58, 0.95, '#ffffff'], [27, 11, -78, 1.1, '#8fd8ff'], [7, 17, -104, 1.1, '#ffe48a']] as const) {
      const group = still('balloon', x, size);
      for (const m of group.children as Mesh[]) {
        m.castShadow = false;
        if (!m.name.startsWith('stripes')) continue;
        m.material = (m.material as MeshStandardMaterial).clone();
        (m.material as MeshStandardMaterial).color.set(colour);
      }
      this.add(group);
      this.balloons.push({ group, home: new Vector3(x, y, z), phase: x });
    }
    for (const material of shared.values()) material.envMapIntensity = 0.95;
  }

  update(dt: number, t: number, focus: Vector3): void {
    for (const s of this.sails) s.rotation.z += dt * 0.55;
    // Balloons travel with the hero, much slower than the land, like everything that is far away.
    for (const { group, home, phase } of this.balloons) {
      group.position.set(home.x + focus.x * 0.6 + Math.sin(t * 0.07 + phase) * 4, home.y + Math.sin(t * 0.4 + phase) * 0.8, focus.z + home.z);
      group.rotation.y = Math.sin(t * 0.1 + phase) * 0.5;
    }
  }
}
