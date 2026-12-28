import { DirectionalLight, Group, MathUtils, PerspectiveCamera, Scene, Vector3, type Object3D } from 'three';
import { Assets } from '../../engine/assets';
import { el } from '../../engine/dom';
import { Particles } from '../../engine/fx/particles';
import type { CreateGame } from '../../engine/game';
import { GRADES } from '../../engine/grade';
import { HandCursor } from '../../engine/handCursor';
import { GESTURE_ICONS, type GestureIcon } from '../../engine/icons';
import { Music } from '../../engine/music';
import type { QualityLevel } from '../../engine/quality';
import { seeded } from '../../engine/scatter';
import { until, wait, type Script } from '../../engine/script';
import { damp, Stage } from '../../engine/stage';
import { browserStorage, createStore } from '../../engine/storage';
import { bigTrick, comeHome, goodNight, hearts, mimic, PICTURES, WISHES, type Garden, type ViewName } from './activities';
import { MOVES, type Move } from './rules/care';
import { HATS, PETS, type Hat, type PetId } from './rules/pets';
import { hatsFor, newHat, planVisit, type Wish } from './rules/visit';
import { Hands } from './view/hands';
import { Hud } from './view/hud';
import { Pet } from './view/pet';
import { Shelf } from './view/shelf';
import { GARDEN_SONG, Sounds } from './view/sounds';
import { Bubble, Things, type Thing } from './view/things';
import { World } from './view/world';

interface Save {
  visits: Partial<Record<PetId, number>>;
  hats: Partial<Record<PetId, Hat>>;
}

const FUR_LAYERS: Record<QualityLevel, { alone: number; many: number }> = { low: { alone: 0, many: 0 }, medium: { alone: 9, many: 3 }, high: { alone: 16, many: 6 } };
const HAT_SIZE: Record<PetId, number> = { hedgehog: 1.25, kitten: 1.35, puppy: 1.5, dragon: 1.3, bunny: 1.2, owl: 1.6 };

/** Eye and target of the camera. */
const VIEWS: Record<ViewName, [eye: [number, number, number], look: [number, number, number]]> = {
  all: [[0, 0.86, 3.75], [0, 0.42, -0.2]],
  close: [[0, 0.62, 1.5], [0.03, 0.36, -0.15]],
  above: [[0, 0.8, 2.1], [0, 0.34, 0]],
  wide: [[0, 0.72, 2.0], [0, 0.44, -0.3]],
  night: [[-0.2, 0.78, 1.75], [0.2, 0.33, -0.15]],
};
const FOV = 36;
const BUBBLES = '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="4.500" aria-hidden="true"><circle cx="25" cy="38" r="17"/><circle cx="47" cy="19" r="10"/><circle cx="50" cy="46" r="6"/><path d="M15 36c1-5 4-8 8-9M42 18c1-2 2-3 4-4" stroke-linecap="round"/></svg>';
const PEEK = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M20 34C12 14 20 6 24 8c5 2 4 14 5 18h6c1-4 0-16 5-18 4-2 12 6 4 26" fill="#fff" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><circle cx="25" cy="35" r="3" fill="currentColor"/><circle cx="39" cy="35" r="3" fill="currentColor"/><path d="M4 58c0-10 8-16 14-13 3-6 11-7 15-2 5-5 13-2 14 3 7-2 13 4 13 12z" fill="#7ba845" stroke="#4d6130" stroke-width="3" stroke-linejoin="round"/></svg>';

export const createGame: CreateGame = async ({ container, input, audio, difficulty, calm, voice, quality }) => {
  const save = createStore<Save>({ key: 'movi.pets', version: 1, storage: browserStorage(), defaults: { visits: {}, hats: {} } });
  const visitsOf = (id: PetId) => save.get().visits[id] ?? 0;
  const visitsOfAll = () => Object.values(save.get().visits).reduce((a, b) => a + b, 0);
  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 16 / 9, 0.1, 400);
  const stage = new Stage(container, scene, camera, new DirectionalLight(), quality, GRADES.evening);
  const assets = new Assets(stage.renderer);
  const [world, handModel, thingModel, village, ...models] = await Promise.all([
    World.create(scene, stage.renderer, assets, quality), assets.model('pet-hand'), assets.model('pet-things'), assets.model('village'), ...PETS.map((p) => assets.model(`pet-${p.id}`)),
  ]);
  stage.sun = world.backdrop.sun;
  const pets = models.map((model, i) => new Pet(model, PETS[i]!, quality.level === 'low' ? 1 : FUR_LAYERS.high.alone));
  scene.add(...pets.map((p) => p.root));
  const simple = (on: boolean) => Promise.all(pets.map((p) => p.simple(on)));
  await simple(quality.level === 'low');
  const things = new Things(thingModel);
  const hands = new Hands(scene, handModel, input, camera);
  const crate = village.scene.getObjectByName('crate')!.clone();
  crate.position.set(0, 0, 0);
  const shelf = new Shelf(scene, things, crate);
  const particles = new Particles({ add: (...o: Object3D[]) => scene.add(...o) });
  const sounds = new Sounds(audio);
  const music = new Music(audio, GARDEN_SONG);
  const hud = new Hud(container);
  const cursor = new HandCursor(input, audio);
  hud.element.append(cursor.element);
  const shown: Thing[] = ['bone', 'fish', 'carrot', 'berry', 'acorn', 'pepper', 'ball', 'sponge', ...HATS];
  const pictures = Things.pictures(stage.renderer, scene.environment, { ...Object.fromEntries(shown.map((n) => [n, things.make(n)])), hand: handModel.scene.clone() }, '#fff4dc');
  const random = seeded(Date.now() % 100000);

  let current: Pet = pets[0]!;
  let layers = FUR_LAYERS[quality.level];
  let view: ViewName = 'all';
  let choosing = false;
  let t = 0;
  let kissing = 0;
  const [eye, look] = [new Vector3(...VIEWS.all[0]), new Vector3(...VIEWS.all[1])];

  const spoken = new Map<string, number>();
  const garden: Garden = {
    get pet() {
      return current;
    },
    get hats() {
      return hatsFor(visitsOfAll());
    },
    input, difficulty, hands, shelf, things, sounds, hud, particles, world, random,
    add: (o) => scene.add(o),
    remove: (o) => o.removeFromParent(),
    view: (name) => (view = name),
    say(key, icon) {
      const text = Hud.text(key);
      hud.tell(text, icon);
      if (last === key) return;
      last = key;
      const n = (spoken.get(key) ?? 0) + 1;
      spoken.set(key, n);
      if (voice && n <= (difficulty === 'small' ? 4 : 2)) audio.speak(text);
    },
    cheer(key) {
      hud.quiet();
      hud.cheer(Hud.text(key));
    },
    free: false,
    onMove: null,
    aim: null,
    wear: (hat) => {
      wear(current, hat);
      save.set({ hats: { ...save.get().hats, [current.kind.id]: hat } });
    },
  };
  let last = '';

  function wear(pet: Pet, hat: Hat | undefined): void {
    pet.crown.clear();
    if (!hat) return;
    const object = things.make(hat);
    object.scale.setScalar(HAT_SIZE[pet.kind.id]);
    object.position.set(0, pet.kind.fur * 0.35 - 0.012, hat === 'bow' ? 0.02 : 0);
    if (hat === 'party' || hat === 'bow') object.rotation.z = -0.16;
    pet.crown.add(object);
  }
  for (const pet of pets) wear(pet, save.get().hats[pet.kind.id]);

  const pictureOf = (wish: Wish): HTMLElement => {
    const name = PICTURES[wish](current.kind.likes);
    if (name === 'icon:bubbles') return el('span', { html: BUBBLES });
    if (name === 'icon:hide') return el('span', { html: PEEK });
    if (name.startsWith('icon:')) return el('span', { html: GESTURE_ICONS[name.slice(5) as GestureIcon] });
    return pictures[name === 'crown' ? garden.hats.at(-1)! : name]!;
  };

  const stopListening = input.onEvent(({ type }) => {
    if (!MOVES.includes(type as Move)) return;
    if (garden.onMove) garden.onMove(type as Move);
    // Even when nobody asked for it: whatever the child does, the pet does it too.
    else if (garden.free && !current.belly && !shelf.held) mimic(garden, type as Move);
  });

  // --- the story -----------------------------------------------------------------------------------------------------------------
  function lineUp(): void {
    pets.forEach((pet, i) => {
      const k = i - (pets.length - 1) / 2;
      pet.root.visible = true;
      pet.root.position.set(k * 0.66, 0, -0.1 - Math.abs(k) * -0.12);
      pet.heading = -k * 0.13;
      pet.altitude = 0;
      pet.belly = false;
      pet.look = null;
      pet.bliss = 0;
      pet.wag = 0.35;
      pet.mood('smile');
      pet.take(i % 3 === 1 ? 'stand' : 'sit');
      pet.fur.layers = layers.many;
    });
  }

  function* choose(): Script {
    view = 'all';
    lineUp();
    snap();
    let picked: number | null = null;
    hud.choose(PETS, (kind) => visitsOf(kind.id), (i) => (picked ??= i), (i) => {
      const pet = pets[i]!;
      if (picked !== null || pet.jumping) return;
      pet.jump(0.16, 0.45);
      pet.show('joy', 1.2);
      sounds.voice(pet.kind);
    });
    choosing = true;
    hud.curtainDown(false);
    if (voice) audio.speak(Hud.text('choose'));
    yield* until(() => picked !== null);
    choosing = false;
    hud.chosen();
    current = pets[picked!]!;
    sounds.voice(current.kind, 'joy');
    current.jump(0.4, 0.7, 'x', 1);
    current.show('joy', 1.5);
    hearts(garden, current.head.clone(), 10);
    yield* wait(0.75);
    // The others run off to play. The camera goes to the one that stays.
    for (const pet of pets) if (pet !== current) pet.take('stand');
    for (let left = 1; left > 0; ) {
      const dt: number = yield;
      left -= dt;
      pets.forEach((pet, i) => {
        if (pet !== current) pet.walk(dt, { x: (i < pets.length / 2 ? -1 : 1) * 4.5, z: -1.2 - i * 0.3 }, 3);
      });
    }
    for (const pet of pets) pet.root.visible = pet === current;
    current.fur.layers = layers.alone;
  }

  function* visit(): Script {
    const wishes = planVisit(difficulty, random);
    yield* comeHome(garden);
    for (const [i, wish] of wishes.entries()) {
      hud.progress(i, wishes.length);
      last = '';
      sounds.wish();
      hud.wish(pictureOf(wish));
      garden.free = true;
      hud.element.dataset['wants'] = wish;
      yield* WISHES[wish](garden);
      garden.aim = null;
      hud.element.dataset['wants'] = '';
      garden.free = true;
      hud.quiet();
      hud.wish(null);
      hud.progress(i + 1, wishes.length);
      sounds.granted();
      hearts(garden, current.head.clone(), 12);
      yield* wait(1.1);
    }
    yield* bigTrick(garden);
    hud.element.dataset['wants'] = 'sleep';
    yield* goodNight(garden);
    garden.aim = null;
    hud.element.dataset['wants'] = '';
    const { visits } = save.get();
    const present = newHat(visitsOfAll());
    save.set({ visits: { ...visits, [current.kind.id]: visitsOf(current.kind.id) + 1 } });
    let more = false;
    if (present) sounds.fanfare();
    hud.goodbye(present ? pictures[present]! : null, () => (more = true));
    choosing = true;
    let snore = 2.5;
    while (!more) {
      snore -= yield;
      if (snore > 0) continue;
      snore = 3.4;
      sounds.snore();
      particles.burst({ at: current.head.clone().add(new Vector3(0.08, 0.15, 0)), count: 1, sprite: 'glow', colour: '#bcd4ff', size: 0.09, grow: 1.8, life: 2.4, speed: 0.05, push: new Vector3(0.1, 0.2, 0), swirl: 0.6, alpha: 0.7 });
    }
    choosing = false;
    sounds.sparkle();
    hud.curtainDown(true);
    yield* wait(0.55);
    hud.clearPanel();
    hud.progress(0, 0);
    scene.children.filter((o) => o instanceof Group && o.name === 'bed').forEach((o) => o.removeFromParent());
  }

  function* story(): Script {
    for (;;) {
      yield* choose();
      yield* visit();
    }
  }
  const tale = story();
  tale.next();

  // --- every frame ---------------------------------------------------------------------------------------------------------------
  /** What always happens, whatever the story is doing: hands lie on the fur, the pet leans into them and looks at the child. */
  function feel(dt: number): void {
    const { state } = input;
    const touching = hands.all.filter((h) => h.seen && h.touch && h.pose === 'open');
    const strength = touching.length ? Math.min(1, 0.4 + Math.max(...touching.map((h) => h.speed))) : 0;
    const sleeping = current.posture === 'sleep';
    if (garden.free || sleeping) current.bliss = damp(current.bliss, strength, strength ? 4 : 2.5, dt);
    else current.bliss = damp(current.bliss, 0, 5, dt);
    sounds.purr(dt, current.bliss);
    if (garden.free) {
      current.wag = damp(current.wag, 0.3 + strength * 0.9, 3, dt);
      const nearest = hands.all.filter((h) => h.seen).sort((a, b) => a.at.distanceTo(current.head) - b.at.distanceTo(current.head))[0];
      // It really looks at the child: at its hand, or at the place in front of the screen where it stands.
      if (!shelf.held) current.look = nearest ? nearest.at.clone() : state.tracked ? new Vector3(MathUtils.clamp(state.laneX, -1.5, 1.5) * 1.1, 0.75, 2.4) : null;
    }
    hands.all.forEach((hand, i) => {
      const on = hand.touch && hand.seen;
      current.touchFur(i as 0 | 1, on ? hand.touch!.at : null, hand.velocity);
      if (!on || !garden.free || hand.pose !== 'open') return;
      kissing -= dt * (0.5 + hand.speed * 1.6);
      if (kissing > 0) return;
      kissing = 0.5;
      hearts(garden, hand.touch!.at.clone().addScaledVector(hand.touch!.normal, 0.05));
      sounds.heart();
      if (hand.touch!.zone === 'belly' && random() < 0.4) sounds.giggle();
    });
  }

  /** Shows the way without a word when the hands have not found it for some time. */
  let lost = 0;
  function guide(dt: number): void {
    const { aim } = garden;
    if (!aim) {
      lost = 0;
      delete hud.element.dataset['aim'];
      return;
    }
    const p = hands.onScreen(aim);
    hud.element.dataset['aim'] = `${p.x.toFixed(3)},${p.y.toFixed(3)}`;
    lost = hands.all.some((h) => h.seen && hands.distance(h, aim) < 0.2) ? 0 : lost + dt;
    if (lost < 6) return;
    lost -= 0.35;
    particles.burst({ at: aim.clone().add(new Vector3(0, 0, 0.08)), count: 5, sprite: 'spark', colour: ['#ffe37a', '#fff3c8'], size: 0.09, life: 0.8, speed: 0.5, drag: 2 });
  }

  function placePlates(): void {
    pets.forEach((pet, i) => {
      const { x } = pet.root.position;
      const [a, b] = [hands.onScreen(new Vector3(x, 0.98, 0)), hands.onScreen(new Vector3(x, -0.05, 0.25))];
      const side = hands.onScreen(new Vector3(x + 0.31, 0, 0.1)).x - hands.onScreen(new Vector3(x - 0.31, 0, 0.1)).x;
      hud.place(i, { x: (a.x + b.x) / 2, top: a.y, bottom: b.y, width: side });
    });
  }

  function snap(): void {
    eye.set(...VIEWS[view][0]);
    look.set(...VIEWS[view][1]);
    camera.position.copy(eye);
    camera.lookAt(look);
    camera.updateMatrixWorld();
  }

  function draw(dt: number): void {
    t += dt;
    Bubble.look.uniforms['time']!.value = t;
    const [to, at] = VIEWS[view];
    // The camera follows the pet a little when it runs around.
    const follow = choosing || view === 'all' ? 0 : MathUtils.clamp(current.root.position.x, -1.6, 1.6) * 0.3;
    for (const [i, axis] of (['x', 'y', 'z'] as const).entries()) {
      eye[axis] = damp(eye[axis], to[i]! + (i === 0 ? follow * 0.5 : 0), 2.6, dt);
      look[axis] = damp(look[axis], at[i]! + (i === 0 ? follow : 0), 2.6, dt);
    }
    camera.position.copy(eye);
    if (!calm) camera.position.add(new Vector3(Math.sin(t * 0.5) * 0.012, Math.sin(t * 0.7) * 0.008, 0));
    camera.lookAt(look);
    camera.updateMatrixWorld();
    hands.update(dt, !choosing, choosing ? null : current, view === 'close' || view === 'night' ? 1.15 : 1.5);
    shelf.update(dt, hands);
    if (!choosing) feel(dt);
    else current.bliss = damp(current.bliss, 0, 2.5, dt);
    guide(dt);
    for (const pet of pets) if (pet.root.visible) pet.update(dt);
    if (choosing && view === 'all') placePlates();
    world.update(dt, current.root.position, particles);
    particles.update(dt);
    music.update();
    stage.render();
  }
  shelf.onTake = () => sounds.take();
  shelf.onBack = () => sounds.back();
  stage.onResize = (pixels) => particles.resize(pixels, camera.fov);
  particles.amount = quality.particles * (calm ? 0.6 : 1);
  stage.setQuality(quality);
  music.drive = 0.45;

  return {
    update(dt) {
      music.volume = 0.8;
      tale.next(dt);
      cursor.update(dt, choosing);
      draw(dt);
    },
    idle(dt) {
      music.volume = 0.3;
      draw(dt);
    },
    resize(width, height) {
      camera.aspect = width / Math.max(1, height);
      // A narrow picture shows the same width.
      camera.fov = camera.aspect < 1.65 ? 2 * MathUtils.RAD2DEG * Math.atan((Math.tan((FOV / 2) * MathUtils.DEG2RAD) * 1.65) / camera.aspect) : FOV;
      camera.updateProjectionMatrix();
      stage.resize(width, height);
    },
    setQuality(next) {
      stage.setQuality(next);
      world.setQuality(next);
      layers = FUR_LAYERS[next.level];
      void simple(next.level === 'low');
      for (const pet of pets) pet.fur.layers = pet === current && !choosing ? layers.alone : layers.many;
      particles.amount = next.particles * (calm ? 0.6 : 1);
    },
    dispose() {
      stopListening();
      assets.dispose();
      stage.dispose();
      hud.dispose();
    },
  };
};
