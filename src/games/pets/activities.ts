import { MathUtils, Vector3, type Object3D } from 'three';
import type { Particles } from '../../engine/fx/particles';
import type { Difficulty } from '../../engine/game';
import { until, wait, type Script } from '../../engine/script';
import type { PlayerInput } from '../../tracking/api';
import { CARE, Flick, HIDEOUTS, landing, MOVES, MudSpots, nextHideout, strokeGain, tastes, tray, Tricks, type Move } from './rules/care';
import type { Hat, Star } from './rules/pets';
import type { Wish } from './rules/visit';
import type { Hands } from './view/hands';
import type { HintIcon, Hud } from './view/hud';
import type { Pet } from './view/pet';
import type { Shelf } from './view/shelf';
import type { Sounds } from './view/sounds';
import { Bubble, type Thing, type Things } from './view/things';
import { HIDING, type World } from './view/world';

export type ViewName = 'all' | 'close' | 'wide' | 'above' | 'night';

/** Everything an activity can use. The game fills it in. */
export interface Garden {
  readonly pet: Pet;
  readonly input: PlayerInput;
  readonly difficulty: Difficulty;
  readonly hands: Hands;
  readonly shelf: Shelf;
  readonly things: Things;
  readonly sounds: Sounds;
  readonly hud: Hud;
  readonly particles: Particles;
  readonly world: World;
  readonly random: () => number;
  readonly hats: readonly Hat[];
  add(o: Object3D): void;
  remove(o: Object3D): void;
  view(name: ViewName): void;
  say(key: string, icon?: HintIcon): void;
  cheer(key: string): void;
  /** Whether the pet may play with hands and moves on its own right now. */
  free: boolean;
  /** Called for each move of the child. */
  onMove: ((move: Move) => void) | null;
  wear(hat: Hat): void;
  /** What a hand should go to next. It sparkles when nothing happens for a while. */
  aim: Vector3 | null;
}

/** Where the pet usually sits. */
export const HOME = { x: 0, z: -0.2 };
/** After this many seconds without any success the pet is happy with what it got. Nobody is ever stuck. */
const PATIENCE = 45;
export const PARTY = ['#ffc928', '#ff7a5c', '#58c4f0', '#8fd14f', '#ff9dba', '#b58cf0'];
const HEARTS = ['#ff4a62', '#ff7088', '#ff9d9a'];

export function hearts(g: Garden, at: Vector3, count = 1): void {
  g.particles.burst({ at, count, sprite: 'heart', light: false, colour: HEARTS, size: 0.085, grow: 1.15, life: 1.5, speed: 0.25, push: new Vector3(0, 0.42, 0.1), gravity: -0.1, drag: 0.8, swirl: 0.5 });
}
export function stars(g: Garden, at: Vector3, count = 14, speed = 1.7): void {
  g.particles.burst({ at, count, sprite: 'star', light: false, colour: PARTY, size: 0.11, life: 0.9, speed, drag: 2, spin: 4, gravity: 0.6 });
}
export function dust(g: Garden, at: Vector3, count = 8): void {
  g.particles.burst({ at: at.clone().setY(0.04), count, sprite: 'dust', light: false, colour: '#fff0cf', size: 0.18, grow: 2, life: 0.5, speed: 0.8, drag: 3, alpha: 0.55 });
}

function* run(g: Garden, to: { x: number; z: number }, speed = 1.7): Script {
  const { pet } = g;
  pet.take('stand');
  let step = 0;
  const { id } = pet.kind;
  pet.rolling = id === 'hedgehog' && speed > 1.5;
  const flies = (id === 'owl' || id === 'dragon') && speed > 1.5;
  if (flies) pet.flap = 1;
  for (let left = 6; left > 0; ) {
    const dt: number = yield;
    left -= dt;
    if (flies) pet.altitude = MathUtils.damp(pet.altitude, 0.32, 5, dt);
    if (pet.walk(dt, to, speed)) break;
    step -= dt;
    if (step < 0 && !flies) {
      step = 0.17;
      dust(g, pet.root.position, 2);
    }
  }
  pet.rolling = false;
  pet.flap = 0;
  pet.stop();
  for (let left = 0.5; left > 0 && pet.altitude > 0.02; ) {
    const dt: number = yield;
    left -= dt;
    pet.altitude = MathUtils.damp(pet.altitude, 0, 11, dt);
  }
  pet.altitude = 0;
}
function* turnTo(g: Garden, heading = 0): Script {
  for (let left = 1.2; left > 0; ) {
    const dt: number = yield;
    left -= dt;
    if (g.pet.turnTo(dt, heading)) return;
  }
}
function* land(g: Garden): Script {
  yield* until(() => !g.pet.jumping, 2);
}

/** Runs back to its place and sits down in front of the child. */
export function* comeHome(g: Garden, pose: 'sit' | 'stand' = 'sit'): Script {
  yield* run(g, HOME);
  yield* turnTo(g);
  g.pet.take(pose);
}

function* joy(g: Garden, word?: string): Script {
  const { pet, sounds } = g;
  g.aim = null;
  g.hud.quiet();
  pet.show('joy', 1.4);
  pet.jump(0.24, 0.55);
  sounds.voice(pet.kind, 'joy');
  if (word) g.cheer(word);
  hearts(g, pet.head.clone().add(new Vector3(0, 0.18, 0.05)), 7);
  yield* land(g);
  dust(g, pet.root.position);
}

// --- stroking ----------------------------------------------------------------------------------------------------------
function* strokeWish(g: Garden): Script {
  const { pet, hud, hands, difficulty } = g;
  g.view('close');
  g.free = true;
  g.say('stroke', 'stroke');
  let full = 0;
  let quiet = 0;
  while (full < 1 && quiet < PATIENCE) {
    const dt: number = yield;
    const touching = hands.all.filter((h) => h.seen && h.touch);
    quiet = touching.length ? 0 : quiet + dt;
    for (const hand of touching) full += strokeGain(hand.speed, difficulty) * dt;
    hud.fill(full);
    g.aim = pet.belly ? pet.tummy : pet.head;
    // Halfway it falls on its back and wants its tummy tickled.
    if (full > 0.5 && !pet.belly) {
      pet.belly = true;
      pet.take('lie');
      g.sounds.giggle();
      g.say('tickle', 'stroke');
      hearts(g, pet.head.clone(), 6);
    }
  }
  yield* wait(0.5);
  pet.belly = false;
  pet.take('stand');
  yield* wait(0.6);
}

// --- snacks --------------------------------------------------------------------------------------------------------------
function* eat(g: Garden, food: Object3D): Script {
  const { pet, sounds } = g;
  pet.show('chew', 1.5);
  for (let t = 0, bite = 0; t < 1.2; ) {
    const dt: number = yield;
    t += dt;
    food.position.lerp(pet.mouth.clone().add(new Vector3(0, -0.02, 0.05)), 1 - Math.exp(-dt * 16));
    food.scale.setScalar(Math.max(0.01, 1 - t / 1.15));
    if (t < bite) continue;
    bite += 0.24;
    sounds.munch();
    pet.bounce(0.35);
    g.particles.burst({ at: pet.mouth.clone(), count: 6, sprite: 'dust', light: false, colour: ['#d99a55', '#ffe0a0', '#c8703a'], size: 0.045, grow: 0.8, life: 0.6, speed: 0.6, gravity: 2.2, spin: 3 });
  }
  g.remove(food);
  sounds.gulp();
  pet.show('lick', 0.9);
  yield* wait(0.45);
}

function* feed(g: Garden): Script {
  const { pet, shelf, hands, sounds, difficulty } = g;
  const { likes } = pet.kind;
  g.view('above');
  yield* comeHome(g);
  for (let round = 0; round < 2; round++) {
    shelf.show(tray(likes, g.random));
    g.say('feed');
    sounds.voice(pet.kind, 'ask');
    let fed = false;
    let quiet = 0;
    let wrong = 0;
    while (!fed && quiet < PATIENCE) {
      const dt: number = yield;
      quiet += dt;
      // Who does not find it sees the right snack hopping.
      shelf.hint = quiet > 12 || wrong > 1 ? likes : null;
      const { held } = shelf;
      g.aim = held ? pet.mouth : (shelf.items.find((i) => i.name === likes)?.object.position ?? null);
      pet.curious = held ? 1 : 0.2;
      pet.look = held ? held.object.position : null;
      if (!held) continue;
      g.say('taste');
      if (Math.min(hands.distance(held.hand!, pet.mouth), hands.distance(held.hand!, pet.head)) > 0.17) continue;
      if (tastes(held.name as never, likes, difficulty)) {
        fed = true;
        shelf.release(held, 'free');
        shelf.items = shelf.items.filter((i) => i !== held);
        yield* eat(g, held.object);
        yield* joy(g, 'yum');
      } else {
        // It tastes funny. No harm done.
        wrong++;
        shelf.release(held);
        sounds.voice(pet.kind, 'no');
        g.cheer('yuck');
        pet.show('lick', 1.1);
        pet.shiver = 0.8;
        yield* wait(0.55);
        pet.shiver = 0;
        sounds.back();
        g.say('feed');
      }
    }
    g.hud.fill((round + 1) / 2);
    shelf.hide();
    yield* wait(0.7);
  }
  pet.curious = 0;
  pet.look = null;
}

// --- the ball ------------------------------------------------------------------------------------------------------------
function* fetch(g: Garden): Script {
  const { pet, shelf, input, sounds, hud } = g;
  g.view('wide');
  yield* comeHome(g);
  const goal = CARE.throws[g.difficulty];
  for (let thrown = 0; thrown < goal; thrown++) {
    shelf.show(['ball']);
    g.say('ball');
    pet.take('bow');
    pet.wag = 1.2;
    const flick = new Flick();
    let flown: { vx: number; speed: number } | null = null;
    let swung = false;
    const stop = input.onEvent((e) => {
      if (e.type === 'swing') swung = true;
    });
    for (let quiet = 0, holding = 0; !flown; ) {
      const dt: number = yield;
      quiet += dt;
      const { held } = shelf;
      g.aim = held ? null : (shelf.items[0]?.object.position ?? null);
      if (!held) {
        swung = false;
        holding = 0;
        if (quiet > PATIENCE) break;
        continue;
      }
      g.say('throw', 'throw');
      holding += dt;
      pet.look = held.object.position;
      const real = input.state.hands[held.hand!.side];
      // After some time a small throw is enough.
      const help = holding > 5 ? 1.7 : 1;
      if (flick.update(dt, { vx: real.vx * help, vy: real.vy * help, speed: real.speed * help }) || (swung && holding > 0.3) || holding > PATIENCE / 2) flown = { vx: real.vx, speed: Math.max(real.speed, 3) };
    }
    stop();
    if (!flown) return;
    const item = shelf.held ?? shelf.items[0]!;
    const ball = item.object;
    shelf.release(item, 'free');
    shelf.items = [];
    hud.quiet();
    sounds.whoosh();
    const from = ball.position.clone();
    const goalAt = landing(flown.vx, flown.speed);
    const to = new Vector3(goalAt.x, item.low, goalAt.z);
    pet.look = ball.position;
    pet.show('oh', 0.8);
    let chasing = false;
    // Three arcs, each one lower: a flight and two bounces.
    for (const [seconds, height, share] of [[0.75, 0.95, 0.8], [0.34, 0.22, 0.93], [0.22, 0.07, 1]] as const) {
      const [a, b] = [ball.position.clone(), from.clone().lerp(to, share).setY(to.y)];
      for (let t = 0; t < seconds; ) {
        const dt: number = yield;
        t += dt;
        const k = Math.min(1, t / seconds);
        ball.position.lerpVectors(a, b, k);
        ball.position.y += 4 * height * k * (1 - k);
        ball.rotation.x -= dt * 13;
        chasing ||= height < 0.9 || k > 0.45;
        if (chasing) {
          pet.take('stand');
          pet.walk(dt, b, 2.2);
        }
      }
      sounds.bounce(height + 0.3);
      dust(g, ball.position, 5);
    }
    yield* run(g, { x: to.x, z: to.z + 0.1 }, 2.3);
    pet.look = null;
    g.remove(ball);
    pet.teeth.add(ball);
    ball.position.set(0, -0.01, 0.06);
    ball.scale.setScalar(0.8);
    pet.show('chew', 0.4);
    sounds.take();
    pet.jump(0.2, 0.4);
    yield* land(g);
    yield* run(g, { x: 0, z: 0.1 }, 2.1);
    yield* turnTo(g);
    pet.teeth.remove(ball);
    sounds.bounce(0.6);
    hud.fill((thrown + 1) / goal);
    yield* joy(g, thrown === goal - 1 ? 'wow' : undefined);
  }
  pet.wag = 0.35;
  shelf.hide();
}

// --- copy me --------------------------------------------------------------------------------------------------------------
let turns = 0;
/** The pet's version of what the child did. */
export function mimic(g: Garden, move: Move): void {
  const { pet, sounds } = g;
  if (pet.jumping) return;
  turns++;
  if (move === 'jump') {
    pet.jump(0.42, 0.7, 'x', turns % 2);
    pet.show('joy', 1);
    sounds.hop();
  } else if (move === 'duckStart') {
    pet.bounce(1.4);
    pet.show('oh', 0.8);
    sounds.bounce();
  } else if (move === 'handsUp') {
    pet.jump(0.12, 0.35);
    pet.show('happy', 1.3);
    sounds.voice(pet.kind, 'ask');
  } else {
    pet.jump(0.2, 0.62, turns % 2 ? 'z' : 'y', move === 'dodgeLeft' ? 1 : -1);
    pet.show('joy', 1);
    sounds.whoosh();
  }
}

function* copy(g: Garden): Script {
  const { pet, hud, sounds } = g;
  g.view('wide');
  yield* comeHome(g, 'stand');
  g.free = false;
  const tricks = new Tricks(g.difficulty);
  const queue: Move[] = [];
  g.onMove = (m) => queue.push(m);
  hud.tricks(MOVES);
  g.say('copy', 'jump');
  let quiet = 0;
  let shown = 0;
  while (!tricks.finished && quiet < PATIENCE) {
    const dt: number = yield;
    quiet += dt;
    shown += dt;
    // The next idea comes when nothing happens for a while.
    if (shown > 3.5) {
      shown = 0;
      const ideas = MOVES.filter((m) => !tricks.seen.has(m));
      g.say('copy', ideas[Math.floor(g.random() * ideas.length)] ?? 'jump');
    }
    const move = queue.shift();
    if (!move) continue;
    quiet = shown = 0;
    const fresh = tricks.do(move);
    mimic(g, move);
    const pose = move === 'duckStart' ? 'lie' : move === 'handsUp' ? 'beg' : null;
    if (pose) pet.take(pose);
    if (fresh) {
      stars(g, pet.head.clone(), 12);
      sounds.sparkle();
    }
    hud.tricks(MOVES, tricks.seen);
    hud.fill(tricks.seen.size / tricks.goal);
    yield* wait(pose ? 0.9 : 0.2);
    yield* land(g);
    pet.take('stand');
    queue.splice(0, Math.max(0, queue.length - 1));
  }
  g.onMove = null;
  hud.tricks(null);
  yield* joy(g, 'wow');
}

// --- mud and soap ----------------------------------------------------------------------------------------------------------
function* bath(g: Garden): Script {
  const { pet, shelf, hands, sounds, hud, particles } = g;
  g.view('above');
  yield* comeHome(g, 'stand');
  // A jump, a splash, and everything is brown.
  pet.wag = 1.3;
  sounds.hop();
  pet.jump(0.5, 0.75);
  yield* land(g);
  sounds.splat();
  pet.show('oh', 1.6);
  const mud = ['#4a2c17', '#6b4124', '#3a2212'];
  particles.burst({ at: pet.root.position.clone().setY(0.1), count: 40, sprite: 'drop', light: false, colour: mud, size: 0.11, life: 0.9, speed: 2, push: new Vector3(0, 1.6, 0), gravity: 5, spin: 2 });
  const places = pet.mudPlaces(CARE.spots[g.difficulty]);
  const spots = new MudSpots(places.length);
  places.forEach(({ rest, size }, i) => pet.fur.spots[i]!.set(rest.x, rest.y, rest.z, size));
  yield* wait(0.5);
  g.cheer('oops');
  pet.wag = 0.35;
  yield* wait(0.6);
  const tub = g.things.make('tub');
  tub.position.set(pet.root.position.x, 0, pet.root.position.z - 0.02);
  tub.scale.setScalar(0.01);
  g.add(tub);
  sounds.bounce();
  pet.take('sit');
  for (let t = 0; t < 0.5; t += yield) tub.scale.setScalar(Math.max(0.01, MathUtils.smoothstep(t, 0, 0.35) + Math.sin(Math.min(1, t / 0.5) * Math.PI) * 0.12));
  tub.scale.setScalar(1);
  shelf.show(['sponge']);
  g.say('bath');
  let quiet = 0;
  let foam = 0;
  while (!spots.clean && quiet < PATIENCE) {
    const dt: number = yield;
    quiet += dt;
    const { held } = shelf;
    const dirty = places[spots.left.findIndex((l) => l > 0)]!;
    g.aim = held ? pet.spotNow(dirty.rest, dirty.bone) : (shelf.items[0]?.object.position ?? null);
    if (!held) continue;
    g.say('scrub');
    const hand = held.hand!;
    const near = places.map(({ rest, bone }, i) => ({ i, far: spots.left[i] === 0 ? 9 : hands.distance(hand, pet.spotNow(rest, bone)) })).sort((a, b) => a.far - b.far)[0]!;
    if (hand.touch) {
      sounds.scrub(dt, Math.min(1, 0.3 + hand.speed));
      pet.fur.wet = Math.min(1, pet.fur.wetness + dt * 0.35);
      foam -= dt * (0.4 + hand.speed);
      if (foam < 0) {
        foam = 0.05;
        particles.burst({ at: hand.touch.at.clone().addScaledVector(hand.touch.normal, 0.03), count: 2, sprite: 'smoke', light: false, colour: ['#ffffff', '#eaf6ff', '#fff4fb'], size: 0.12, grow: 0.75, life: 2.4, speed: 0.1, gravity: 0.09, drag: 2 });
        if (g.random() < 0.3) particles.burst({ at: hand.touch.at.clone(), count: 1, sprite: 'ring', colour: ['#bfe8ff', '#ffd9f2'], size: 0.07, grow: 1.2, life: 1.6, speed: 0.15, push: new Vector3(0, 0.35, 0), swirl: 0.5 });
      }
    }
    if (near.far < 0.13) {
      quiet = 0;
      if (spots.wipe(near.i, hand.speed, dt)) {
        sounds.pop();
        stars(g, pet.spotNow(places[near.i]!.rest, places[near.i]!.bone), 8, 1);
        pet.show('joy', 0.8);
      }
      pet.fur.spots[near.i]!.w = places[near.i]!.size * Math.sqrt(spots.left[near.i]!);
    }
    hud.fill(1 - spots.left.reduce((a, b) => a + b, 0) / places.length);
  }
  for (const spot of pet.fur.spots) spot.w = 0;
  shelf.hide();
  yield* wait(0.3);
  // Shaking dry, as every wet pet does.
  sounds.shakeDry();
  pet.shiver = 1;
  for (let t = 0; t < 0.95; ) {
    const dt: number = yield;
    t += dt;
    pet.fur.wet = Math.max(0, pet.fur.wetness - dt * 1.3);
    particles.burst({ at: pet.head.clone().add(new Vector3(0, -0.08, 0)), count: 3, sprite: 'drop', light: false, colour: ['#cfefff', '#ffffff', '#9fd8f5'], size: 0.05, life: 0.8, speed: 2.4, gravity: 4 });
  }
  pet.shiver = 0;
  pet.fur.wet = 0;
  for (let t = 0; t < 0.25; t += yield) tub.scale.setScalar(Math.max(0.01, 1 - t / 0.25));
  g.remove(tub);
  pet.take('stand');
  yield* joy(g, 'clean');
}

// --- soap bubbles ------------------------------------------------------------------------------------------------------------
function* bubbles(g: Garden): Script {
  const { pet, hands, hud, sounds, particles } = g;
  g.view('wide');
  yield* comeHome(g, 'stand');
  g.say('bubbles', 'free');
  const goal = CARE.bubbles[g.difficulty];
  const most = g.difficulty === 'small' ? 5 : 8;
  let all: Bubble[] = [];
  let [popped, next, quiet, leap] = [0, 0, 0, 2];
  const pop = (b: Bubble) => {
    all = all.filter((o) => o !== b);
    g.remove(b.mesh);
    sounds.pop();
    particles.burst({ at: b.mesh.position.clone(), count: 9, sprite: 'drop', colour: ['#ffd9f2', '#bfe8ff', '#fff3c0'], size: 0.05, life: 0.45, speed: 1.1, drag: 2 });
    particles.burst({ at: b.mesh.position.clone(), count: 1, sprite: 'ring', colour: '#ffffff', size: b.size * 2, grow: 1.7, life: 0.22, speed: 0, alpha: 0.6 });
    hud.fill(++popped / goal);
  };
  pet.wag = 1;
  while (popped < goal && quiet < PATIENCE) {
    const dt: number = yield;
    quiet += dt;
    next -= dt;
    leap -= dt;
    g.aim = all[0]?.mesh.position ?? null;
    if (next < 0 && all.length < most) {
      next = popped + all.length < 4 ? 0.12 : 0.4;
      const size = 0.085 + g.random() * (g.difficulty === 'big' ? 0.035 : 0.06);
      const side = g.random() < 0.5 ? -1 : 1;
      const bubble = new Bubble(new Vector3(side * (0.28 + g.random() * 0.85), 0.1 + g.random() * 0.35, 0.15 + g.random() * 0.5), size);
      all.push(bubble);
      g.add(bubble.mesh);
    }
    for (const b of all) {
      b.update(dt);
      if (hands.all.some((h) => h.seen && hands.distance(h, b.mesh.position) < 0.06 + b.size * 0.4)) {
        quiet = 0;
        pop(b);
      } else if (b.mesh.position.y > 1.55) {
        all = all.filter((o) => o !== b);
        g.remove(b.mesh);
      }
    }
    // The pet wants to catch some as well.
    const near = all.map((b) => ({ b, far: Math.abs(b.mesh.position.x - pet.root.position.x) + Math.max(0, b.mesh.position.y - 0.85) })).sort((a, b) => a.far - b.far)[0];
    pet.look = near ? near.b.mesh.position : null;
    if (near && !pet.jumping) {
      const x = MathUtils.clamp(near.b.mesh.position.x, -0.8, 0.8);
      if (Math.abs(x - pet.root.position.x) > 0.12) pet.walk(dt, { x, z: HOME.z }, 0.9);
      else {
        pet.stop();
        pet.turnTo(dt);
      }
      if (leap < 0 && near.far < 0.3) {
        leap = 2.6;
        pet.jump(0.36, 0.6);
        pet.show('oh', 0.6);
        sounds.hop();
        if (near.b.age > 1) pop(near.b);
      }
    }
  }
  for (const b of [...all]) {
    g.remove(b.mesh);
    sounds.pop();
  }
  pet.look = null;
  pet.wag = 0.35;
  yield* land(g);
  yield* joy(g, 'wow');
}

// --- hide and seek -------------------------------------------------------------------------------------------------------------
function* hide(g: Garden): Script {
  const { pet, hands, sounds, world, hud, particles } = g;
  const rounds = CARE.hides[g.difficulty];
  g.view('wide');
  yield* comeHome(g, 'stand');
  g.free = false;
  let last: number | null = null;
  for (let round = 0; round < rounds; round++) {
    sounds.giggle();
    pet.show('smirk', 1);
    yield* wait(0.5);
    // Older children have to watch closely: it runs from one place to the next.
    const stops = g.difficulty === 'small' ? 1 : g.difficulty === 'medium' ? 2 : 3;
    let place = 0;
    hud.quiet();
    for (let i = 0; i < stops; i++) {
      place = nextHideout(last, g.random);
      last = place;
      const { at } = HIDING[place]!;
      // Around the side, not through the middle.
      yield* run(g, { x: at.x + (at.x > 0 ? 0.55 : -0.55), z: at.z + 0.15 }, 2.6);
      yield* run(g, { x: at.x, z: at.z - 0.55 }, 2.6);
      world.rustle(place);
      sounds.rustle();
    }
    pet.take('lie');
    pet.curious = 0;
    yield* turnTo(g);
    g.say('hide', 'push');
    const { over } = HIDING[place]!;
    const held = [0, 0, 0];
    let found = false;
    for (let t = 0, peek = 1.2; !found && t < PATIENCE; ) {
      const dt: number = yield;
      t += dt;
      peek -= dt;
      g.aim = HIDING[place]!.at.clone().setY(0.4);
      // Every now and then it cannot resist and looks over the top.
      const up = peek < 0 ? Math.sin(Math.min(1, -peek / 1.1) * Math.PI) : 0;
      pet.altitude = MathUtils.damp(pet.altitude, up * over, 14, dt);
      if (peek < 0 && peek + dt >= 0) {
        world.rustle(place);
        sounds.voice(pet.kind, 'ask');
        pet.show('smirk', 1);
      }
      if (peek < -1.1) peek = g.difficulty === 'big' ? 3.4 : 2;
      for (let i = 0; i < HIDEOUTS; i++) {
        const spot = HIDING[i]!.at.clone().setY(0.4);
        const near = hands.all.some((h) => h.seen && hands.distance(h, spot) < 0.15);
        held[i] = near ? held[i]! + dt : 0;
        if (near) world.rustle(i, 0.4);
        if (held[i]! < 0.55) continue;
        held[i] = -0.8;
        if (i === place) found = true;
        else {
          // Not here, but somebody else lives in there.
          sounds.rustle();
          particles.burst({ at: spot, count: 10, sprite: 'petal', light: false, colour: PARTY, size: 0.1, life: 1.8, speed: 1, push: new Vector3(0, 1.2, 0), gravity: 0.4, drag: 1.2, spin: 5, swirl: 1.6 });
          peek = Math.min(peek, 0.5);
        }
      }
    }
    pet.altitude = 0;
    pet.take('stand');
    stars(g, HIDING[place]!.at.clone().setY(0.6), 18, 2.2);
    sounds.sparkle();
    pet.jump(0.75, 0.8, 'x', 1);
    g.cheer('found');
    hud.fill((round + 1) / rounds);
    yield* land(g);
    yield* run(g, HOME, 2.2);
    yield* turnTo(g);
    yield* joy(g);
  }
}

// --- hats ---------------------------------------------------------------------------------------------------------------------
function* dress(g: Garden): Script {
  const { pet, shelf, hands, sounds } = g;
  g.view('above');
  yield* comeHome(g);
  // The newest one is always there.
  const older = g.hats.slice(0, -1);
  while (older.length > 2) older.splice(Math.floor(g.random() * older.length), 1);
  shelf.show([...older, g.hats.at(-1)!]);
  g.say('hat');
  pet.curious = 0.6;
  for (let quiet = 0; quiet < PATIENCE; ) {
    const dt: number = yield;
    quiet += dt;
    const { held } = shelf;
    pet.look = held ? held.object.position : null;
    const head = pet.crown.getWorldPosition(new Vector3());
    g.aim = held ? head : (shelf.items.at(-1)?.object.position ?? null);
    if (!held) continue;
    g.say('wear');
    if (Math.min(hands.distance(held.hand!, head), hands.distance(held.hand!, pet.head)) > 0.17) continue;
    const hat = held.name as Hat;
    shelf.release(held, 'free');
    shelf.items = shelf.items.filter((i) => i !== held);
    g.remove(held.object);
    g.wear(hat);
    sounds.sparkle();
    pet.bounce(0.9);
    stars(g, head, 18);
    break;
  }
  shelf.hide();
  g.hud.fill(1);
  pet.look = null;
  pet.curious = 0;
  yield* wait(0.3);
  pet.take('stand');
  pet.jump(0.2, 0.7, 'y', 1);
  pet.show('smirk', 1.8);
  g.cheer('wow');
  yield* land(g);
  yield* wait(0.6);
}

export const WISHES: Record<Wish, (g: Garden) => Script> = { stroke: strokeWish, feed, ball: fetch, copy, bath, bubbles, hide, hat: dress };
/** The picture in the thought bubble. Moves and bubbles have a drawing instead. */
export const PICTURES: Record<Wish, (likes: Thing) => string> = {
  stroke: () => 'hand', feed: (likes) => likes, ball: () => 'ball', copy: () => 'icon:jump', bath: () => 'sponge', bubbles: () => 'icon:bubbles', hide: () => 'icon:hide', hat: () => 'crown',
};

// --- the big trick at the end ---------------------------------------------------------------------------------------------------
function confetti(g: Garden, count = 3): void {
  for (let i = 0; i < count; i++) {
    const at = new Vector3((g.random() - 0.5) * 3, 1.5 + g.random() * 0.5, -0.6 + g.random() * 1.2);
    g.particles.burst({ at, count: 9, sprite: 'petal', light: false, colour: PARTY, speed: 1, size: 0.08, grow: 1, life: 2.4, gravity: 0.8, drag: 1.3, spin: 5, swirl: 1 });
  }
}
/** Moves along a path, always looking where it goes. */
function* along(g: Garden, seconds: number, path: (k: number) => { x: number; y?: number; z: number }, each?: (k: number, dt: number) => void): Script {
  const { pet } = g;
  for (let t = 0; t < seconds; ) {
    const dt: number = yield;
    t += dt;
    const k = Math.min(1, t / seconds);
    const [a, b] = [path(k), path(Math.min(1, k + 0.01))];
    pet.root.position.set(a.x, 0, a.z);
    pet.altitude = a.y ?? 0;
    if (Math.hypot(b.x - a.x, b.z - a.z) > 1e-4) pet.heading = Math.atan2(b.x - a.x, b.z - a.z);
    each?.(k, dt);
  }
}

const SHOW: Record<Star, (g: Garden) => Script> = {
  *chase(g) {
    // Wants to catch its own tail, gets dizzy and falls over.
    const { pet, sounds } = g;
    pet.curious = 1;
    yield* wait(0.5);
    let beat = 0;
    yield* along(g, 3, (k) => ({ x: Math.sin(k * k * 26) * 0.2, z: HOME.z + Math.cos(k * k * 26) * 0.2 }), (_, dt) => {
      pet.fakeSpeed(1.6);
      beat -= dt;
      if (beat > 0) return;
      beat = 0.2;
      sounds.hop();
      dust(g, pet.root.position, 4);
    });
    pet.stop();
    pet.curious = 0;
    pet.belly = true;
    pet.take('lie');
    sounds.splat();
    pet.show('oh', 1.6);
    for (let i = 0; i < 10; i++) {
      const a = i * 0.9;
      stars(g, pet.head.clone().add(new Vector3(Math.cos(a) * 0.2, 0.2, Math.sin(a) * 0.2)), 1, 0.1);
      yield* wait(0.14);
    }
    pet.belly = false;
    pet.take('stand');
    yield* wait(0.5);
  },
  *pounce(g) {
    const { pet, sounds, particles } = g;
    for (const [x, height, turnsOver] of [[0.75, 0.45, 0], [-0.75, 0.6, 1], [0, 0.85, 2]] as const) {
      const prey = new Vector3(x, 0.55, 0.1);
      pet.look = prey;
      pet.take('bow');
      pet.wag = 1.6;
      for (let t = 0; t < 0.75; ) {
        const dt: number = yield;
        t += dt;
        pet.turnTo(dt, Math.atan2(x - pet.root.position.x, 0.6));
        particles.burst({ at: prey, count: 1, sprite: 'star', colour: ['#ffe37a', '#ffb0d0'], size: 0.12, life: 0.3, speed: 0.2 });
      }
      pet.take('stand');
      sounds.whoosh();
      pet.jump(height, 0.62, 'x', turnsOver);
      const from = pet.root.position.clone();
      for (let t = 0; t < 0.62; ) {
        t += yield;
        pet.root.position.lerpVectors(from, new Vector3(x, 0, HOME.z), Math.min(1, t / 0.62));
      }
      stars(g, prey, 16, 2);
      sounds.pop();
      dust(g, pet.root.position);
    }
    pet.look = null;
  },
  *hops(g) {
    const { pet, sounds } = g;
    for (const [height, seconds, over] of [[0.3, 0.5, 0], [0.55, 0.62, 0], [0.8, 0.8, 1], [1.1, 1.1, 2]] as const) {
      sounds.hop();
      pet.jump(height, seconds, 'x', over);
      pet.show('joy', seconds);
      yield* land(g);
      sounds.bounce(1.2);
      dust(g, pet.root.position, 14);
      stars(g, pet.root.position.clone().setY(0.2), 10, 1.6);
      yield* wait(0.12);
    }
  },
  *roll(g) {
    const { pet, sounds } = g;
    pet.take('curl');
    pet.rolling = true;
    let beat = 0;
    yield* along(g, 3.6, (k) => {
      const a = k * Math.PI * 4;
      const r = Math.sin(k * Math.PI) * 1.05;
      return { x: Math.sin(a) * r, y: Math.max(0, Math.sin(k * Math.PI * 7)) * 0.16, z: HOME.z + (Math.cos(a) - 1) * r * 0.45 };
    }, (_, dt) => {
      pet.fakeSpeed(2.4);
      beat -= dt;
      if (beat > 0) return;
      beat = 0.26;
      sounds.bounce(0.5);
      stars(g, pet.root.position.clone().setY(0.15), 3, 0.7);
    });
    pet.stop();
    pet.rolling = false;
    pet.take('stand');
    pet.jump(0.55, 0.7);
    sounds.hop();
    yield* land(g);
  },
  *flight(g) {
    const { pet, sounds } = g;
    pet.flap = 1;
    let beat = 0;
    yield* along(g, 5, (k) => {
      const a = k * Math.PI * 4;
      const r = Math.sin(k * Math.PI);
      return { x: Math.sin(a) * r * 1.35, y: r * (0.62 + 0.2 * Math.sin(a * 1.5)), z: HOME.z - 0.45 * r + (Math.cos(a) - 1) * r * 0.55 };
    }, (_, dt) => {
      beat -= dt;
      if (beat > 0) return;
      beat = 0.3;
      sounds.rustle();
      g.particles.burst({ at: pet.head.clone().add(new Vector3(0, -0.25, 0)), count: 2, sprite: 'feather', light: false, colour: ['#8fb8d0', '#fff4dc', '#5f8ca8'], size: 0.11, grow: 1, life: 2.2, speed: 0.3, gravity: 0.3, drag: 1.2, spin: 2, swirl: 1 });
    });
    pet.flap = 0;
    pet.altitude = 0;
    pet.bounce(0.9);
    sounds.bounce();
  },
  *smoke(g) {
    const { pet, sounds, particles } = g;
    pet.flap = 0.7;
    for (let i = 0; i < 4; i++) {
      pet.look = new Vector3([-0.8, 0.8, -0.3, 0.2][i]!, 1.15, 1);
      pet.show('smile', 0.4);
      yield* wait(0.4);
      pet.show('oh', 0.5);
      pet.bounce(-0.8);
      sounds.whoosh();
      const way = pet.look.clone().sub(pet.mouth).normalize();
      // Colourful smoke that turns into stars. Warm, but nothing burns.
      for (let k = 0; k < 7; k++) {
        particles.burst({ at: pet.mouth.clone().addScaledVector(way, 0.06), count: 5, sprite: 'smoke', light: false, colour: PARTY[(i + (k >> 2)) % PARTY.length]!, size: 0.13, grow: 2.8, life: 1.3, speed: 0.22, push: way.clone().multiplyScalar(1.5), drag: 1.2, alpha: 0.75, spin: 1 });
        yield* wait(0.05);
      }
      yield* wait(0.25);
      const at = pet.mouth.clone().addScaledVector(way, 0.95);
      stars(g, at, 26, 1.9);
      particles.burst({ at, count: 1, sprite: 'ring', colour: '#ffe37a', size: 0.4, grow: 3, life: 0.4, speed: 0, alpha: 0.6 });
      sounds.pop();
    }
    pet.flap = 0;
    pet.look = null;
  },
};

export function* bigTrick(g: Garden): Script {
  const { pet, sounds } = g;
  g.view('wide');
  g.free = false;
  yield* comeHome(g, 'stand');
  g.say('star');
  sounds.drums();
  pet.take('bow');
  yield* wait(1);
  g.hud.quiet();
  pet.take('stand');
  yield* SHOW[pet.kind.star](g);
  yield* run(g, HOME);
  yield* turnTo(g);
  sounds.fanfare();
  pet.take('beg');
  pet.show('joy', 2.2);
  g.cheer('wow');
  for (let i = 0; i < 6; i++) {
    confetti(g);
    yield* wait(0.3);
  }
  pet.take('stand');
}

/** A basket with a soft cushion, and a hand that strokes until the eyes close. */
export function* goodNight(g: Garden): Script {
  const { pet, hands, sounds, hud } = g;
  const bed = g.things.make('bed');
  bed.position.set(HOME.x, 0, HOME.z);
  bed.scale.setScalar(0.01);
  g.add(bed);
  yield* run(g, { x: HOME.x, z: HOME.z - 0.75 }, 1);
  g.view('night');
  sounds.bounce();
  for (let t = 0; t < 0.4; t += yield) bed.scale.setScalar(Math.max(0.01, MathUtils.smoothstep(t, 0, 0.3) + Math.sin(Math.min(1, t / 0.4) * Math.PI) * 0.1));
  bed.scale.setScalar(1);
  yield* turnTo(g);
  pet.jump(0.3, 0.6);
  for (let t = 0; t < 0.6; ) {
    t += yield;
    pet.root.position.z = MathUtils.lerp(HOME.z - 0.75, HOME.z, Math.min(1, t / 0.6));
    pet.altitude = Math.min(1, t / 0.6) * 0.075;
  }
  pet.take('lie');
  sounds.bounce(0.5);
  pet.show('oh', 1);
  g.free = true;
  g.say('sleep', 'stroke');
  sounds.lullaby();
  let sleepy = 0;
  for (let quiet = 0; sleepy < 1 && quiet < 20; ) {
    const dt: number = yield;
    const touching = hands.all.filter((h) => h.seen && h.touch);
    quiet = touching.length ? 0 : quiet + dt;
    for (const hand of touching) sleepy += strokeGain(Math.min(0.5, hand.speed), g.difficulty) * dt * 1.2;
    hud.fill(sleepy);
    g.aim = pet.head;
    if (sleepy > 0.5) pet.mood('joy');
  }
  g.free = false;
  pet.look = null;
  pet.take('sleep');
  pet.mood('sleep');
  pet.wag = 0;
  hud.quiet();
  sounds.lullaby();
  yield* wait(1.4);
  sounds.snore();
}
