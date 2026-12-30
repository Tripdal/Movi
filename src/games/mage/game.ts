import { DirectionalLight, PerspectiveCamera, Scene, Vector3, type Object3D } from 'three';
import { Assets } from '../../engine/assets';
import { Particles } from '../../engine/fx/particles';
import { Ribbon } from '../../engine/fx/ribbon';
import type { CreateGame } from '../../engine/game';
import { GRADES } from '../../engine/grade';
import { HandCursor, handOnScreen } from '../../engine/handCursor';
import { roundLine } from '../../engine/roundLine';
import { SmoothPoint } from '../../engine/smoothPoint';
import { Hero } from '../../engine/hero/hero';
import { Kindness } from '../../engine/kindness';
import { characterLook } from '../../engine/look';
import { Music } from '../../engine/music';
import { until, wait, type Script } from '../../engine/script';
import { damp, Stage } from '../../engine/stage';
import { browserStorage, createStore } from '../../engine/storage';
import { shapeLine, type Side, type SwingDirection } from '../../tracking/api';
import { Battle, STEP, type BodyNow } from './rules/battle';
import { atHand, QUEST, SPELLS, spellOf, STARTER, type Answer, type Cut, type Spell, type SpellId, type Style } from './rules/spells';
import { isBuilt, nextPiece, pay, place, spellbook, type VillageState } from './rules/village';
import { Armoury } from './view/armoury';
import { LiftGuide } from './rules/lifter';
import { Carry } from './view/builder';
import { Fight } from './view/fight';
import { Nursery } from './view/gloomling';
import { Hud } from './view/hud';
import { STYLE_PICTURES } from './view/glyphs';
import { QUEST_SONG, Sounds, VILLAGE_SONG } from './view/sounds';
import { SpellShow } from './view/spellShow';
import { inPicture, Wisp } from './view/wisp';
import { groundY, roadX, SITES, World } from './view/world';

const SIDES: Side[] = ['left', 'right'];
/** Metres in the world for one torso length of the drawing hand. */
const DRAW = 0.85;
const text = Hud.text;

interface Save extends VillageState {
  learned: boolean;
  /** The stop where the last quest ended, so a break costs nothing. */
  stop: number;
  equipped: SpellId[];
}

/** Where the camera stands, seen from the hero, and where it looks. */
interface View {
  side: number;
  up: number;
  back: number;
  lookSide: number;
  lookUp: number;
  ahead: number;
}
const WALK: View = { side: 0.15, up: 2.1, back: 4.5, lookSide: 0.1, lookUp: 0.7, ahead: 4 };
const FIGHT: View = { side: 0, up: 2.2, back: 4.5, lookSide: 0, lookUp: 0.5, ahead: 3.2 };
const BOSS: View = { side: 0, up: 1.9, back: 5.4, lookSide: 0, lookUp: 1.25, ahead: 5 };

export const createGame: CreateGame = async ({ container, input, audio, difficulty, calm, voice, quality }) => {
  const save = createStore<Save>({ key: 'movi.mage', version: 1, storage: browserStorage(), defaults: { built: [], pieces: 0, quests: 0, learned: false, stop: 0, equipped: [...STARTER] } });
  const scene = new Scene();
  const camera = new PerspectiveCamera(38, 16 / 9, 0.1, 400);
  const stage = new Stage(container, scene, camera, new DirectionalLight(), quality, GRADES.evening);
  const assets = new Assets(stage.renderer);
  const [world, heroModel, small, boss, tools] = await Promise.all([
    World.create(scene, stage.renderer, assets, quality), assets.model('hero-mage'), assets.model('gloomlings'), assets.model('boss'), assets.model('tools'),
  ]);
  stage.sun = world.backdrop.sun;
  const hero = new Hero(heroModel, 'away');
  for (const m of hero.materials) characterLook(m);
  scene.add(hero.root);
  const nursery = new Nursery(small, boss);
  const particles = new Particles({ add: (...o: Object3D[]) => scene.add(...o) });
  const armoury = new Armoury(scene, tools, hero, particles);
  const show = new SpellShow(scene, particles, calm, world.nature('rock-b'));
  const cover = world.nature('rock-c');
  const sounds = new Sounds(audio);
  const music = new Music(audio, VILLAGE_SONG);
  const hud = new Hud(container);
  const cursor = new HandCursor(input, audio);
  hud.element.append(cursor.element);
  const wisp = new Wisp();
  hud.element.prepend(wisp.element);
  const trail = new Ribbon('#ffd98a', 0.05, 0.9);
  const perfect = new Ribbon('#ffffff', 0.07, 9);
  scene.add(trail.mesh, perfect.mesh);

  const kindness = new Kindness();
  let view: View = WALK;
  /** Metres walked along the road. */
  let distance = 0;
  let walking = 0;
  let fireflies = 0;
  let choosing = false;
  let fight: Fight | null = null;
  let carry: Carry | null = null;
  let t = 0;
  let sparkle = 0;
  let equipped: SpellId[] = [...STARTER];
  let style: Style = 'mage';
  /** What to do with a quick swing of the arm. */
  let onSwing: (direction: SwingDirection, hand: Side, speed: number) => void = () => undefined;
  /** Called with every line the player has drawn. */
  let onSpell: (spell: Spell | null) => void = () => undefined;
  let glyph: { line: Vector3[]; age: number; spell: Spell } | null = null;
  const at = new Vector3(0, 0, 0);
  const eye = new Vector3(0, 3, 9);
  const look = new Vector3(0, 1.2, -5);

  const speak = (key: string) => {
    if (voice) audio.speak(text(key));
  };
  const earn = (n: number) => {
    fireflies = Math.max(0, fireflies + n);
    hud.fireflies(fireflies);
  };
  const equip = (ids: SpellId[]) => {
    equipped = ids;
    hud.equip(ids);
    input.drawing.shapes = ids.map((id) => SPELLS[id].shape);
  };
  const drawing = (on: boolean) => {
    const drawn = on && style === 'mage';
    input.drawing.enabled = drawn;
    input.sword.enabled = style === 'sword';
    hud.showSpells(drawn);
    hud.charge(on && style === 'sword' ? 0 : null);
    if (!on) trail.clear();
  };
  const lane = (): number => {
    const { laneX, leanX, tracked } = input.state;
    return tracked ? Math.max(-1.15, Math.min(1.15, laneX + leanX * 0.45)) : 0;
  };
  /** The sword or the arm is held up in front of the body. */
  const guarding = () => {
    const h = input.state.hands[input.sword.hand];
    return style === 'sword' && h.visible && h.y > -0.42 && h.y < 0.65 && Math.abs(h.x) < 0.85 && h.speed < 2.6;
  };
  const body = (): BodyNow => ({ lane: lane(), crouch: input.state.crouch, lift: input.state.lift, guard: guarding() });
  const anyHand = (above: number) => input.state.tracked && SIDES.some((s) => input.state.hands[s].visible && input.state.hands[s].y > above);

  const stopListening = input.onEvent((event) => {
    if (event.type === 'swing') onSwing(event.direction, event.hand, event.speed);
    if (event.type === 'drawn') {
      const spell = spellOf(event.shape);
      if (spell && equipped.includes(spell.id)) {
        // The wobbly line becomes a perfect one for a moment. This tells the child: I have understood you.
        const xs = event.line.map((p) => p.x);
        const ys = event.line.map((p) => p.y);
        const middle = onAir({ x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 });
        const size = Math.max(0.28, (Math.max(...ys) - Math.min(...ys)) * 0.5 * DRAW);
        const points = shapeLine(spell.shape);
        const every = Math.max(1, Math.floor(points.length / 20));
        const dense = points.length > 20 ? points.filter((_, i) => i % every === 0 || i === points.length - 1) : points.flatMap((p, i) => (i === 0 ? [p] : [1, 2, 3, 4].map((k) => ({ x: points[i - 1]!.x + ((p.x - points[i - 1]!.x) * k) / 4, y: points[i - 1]!.y + ((p.y - points[i - 1]!.y) * k) / 4 }))));
        glyph = { line: dense.map((p) => middle.clone().add(new Vector3(p.x * size, p.y * size, 0))), age: 0, spell };
        trail.clear();
      } else sounds.nothing();
      onSpell(spell);
    }
  });

  /** From the place of a hand to the place in the air in front of the hero. */
  function onAir(p: { x: number; y: number }): Vector3 {
    return new Vector3(at.x + p.x * DRAW, at.y + 1.0 + p.y * DRAW * 0.9, at.z - 0.45);
  }

  // --- the story --------------------------------------------------------------------------------------------------
  function* walkTo(goal: number): Script {
    view = WALK;
    let steps = 0;
    while (distance < goal - 0.05) {
      const dt: number = yield;
      // The camera moves by itself. A child who runs along gets there faster.
      const speed = 4.4 + input.state.runIntensity * 3.2;
      walking = damp(walking, Math.min(1, (goal - distance) / 1.6 + 0.15), 5, dt);
      distance = Math.min(goal, distance + speed * walking * dt);
      steps += dt * (2.1 + walking * 1.7);
      if (steps > 1) {
        steps = 0;
        sounds.step();
        particles.burst({ at: at.clone().add(new Vector3(0, 0.05, 0.1)), count: 3, sprite: 'dust', light: false, colour: '#cdbb98', speed: 0.5, size: 0.22, grow: 2, life: 0.5, alpha: 0.4 });
      }
    }
    walking = 0;
  }

  /** Shows a spell until it has been drawn once. Goes on by itself after a while, so nobody gets stuck. */
  function* teach(id: SpellId): Script {
    let done = false;
    let wrong = 0;
    onSpell = (spell) => {
      if (spell?.id === id) done = true;
      else wrong = 1.4;
      if (spell && spell.id === id) launch(spell, []);
    };
    drawing(true);
    speak(`draw.${id}`);
    for (let left = 40; !done && left > 0; ) {
      hud.element.dataset['wants'] = id;
      hud.teach(id, text(wrong > 0 ? 'again' : `draw.${id}`));
      const dt: number = yield;
      left -= dt;
      wrong -= dt;
    }
    hud.element.dataset['wants'] = '';
    hud.quiet();
    if (done) sounds.star();
    onSpell = () => undefined;
    yield* wait(1.1);
  }

  function launch(spell: Spell, targets: Vector3[]): void {
    const hand = input.drawing.hand;
    hud.used(spell.id);
    sounds.cast(spell.id);
    show.cast(spell, hero.hands[hand].clone(), targets, at.y);
    hero.show('focus', 0.6);
  }

  function* battle(wave: ConstructorParameters<typeof Battle>[0]['wave'], seed: number): Script<number> {
    const rules = new Battle({ wave, difficulty, seed, kindness, spells: equipped, style });
    const now = new Fight({ scene, camera, hero, nursery, show, particles, sounds, hud, armoury }, rules, new Vector3(roadX(-distance), at.y, -distance), cover);
    let thrower: Side = 'right';
    now.from = () => hero.hands[thrower].clone();
    now.signAfter = difficulty === 'big' ? 5 : 0.6;
    fight = now;
    const isBoss = wave.includes('boss');
    view = isBoss ? BOSS : FIGHT;
    music.drive = isBoss ? 1 : 0.75;
    let splats = 0;
    let bossLife = 0;
    let idle = 0;
    let wrong = 0;
    const take = (events: ReturnType<Battle['update']>) => {
      for (const e of events) {
        now.handle(e, at);
        if (e.type === 'hit' && e.strong) earn(isBoss ? 2 : 0);
        else if (e.type === 'pop') earn(isBoss ? 15 : 4);
        else if (e.type === 'avoided') earn(1);
        else if (e.type === 'splat') {
          splats++;
          earn(-2);
        } else if (e.type === 'attack') speak(e.attack.kind === 'gaze' ? 'hide' : e.attack.answer);
        else if (e.type === 'resting') sounds.nothing();
      }
    };
    onSpell = (spell) => {
      if (!spell) {
        wrong = 1.3;
        return;
      }
      idle = 0;
      hud.quiet();
      const events = rules.cast(spell.id);
      const cast = events.find((e) => e.type === 'cast');
      if (cast) launch(spell, cast.targets.map((e) => now.aim(e)));
      take(events);
    };
    onSwing = (direction, side, speed) => {
      if (style === 'mage') return;
      idle = 0;
      hud.quiet();
      thrower = side;
      if (style === 'sword') {
        sounds.swing(speed);
        now.colour = input.sword.colour ?? '#ffb347';
        const before = rules.charge;
        const events = rules.strike(direction);
        if (events.some((e) => e.type === 'hit')) sounds.clang();
        if (before < 1 && rules.charge >= 1) {
          sounds.charged();
          hud.tell(text('glowing'), 'swing');
          idle = -2;
        }
        take(events);
      } else take(rules.throwDagger(lane()));
    };
    drawing(true);
    const patience = { small: 5, medium: 7, big: 11 }[difficulty];
    while (!rules.won) {
      const dt: number = yield;
      take(rules.update(dt, body()));
      now.update(dt, at);
      for (const id of equipped) hud.rest(id, rules.rest(id));
      if (isBoss) hud.bossLife(rules.enemies[0] ? rules.enemies[0].life / (bossLife ||= rules.enemies[0].life) : 0);
      // Help comes by itself: first the picture of the shape, large and moving.
      idle += input.drawing.line.length ? 0 : dt;
      wrong -= dt;
      const foe = rules.enemies.find((e) => e.arriving === 0);
      hud.element.dataset['wants'] = foe?.fears ?? '';
      if (style === 'sword') hud.charge(rules.charge, input.sword.colour ?? undefined);
      if (rules.attack) hud.quiet();
      else if (foe && (idle > patience || wrong > 0)) help(foe.fears, wrong > 0);
      else if (idle > 0) hud.quiet();
    }
    onSpell = () => undefined;
    onSwing = () => undefined;
    hud.element.dataset['wants'] = '';
    hud.quiet();
    hud.bossLife(null);
    music.drive = 0.25;
    hero.show('joy', 1.6);
    for (let left = 1.5; left > 0; ) {
      const dt: number = yield;
      left -= dt;
      now.update(dt, at);
    }
    return splats;
  }

  function help(answer: Answer, missed: boolean): void {
    if (answer === 'dagger') hud.tell(text('throw'), 'throw');
    else if (answer === 'across' || answer === 'down' || answer === 'up') hud.tell(text(difficulty === 'small' ? 'swing' : `cut.${answer satisfies Cut}`), 'swing');
    else hud.teach(answer, text(missed ? 'again' : `draw.${answer}`));
  }

  function endFight(): void {
    fight?.dispose();
    fight = null;
  }

  /** Puts the next pieces of a house in their place. */
  function* build(): Script {
    drawing(false);
    for (let next = nextPiece(save.get()); next; next = nextPiece(save.get())) {
      const { building, piece } = next;
      const site = SITES[building]!;
      const s = Math.sign(site.at.x);
      view = { side: site.at.x * 0.5, up: 2.3, back: 5.2, lookSide: site.at.x * 0.7, lookUp: 1.4, ahead: 8 };
      yield* wait(0.5);
      const thing = world.sites.get(building)!.get(piece)!;
      const now = new Carry(scene, particles, thing, world.ghost(building, piece), new Vector3(site.at.x - s * 3.6, 1.25, 0), difficulty, piece === 'chimney' ? 0.9 : 0.55);
      carry = now;
      sounds.star();
      const guide = new LiftGuide();
      const said = new Set<string>();
      const points = { left: new SmoothPoint(), right: new SmoothPoint() };
      while (!now.loose.done) {
        const dt: number = yield;
        const hands = SIDES.filter((side) => {
          const up = input.state.tracked && input.state.hands[side].visible && input.state.hands[side].y > -0.6;
          if (!up) points[side].reset();
          return up;
        }).map((side) => ({
          ...points[side].follow(dt, inPicture(handOnScreen(input.state.hands[side], side))), closed: null, from: hero.hands[side].clone(),
        }));
        for (const e of now.update(dt, hands, camera)) {
          if (e.type === 'lift') sounds.lift();
          if (e.type !== 'place') continue;
          save.set(place(save.get()));
          sounds.place(save.get().built.length - 1);
          const spot = new Vector3(now.loose.x, now.loose.y, site.at.z + 1.4);
          particles.burst({ at: spot, count: 30, sprite: 'spark', colour: ['#ffd98a', '#fff0b8'], speed: 3.2, size: 0.18, life: 0.8, drag: 2 });
          particles.burst({ at: spot.clone().setY(0.2), count: 14, sprite: 'dust', light: false, colour: '#d8c6a2', speed: 2.4, size: 0.6, grow: 2.2, life: 0.9, drag: 2.5, alpha: 0.5 });
          show.shake = 0.35;
          hero.show('joy', 1);
          earn(1);
        }
        const key = guide.update(dt, hands.length > 0, now.lifter.held !== null);
        if (!said.has(key) && save.get().built.length < 3) speak(key);
        said.add(key);
        const { thing: here, goal } = now.onScreen(camera);
        wisp.update(dt, { step: key, hand: hands[now.leading] ?? null, progress: now.lifter.held ? 1 : now.lifter.progress, thing: here, goal });
        hud.element.dataset['step'] = key;
        hud.element.dataset['thing'] = [here, goal].map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`).join(';');
        hud.tell(text(key), key === 'carry' ? undefined : 'reach');
      }
      hud.quiet();
      wisp.hide();
      delete hud.element.dataset['step'];
      for (let left = 0.55; left > 0; ) {
        const dt: number = yield;
        left -= dt;
        now.update(dt, [], camera);
      }
      now.dispose();
      carry = null;
      world.show(save.get());
      if (isBuilt(save.get(), building)) {
        sounds.fanfare();
        speak('done');
        hud.tell(text('done'));
        for (let i = 0; i < 6; i++) {
          particles.burst({ at: new Vector3(site.at.x + (Math.random() - 0.5) * 4, 3 + Math.random() * 2, site.at.z + 1.5), count: 26, sprite: 'star', colour: ['#ffd98a', '#ff9acb', '#7df0c8', '#b9a4ff'], speed: 2.6, size: 0.18, life: 1.5, gravity: 1.6, drag: 1.2, spin: 3 });
          yield* wait(0.45);
        }
        hud.quiet();
      }
    }
    view = WALK;
  }

  function* tutorial(): Script {
    drawing(false);
    armoury.show(false);
    hud.tell(text('wake'), 'handsUp');
    speak('wake');
    yield* until(() => anyHand(-0.15), 25);
    hud.quiet();
    // The ember in the wand wakes up.
    armoury.show(true);
    sounds.lift();
    hero.show('joy', 2);
    for (let i = 0; i < 8; i++) {
      particles.burst({ at: hero.hands.right.clone(), count: 9, sprite: 'spark', colour: ['#ffd98a', '#ff9a3c', '#fff0b8'], speed: 1.8, size: 0.14, life: 0.9, drag: 2, swirl: 3 });
      yield* wait(0.12);
    }
    if (save.get().built.length === 0) {
      save.set({ pieces: 1 });
      yield* build();
    }
    view = FIGHT;
    equip(['shield']);
    yield* teach('shield');
    equip(['shield', 'fire']);
    yield* battle(['straw'], 5);
    endFight();
    save.set({ learned: true });
  }

  /** Mage, sword or shadow, and for the mage which spells come along. */
  function* choose(): Script {
    let picked: Style | null = null;
    choosing = true;
    speak('who');
    const colours: Record<Style, string> = { mage: '#ff8a34', sword: '#ffcf5a', shadow: '#9d7bff' };
    hud.ask(text('who'), (['mage', 'sword', 'shadow'] as const).map((id) => ({ id, label: text(id), picture: STYLE_PICTURES[id], colour: colours[id] })), (id) => (picked = id as Style));
    yield* until(() => picked !== null);
    style = picked!;
    armoury.hold(style, 'right');
    hud.clearPanel();
    const known = spellbook(save.get());
    if (style === 'mage' && known.length > 5) {
      let taken: SpellId[] | null = null;
      yield* wait(0.5);
      speak('book');
      hud.book(text('book'), known, save.get().equipped.filter((id) => known.includes(id)), text('ready'), (ids) => (taken = ids));
      yield* until(() => taken !== null);
      save.set({ equipped: taken! });
      hud.clearPanel();
    }
    choosing = false;
    sounds.star();
  }

  function* quest(): Script {
    const before = fireflies;
    let splats = 0;
    equip(atHand(spellbook(save.get()), save.get().equipped));
    drawing(false);
    music.play(QUEST_SONG);
    const first = Math.min(save.get().stop, QUEST.length - 1);
    if (first > 0) {
      distance = QUEST[first]!.at - 7;
      snap();
    }
    for (const [i, stop] of QUEST.entries()) {
      if (i < first) continue;
      save.set({ stop: i });
      hud.progress(i, QUEST.length);
      music.drive = 0.25;
      yield* walkTo(stop.at);
      const last = stop.wave.includes('boss');
      if (last) {
        hud.tell(text('boss'));
        speak('boss');
      }
      view = last ? BOSS : FIGHT;
      if (style === 'mage' && stop.teaches && equipped.includes(stop.teaches) && (save.get().quests < 2 || difficulty === 'small')) yield* teach(stop.teaches);
      if (last) window.setTimeout(() => sounds.bell(), 500);
      splats += yield* battle(style === 'sword' && !last ? [...stop.wave, ...stop.wave] : stop.wave, 100 * save.get().quests + i);
      if (last) {
        sounds.bell();
        sounds.fanfare();
        hud.tell(text('friend'));
        speak('friend');
        for (let left = 3.6; left > 0; ) {
          const dt: number = yield;
          left -= dt;
          fight?.update(dt, at);
          if (Math.random() < dt * 4) particles.burst({ at: at.clone().add(new Vector3((Math.random() - 0.5) * 6, 2 + Math.random() * 2, -4)), count: 20, sprite: 'star', colour: ['#ffd98a', '#ff9acb', '#7df0c8', '#b9a4ff'], speed: 2.2, size: 0.17, life: 1.3, gravity: 1.5, drag: 1 });
        }
        hud.quiet();
      }
      drawing(false);
      endFight();
    }
    hud.progress(0, 0);
    const stars = 1 + (splats <= 8 ? 1 : 0) + (splats <= 3 ? 1 : 0);
    // Saved before the stars are counted, so nobody loses the reward by leaving early.
    save.set({ ...pay(save.get()), stop: 0 });
    hud.praise(stars, fireflies - before, text('won'));
    speak('won');
    for (let i = 0; i < stars; i++) {
      yield* wait(0.4);
      sounds.star();
    }
    yield* wait(3.4);
    hud.curtainDown(true);
    yield* wait(0.8);
    hud.clearPanel();
    distance = 0;
    snap();
    music.play(VILLAGE_SONG);
    music.drive = 0;
    yield* wait(0.3);
    hud.curtainDown(false);
    yield* wait(0.6);
  }

  function* story(): Script {
    equip([...STARTER]);
    world.show(save.get());
    drawing(false);
    yield* wait(1.2);
    if (!save.get().learned) yield* tutorial();
    for (;;) {
      yield* build();
      yield* choose();
      yield* quest();
    }
  }
  const tale = story();
  tale.next();

  // --- every frame --------------------------------------------------------------------------------------------------
  function aimCamera(): { eye: Vector3; look: Vector3 } {
    const z = -distance;
    const [x, xa] = [roadX(z), roadX(z - view.ahead)];
    const ground = groundY(x, z);
    return {
      // On the way the camera stays above the road, or it would cut corners through trees and walls.
      eye: new Vector3((view === WALK ? roadX(z + view.back) : x) + view.side + lane() * 0.22, ground + view.up, z + view.back),
      look: new Vector3(x * 0.45 + xa * 0.55 + view.lookSide + lane() * 0.1, ground + view.lookUp, z - view.ahead),
    };
  }
  function snap(): void {
    const aim = aimCamera();
    eye.copy(aim.eye);
    look.copy(aim.look);
  }

  function draw(dt: number): void {
    t += dt;
    const z = -distance;
    const x = roadX(z);
    at.set(damp(at.x, x + lane() * STEP, 12, dt), groundY(x, z), z);
    hero.root.position.copy(at);
    hero.root.rotation.y = Math.PI + (walking > 0.05 ? Math.atan2(roadX(z) - roadX(z - 1), 1) : 0);
    hero.update(dt, input.state, { run: walking, sideStep: null });
    armoury.update(dt, input, fight?.battle.charge ?? 0, camera);
    if (style === 'shadow' && Math.random() < dt * (8 + input.state.crouch * 40)) {
      particles.burst({ at: at.clone().add(new Vector3((Math.random() - 0.5) * 0.5, 0.15 + Math.random() * 0.5, 0.1)), count: 1, sprite: 'smoke', light: false, colour: ['#3a2a5c', '#5a3f9c'], speed: 0.2, push: new Vector3(0, 0.35, 0.1), size: 0.35, grow: 1.8, life: 0.9, alpha: 0.45, spin: 0.6 });
    }

    const { line, hand } = input.drawing;
    if (input.drawing.enabled) {
      if (line.length > 1) {
        trail.set(roundLine(line).map(onAir));
        sparkle += dt;
        const head = onAir(line.at(-1)!);
        if (sparkle > 0.045) {
          sparkle = 0;
          sounds.spark(line.at(-1)!.y);
          particles.burst({ at: head, count: 2, sprite: 'spark', colour: ['#ffd98a', '#fff0b8'], speed: 0.7, size: 0.11, life: 0.5, gravity: 0.6 });
        }
      } else {
        const h = input.state.hands[hand];
        // A short tail of light follows every raised hand, so children see at once that their hand is the brush.
        if (input.state.tracked && h.visible && h.y > -0.7) trail.add(onAir(h));
      }
    }
    trail.update(dt, camera);
    if (glyph) {
      glyph.age += dt;
      const k = Math.min(1, glyph.age / 0.42);
      const middle = glyph.line.reduce((s, p) => s.add(p), new Vector3()).divideScalar(glyph.line.length);
      const grow = 1 + 0.35 * Math.sin(k * Math.PI);
      perfect.colour = glyph.spell.colour;
      perfect.power = (1 - k) ** 0.7 * 1.5;
      perfect.set(glyph.line.map((p) => p.clone().sub(middle).multiplyScalar(grow).add(middle)));
      if (k >= 1) {
        glyph = null;
        perfect.clear();
      }
    }
    perfect.update(dt, camera);
    if (style === 'mage' && Math.random() < dt * 9) particles.burst({ at: hero.hands.right.clone().add(new Vector3(0, 0.1, -0.05)), count: 1, colour: ['#ffb45e', '#ffd98a'], speed: 0.15, push: new Vector3(0, 0.4, 0), size: 0.07, life: 0.7 });
    // Sparks stay behind the magic light, so its way through the air can be seen.
    if (carry?.lit && Math.random() < dt * 50) particles.burst({ at: carry.light, count: 1, sprite: 'spark', colour: ['#ffd98a', '#fff0b8', '#ffb45e'], speed: 0.25, push: new Vector3(0, -0.35, 0), size: 0.12, life: 0.7, drag: 2, swirl: 2 });

    show.update(dt, camera, at);
    particles.update(dt);
    const aim = aimCamera();
    for (const axis of ['x', 'y', 'z'] as const) {
      eye[axis] = damp(eye[axis], aim.eye[axis], walking > 0.05 ? 7 : 2.6, dt);
      look[axis] = damp(look[axis], aim.look[axis], walking > 0.05 ? 7 : 2.6, dt);
    }
    camera.position.copy(eye);
    if (!calm) camera.position.add(new Vector3(Math.sin(t * 41) * 0.045, Math.sin(t * 53) * 0.04, 0).multiplyScalar(show.shake));
    camera.lookAt(look);
    world.update(dt, new Vector3(x, 0, z - 2), at, particles);
    music.update();
    stage.render();
  }

  stage.onResize = (pixels) => particles.resize(pixels, camera.fov);
  particles.amount = quality.particles * (calm ? 0.6 : 1);
  stage.setQuality(quality);
  snap();

  return {
    update(dt) {
      music.volume = 1;
      tale.next(dt);
      cursor.update(dt, choosing);
      draw(dt);
    },
    idle(dt) {
      music.volume = 0.35;
      draw(dt);
    },
    resize(width, height) {
      camera.aspect = width / Math.max(1, height);
      // On narrow screens the picture must stay wide enough for three enemies.
      camera.fov = camera.aspect < 1.5 ? 38 * Math.min(1.5, 1.5 / camera.aspect) : 38;
      camera.updateProjectionMatrix();
      stage.resize(width, height);
    },
    setQuality(next) {
      stage.setQuality(next);
      world.setQuality(next);
      particles.amount = next.particles * (calm ? 0.6 : 1);
    },
    dispose() {
      stopListening();
      input.drawing.enabled = false;
      input.sword.enabled = false;
      endFight();
      assets.dispose();
      stage.dispose();
      hud.dispose();
    },
  };
};
