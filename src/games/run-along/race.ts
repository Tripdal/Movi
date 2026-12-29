import { DirectionalLight, PerspectiveCamera, Scene, Vector3, type Object3D } from 'three';
import { Assets } from '../../engine/assets';
import { Particles } from '../../engine/fx/particles';
import type { Game, GameContext } from '../../engine/game';
import { Hero } from '../../engine/hero/hero';
import type { GestureIcon } from '../../engine/icons';
import type { Kindness } from '../../engine/kindness';
import { characterLook } from '../../engine/look';
import type { Music } from '../../engine/music';
import type { QualityLevel, QualitySettings } from '../../engine/quality';
import { until, wait, type Script } from '../../engine/script';
import { damp, Stage } from '../../engine/stage';
import type { Side } from '../../tracking/api';
import { bustle, type Coin, type Hurdle, type Speed } from './rules/course';
import type { LevelId, PartKind } from './rules/levels';
import { Hop, Steering } from './rules/moves';
import { RULES, Run, spread, type RunBody, type RunEvent } from './rules/run';
import { signFor, type Sign } from './rules/signs';
import type { Hud } from './view/hud';
import { LANDS } from './view/lands';
import { FLY, Props } from './view/props';
import type { Sounds } from './view/sounds';
import { LANE, LOOP, roadTurn, roadX } from './view/terrain';
import { Twists } from './view/twists';
import { World } from './view/world';

const SIDES: Side[] = ['left', 'right'];
const SPARKS = ['#ffc928', '#fff0a8', '#ffe37a'];
const PARTY = ['#ffc928', '#ff7a5c', '#58c4f0', '#8fd14f', '#ff9dba'];

/** Hurdles are visible long before they are announced, on every level. */
const seenOn = (level: QualityLevel) => (level === 'low' ? 64 : 95);

/** Where the camera stands, seen from the hero, and where it looks. */
interface View {
  side: number;
  up: number;
  back: number;
  lookUp: number;
  ahead: number;
  /** 0 = behind the hero, half a turn = in front of the hero. */
  around: number;
  /** Follows the path instead of the hero. */
  road: boolean;
  soft: number;
}
const START: View = { side: 1.5, up: 1.6, back: 4.1, lookUp: 0.55, ahead: 1.5, around: 0, road: false, soft: 2.4 };
const RACE: View = { side: 0, up: 2.3, back: 4.2, lookUp: 0.85, ahead: 4.4, around: 0, road: true, soft: 6 };
const LOW: View = { ...RACE, up: 1.75, back: 4.5, lookUp: 0.8, ahead: 5 };
const HIGH: View = { ...RACE, up: 2.5, back: 5.2, lookUp: 1.1, ahead: 5.5, soft: 4 };
/** Looks back over the shoulder, at the boulder. */
const CHASED: View = { ...RACE, side: 0.7, up: 1.75, back: 5, lookUp: 1.25, ahead: 2.2, around: Math.PI };
/** At the finish the camera flies half around the hero. */
const FINISH: View = { side: 0, up: 1.35, back: 4.3, lookUp: 0.95, ahead: 0, around: 2.75, road: false, soft: 7 };
const VIEWS: Partial<Record<PartKind, View>> = { sledge: LOW, chase: CHASED, glide: HIGH, leap: HIGH, jelly: HIGH };

const PART_ICONS: Record<PartKind, GestureIcon> = {
  waves: 'jump', sledge: 'dodgeRight', jelly: 'jump', treasure: 'handsUp', smash: 'swing', chase: 'run', dance: 'free', glide: 'wings', stones: 'dodgeRight', leap: 'jump',
};

export interface RaceOptions {
  context: GameContext;
  quality: QualitySettings;
  level: LevelId;
  hud: Hud;
  sounds: Sounds;
  music: Music;
  kindness: Kindness;
  text: (key: string) => string;
  /** The stars have been shown. */
  onEnd: () => void;
  onFinish: (stars: number, coins: number) => void;
}
export interface PlayOptions {
  speed: Speed;
  from: number;
  seed: number;
  /** Nobody has played here before. */
  first: boolean;
}

/** One land with the hero in it. It can be run through again and again. */
export interface Race extends Omit<Game, 'idle'> {
  readonly level: LevelId;
  play(options: PlayOptions): void;
  /** Stands behind the menu until somebody plays. */
  rest(): void;
  idle(dt: number): void;
  /** Metres of a run that is not finished, otherwise 0. */
  readonly at: number;
}

export async function createRace({ context, quality, level, hud, sounds, music, kindness, text, onEnd, onFinish }: RaceOptions): Promise<Race> {
  const { container, input, audio, difficulty, calm, voice } = context;
  const land = LANDS[level];
  const scene = new Scene();
  const camera = new PerspectiveCamera(44, 16 / 9, 0.1, 400);
  const stage = new Stage(container, scene, camera, new DirectionalLight(), quality, land.grade);
  const assets = new Assets(stage.renderer);
  const [world, heroModel, things, own] = await Promise.all([
    World.create(scene, stage.renderer, assets, quality, land), assets.model('hero-runner'), assets.model('dash'), land.model ? assets.model(land.model) : null,
  ]).catch((reason: unknown) => {
    // No connection: nothing half built stays behind.
    assets.dispose();
    stage.dispose();
    throw reason;
  });
  stage.sun = world.backdrop.sun;
  const hero = new Hero(heroModel, 'away');
  hero.root.rotation.order = 'YXZ';
  for (const m of hero.materials) characterLook(m, '#fff4d6', 0.6);
  scene.add(hero.root);
  const particles = new Particles({ add: (...o: Object3D[]) => scene.add(...o) });
  const props = new Props(scene, things, own, particles, land);
  const twists = new Twists(scene, own, land, particles, sounds);
  const ground = (z: number) => land.y(roadX(z), z);

  const steering = new Steering();
  const hop = new Hop();
  let run = new Run({ difficulty, seed: 1, kindness, level });
  let view: View = START;
  let running = false;
  let resting = true;
  let duckFor = 0;
  let shake = 0;
  let steps = 0;
  let t = 0;
  let dizzy = 0;
  let orbit = 0;
  let wasUp = false;
  let swung = false;
  let pitch = 0;
  let flight: keyof typeof FLY = 'glide';
  const seen = new Map<string, number>();
  const at = new Vector3();
  const eye = new Vector3();
  const look = new Vector3();

  const speak = (key: string) => {
    if (voice) audio.speak(text(key));
  };
  /** The first few times something is said as well as shown. */
  const often = (key: string, most: number) => {
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    return n <= most;
  };
  const speedShare = () => Math.min(1, run.speed / run.pace.fastest);
  const lifted = () => run.air * FLY[flight];
  const body = (): RunBody => {
    const { state } = input;
    const now = {
      lane: steering.lane,
      crouch: state.tracked ? state.crouch : 0,
      lift: state.tracked ? state.lift : 0,
      pace: state.tracked ? state.runIntensity : 0,
      hands: state.tracked ? SIDES.filter((s) => state.hands[s].visible).map((s) => state.hands[s]) : [],
      swing: swung,
    };
    swung = false;
    return now;
  };
  const secondsTo = (hurdle: Hurdle) => (hurdle.at - run.distance) / Math.max(run.speed, 0.5);
  const nextIf = (answer: Hurdle['answer']) => (run.next?.answer === answer ? run.next : null);
  const puff = (count: number, size: number, speed: number, alpha = 0.6) =>
    particles.burst({ at: at.clone().setY(at.y + 0.1), count, sprite: 'dust', light: false, colour: land.dust, speed, size, grow: 2, life: 0.5, drag: 3, alpha });

  const stopListening = input.onEvent((event) => {
    if (resting) return;
    if (event.type === 'jump') {
      const log = running ? nextIf('jump') : null;
      const left = log ? secondsTo(log) : Infinity;
      sounds.hop();
      puff(9, 0.3, 1.6);
      // On the moon the rules make the jump.
      if (!(running && run.level.idea === 'leap') && run.air < 0.05) hop.start(left < RULES[difficulty].early * kindness.time ? Math.max(0, left) : null);
    }
    if (event.type === 'duckStart') {
      const bar = running ? nextIf('duck') : null;
      const left = bar ? secondsTo(bar) : Infinity;
      duckFor = left < RULES[difficulty].early * kindness.time ? left + 0.42 : 0.15;
      sounds.duck();
    }
    if (event.type === 'dodgeLeft' || event.type === 'dodgeRight') {
      steering.dodge(event.type === 'dodgeLeft' ? -1 : 1);
      sounds.aside();
    }
    if (event.type === 'swing' || event.type === 'push') swung = true;
  });

  // --- what the rules say --------------------------------------------------------------------------------------------
  let sign: { hurdle: Hurdle; total: number } | null = null;
  let dance: { icons: GestureIcon[]; first: number; done: number; missed: number[] } | null = null;
  let hintFor = 0;

  function announce(hurdle: Hurdle): void {
    const { word } = signFor(hurdle, steering.lane);
    sign = { hurdle, total: Math.max(0.3, secondsTo(hurdle)) };
    sounds.warn(hurdle.answer);
    if (often(word, difficulty === 'small' ? 5 : 2)) speak(word);
  }

  function showSign(now: RunBody): void {
    if (!sign) return hud.warn(null);
    const { hurdle, total } = sign;
    const { icon, lane }: Sign = signFor(hurdle, now.lane);
    const good = hurdle.answer === 'aside' ? hurdle.lanes.every((l) => Math.abs(now.lane - l) >= RULES[difficulty].width) : hurdle.answer === 'jump' ? hop.height > 0.2 || run.air > 0.2 : hurdle.answer === 'duck' && now.crouch > RULES[difficulty].crouch;
    hud.warn(icon, secondsTo(hurdle) / total, good, lane);
  }

  function step(hurdle: Hurdle, good: boolean): void {
    if (!dance || hurdle.id < dance.first) return;
    if (!good) dance.missed.push(dance.done);
    dance.done++;
    hud.steps(dance.icons, dance.done, dance.missed);
  }

  function handle(e: RunEvent): void {
    switch (e.type) {
      case 'announce': return announce(e.hurdle);
      case 'coin': return take(e.coin);
      case 'finish': return;
      case 'part': {
        const { kind, from, to } = e.part;
        view = VIEWS[kind] ?? RACE;
        if (kind === 'glide') flight = 'glide';
        hud.tell(text(`part.${kind}`), PART_ICONS[kind], true);
        hintFor = kind === 'chase' ? 6 : 3.4;
        if (often(`part.${kind}`, 3)) speak(`part.${kind}`);
        sounds.sparkle();
        if (kind === 'dance') {
          const list = run.course.hurdles.filter((h) => h.at >= from && h.at <= to);
          dance = { icons: list.map((h) => signFor(h, 0).icon), first: list[0]?.id ?? 0, done: 0, missed: [] };
          hud.steps(dance.icons);
        }
        return;
      }
      case 'partEnd':
        view = RACE;
        dance = null;
        hud.steps(null);
        return;
      case 'escape':
      case 'perfect':
        if (e.type === 'escape') twists.crumble();
        hud.cheer(text(e.type));
        speak(e.type);
        hud.coins(run.coins);
        hero.show('joy', 1.6);
        sounds.fanfare();
        for (let i = 0; i < 4; i++) confetti();
        return;
      case 'caught':
        twists.crumble();
        stumble(e.lost, text('caught'), 1);
        return;
      case 'skip':
        sign = null;
        return;
      case 'fly':
        flight = e.kind;
        if (e.kind === 'jelly') hud.cheer(text('fly'));
        hero.show('joy', 1.4);
        hero.bounce(-0.9);
        return;
      case 'smash':
        props.use(e.hurdle);
        sounds.crack();
        hud.coins(run.coins);
        hud.cheer(text('smashed'));
        shake = 0.35;
        particles.burst({ at: at.clone().add(new Vector3(0, 1, -1)), count: 40, sprite: 'spark', colour: ['#a8f0ff', '#ffb8f0', '#ffffff', '#c8b0ff'], speed: 6, size: 0.26, life: 0.8, drag: 2, gravity: 3 });
        return;
      case 'clear': {
        sign = null;
        step(e.hurdle, true);
        if (e.hurdle.kind === 'jelly') {
          props.use(e.hurdle);
          sounds.boing();
          return;
        }
        if (e.hurdle.kind === 'wave') splash(20);
        sounds.clear();
        hero.show('grin', 0.9);
        particles.burst({ at: hero.chest.clone(), count: 14, sprite: 'star', colour: SPARKS, speed: 2.6, size: 0.17, life: 0.6, drag: 2, spin: 3 });
        return;
      }
      case 'bonk': {
        sign = null;
        step(e.hurdle, false);
        const { kind } = e.hurdle;
        if (kind === 'wall') {
          props.use(e.hurdle, false);
          sounds.crack();
        } else props.hit(e.hurdle);
        if (kind === 'wave') splash(60);
        else sounds.bonk(kind);
        if (kind === 'lava') {
          // A hop from the hot floor.
          hop.start(null);
          particles.burst({ at: at.clone(), count: 30, sprite: 'spark', colour: ['#ffb03a', '#ff6a1e'], speed: 3, push: new Vector3(0, 3, 0), size: 0.24, life: 0.8, gravity: 6 });
        }
        stumble(e.lost, text(`bonk.${kind}`), kind === 'log' ? 0.4 : 1.2);
      }
    }
  }

  function splash(count: number): void {
    sounds.splash();
    particles.burst({ at: at.clone().setY(at.y + 0.3), count, sprite: 'drop', light: false, colour: ['#ffffff', '#c8f6f4', '#7fdcd8'], speed: 2.8, push: new Vector3(0, 3.6, -1), size: 0.22, grow: 0.6, life: 0.9, gravity: 9 });
  }

  function stumble(lost: number, word: string, high: number): void {
    sounds.rest();
    if (lost > 0) {
      props.spill(at, lost);
      sounds.spill();
    }
    hud.coins(run.coins);
    hud.cheer(word);
    hero.bonk();
    dizzy = 1.5;
    shake = 0.5;
    particles.burst({ at: at.clone().add(new Vector3(0, high, -0.5)), count: 18, sprite: 'star', light: false, colour: ['#fff', '#ffe37a', '#ff7a5c'], speed: 3.6, size: 0.26, life: 0.7, drag: 2.5, spin: 4 });
    puff(12, 0.5, 2.2);
  }

  function take(coin: Coin): void {
    const place = props.take(coin, run.distance, at.z);
    sounds.coin();
    hud.coins(run.coins);
    if (coin.place === 'glow') props.call(place, hero.hands.left.y > hero.hands.right.y ? hero.hands.left : hero.hands.right);
    particles.burst({ at: place, count: 10, sprite: 'spark', colour: SPARKS, speed: 2.4, size: 0.16, life: 0.45, drag: 3 });
    particles.burst({ at: place, count: 1, sprite: 'ring', colour: '#ffe37a', speed: 0, size: 0.5, grow: 3, life: 0.3, alpha: 0.8 });
    if (coin.place !== 'path') hero.show('joy', 0.8);
  }

  /** Coins for a stretched arm get a word and a picture, the first few times. */
  let reachFor: Coin | null = null;
  function showReach(dt: number): void {
    if (hintFor > 0) {
      hintFor -= dt;
      if (hintFor <= 0) hud.quiet();
      return;
    }
    const next = sign ? undefined : run.course.coins.find((c) => (c.place === 'high' || c.place === 'left' || c.place === 'right') && c.at > run.distance && c.at - run.distance < run.speed * 2);
    if (!next) {
      if (reachFor) hud.quiet();
      reachFor = null;
      return;
    }
    const isNew = !reachFor;
    reachFor = next;
    if (!isNew) return;
    const key = next.place === 'high' ? 'high' : 'side';
    if (!often(key, 3)) return;
    hud.tell(text(key), next.place === 'high' ? 'handsUp' : 'swing');
    speak(key);
  }

  // --- the story ------------------------------------------------------------------------------------------------------
  function* intro(first: boolean): Script {
    view = START;
    yield* wait(0.7);
    if (first) {
      // The first seconds belong to the child: everything it does, Pim does too.
      hud.tell(text('copy'), 'handsUp');
      speak('copy');
      const { hands } = input.state;
      yield* until(() => input.state.tracked && SIDES.some((s) => hands[s].visible && hands[s].y > 0.1), 12);
      sounds.sparkle();
      hero.show('joy', 2);
      for (let i = 0; i < 8; i++) {
        for (const s of SIDES) particles.burst({ at: hero.hands[s].clone(), count: 4, sprite: 'star', colour: PARTY, speed: 1.6, size: 0.16, life: 0.8, drag: 2, spin: 3 });
        yield* wait(0.14);
      }
      yield* wait(0.8);
    }
    hud.tell(text('run'), 'run');
    speak('run');
    let ran = 0;
    for (let left = 9; left > 0 && ran < 0.7; ) {
      const dt: number = yield;
      left -= dt;
      ran += input.state.runIntensity > 0.25 ? dt : 0;
    }
    hud.quiet();
    sounds.whistle();
    hud.cheer(text('go'));
    speak('go');
    view = RACE;
  }

  function* race(): Script {
    running = true;
    hud.coins(0);
    while (!run.finished) {
      const dt: number = yield;
      const now = body();
      for (const e of run.update(dt, now)) handle(e);
      showSign(now);
      showReach(dt);
      hud.progress(run.distance / run.course.length);
      music.drive = 0.35 + 0.65 * bustle(run.distance / run.course.length) * speedShare();
    }
    sign = null;
    hud.warn(null);
    hud.quiet();
    hud.steps(null);
    hud.progress(null);
  }

  function* finish(): Script {
    sounds.fanfare();
    music.drive = 0.25;
    hero.show('joy', 9);
    // Runs out behind the gate, then turns to the friends of the finish line.
    for (let left = 1.1; left > 0; ) {
      const dt: number = yield;
      left -= dt;
      run.speed = damp(run.speed, 0, 3.2, dt);
      run.distance += run.speed * dt;
      if (Math.random() < dt * 9) confetti();
    }
    run.speed = 0;
    running = false;
    view = FINISH;
    for (let left = 2.2; left > 0; ) {
      const dt: number = yield;
      left -= dt;
      if (Math.random() < dt * 7) confetti();
    }
    onFinish(run.stars, run.coins);
    hud.praise(run.stars, run.coins, text('won'));
    speak('won');
    for (let i = 0; i < run.stars; i++) {
      yield* wait(0.4);
      sounds.star(i);
    }
    yield* wait(1.4);
    onEnd();
  }

  function confetti(): void {
    const from = at.clone().add(new Vector3((Math.random() - 0.5) * 6, 3 + Math.random() * 1.5, -1.5 + Math.random() * 3));
    particles.burst({ at: from, count: 16, sprite: 'petal', light: false, colour: PARTY, speed: 2.2, size: 0.17, grow: 1, life: 2.2, gravity: 1.8, drag: 1.4, spin: 5, swirl: 1 });
  }

  function* story(first: boolean): Script {
    yield* intro(first);
    yield* race();
    yield* finish();
  }
  let tale: Script | null = null;

  // --- every frame ------------------------------------------------------------------------------------------------------
  function aimCamera(): { eye: Vector3; look: Vector3 } {
    const { z } = at;
    const x = roadX(z);
    const up = lifted() * 0.8;
    const [out, forth] = [Math.sin(orbit), Math.cos(orbit)];
    if (view === FINISH) {
      // The hero ends up on the right side of the picture. The stars take the left one.
      const share = orbit / FINISH.around;
      return {
        eye: new Vector3(at.x + out * view.back, at.y + view.up, z + forth * view.back),
        look: new Vector3(at.x + forth * -1.25 * share, at.y + view.lookUp, z + out * 1.25 * share),
      };
    }
    const [behind, ahead] = [z + view.back * forth, z - view.ahead * forth];
    const lane = steering.lane * LANE;
    return {
      eye: new Vector3((view.road ? roadX(behind) : x) + view.side * forth + out * view.back + lane * 0.5, Math.max(at.y, ground(behind)) + view.up + up, behind),
      look: new Vector3((view.road ? roadX(ahead) : x) + lane * (view.road ? 0.35 : 1), (at.y + ground(ahead)) / 2 + view.lookUp + up, ahead),
    };
  }
  function snap(): void {
    move(0);
    orbit = view.around;
    const aim = aimCamera();
    eye.copy(aim.eye);
    look.copy(aim.look);
  }
  /** Puts the hero on the round land. At the end of the loop everything that is not land is moved along. */
  function move(dt: number): void {
    const z = -(run.distance % LOOP);
    const jump = z - at.z;
    if (jump > LOOP / 2) {
      eye.z += LOOP;
      look.z += LOOP;
    }
    const x = roadX(z) + steering.lane * LANE;
    at.set(dt === 0 || Math.abs(jump) > 5 ? x : damp(at.x, x, 24, dt), ground(z), z);
  }

  function draw(dt: number): void {
    t += dt;
    steering.update(dt, input.state);
    hop.update(dt);
    // Pim cannot stand still for joy.
    if (view === FINISH && hop.height === 0 && Math.sin(t * 2.4) > 0.9) hop.start(null);
    duckFor -= dt;
    move(dt);
    const part = running ? (run.part?.kind ?? null) : null;
    const share = running ? speedShare() : 0;
    const airborne = hop.height > 0.05 || run.air > 0.04;
    const sledging = part === 'sledge';
    const wings = part === 'glide' && spread(lastBody());
    pitch = damp(pitch, (part === 'glide' ? 0.55 * run.air : 0) + (sledging ? -0.12 : 0), 5, dt);
    hero.root.position.copy(at);
    hero.root.position.y += lifted() + (sledging ? 0.24 : 0);
    hero.root.rotation.set(pitch, Math.PI + (running ? roadTurn(at.z) : 0), 0);
    hero.update(dt, input.state, { run: sledging ? 0 : airborne ? share * 0.4 : share, hop: hop.height, duck: duckFor > 0 ? 1 : sledging ? 0.5 : 0, sideStep: running ? null : LANE * 0.5 });
    if (wasUp && !airborne) {
      sounds.land();
      hero.bounce(0.8);
      puff(12, 0.32, 2);
    }
    wasUp = airborne;
    if (running && !airborne && !sledging) {
      steps += dt * (2.1 + share * 1.7);
      if (steps > 1) {
        steps = 0;
        sounds.step(share);
        particles.burst({ at: at.clone().add(new Vector3((Math.random() - 0.5) * 0.3, 0.06, 0.15)), count: 4, sprite: 'dust', light: false, colour: land.dust, speed: 0.7, push: new Vector3(0, 0.5, 1.2), size: 0.26, grow: 2.2, life: 0.5, drag: 2, alpha: 0.5 });
      }
    }
    // Little stars circle around the head after a bonk.
    dizzy = Math.max(0, dizzy - dt);
    if (dizzy > 0) {
      for (const k of [0, 2.1, 4.2]) {
        const a = t * 7 + k;
        particles.burst({ at: hero.head.clone().add(new Vector3(Math.cos(a) * 0.42, 0.34, Math.sin(a) * 0.42)), count: 1, sprite: 'star', light: false, colour: '#ffe37a', speed: 0, size: 0.15, grow: 0.4, life: 0.22 });
      }
    }
    // At full speed the air itself shows it.
    const rush = sledging || part === 'glide' ? 26 : 14;
    if (share > 0.8 && part !== 'chase' && Math.random() < dt * rush * (calm ? 0.3 : 1)) {
      const s = Math.random() < 0.5 ? -1 : 1;
      particles.burst({ at: at.clone().add(new Vector3(s * (1.6 + Math.random() * 1.6), 0.5 + lifted() + Math.random() * 1.8, -5)), count: 1, sprite: 'streak', colour: '#ffffff', speed: 0, push: new Vector3(0, 0, 9), size: 0.5, grow: 1, life: 0.55, alpha: 0.28 });
    }

    props.light = run.light;
    props.update(dt, run.distance, at.z);
    twists.update({ dt, run, hero, at, running, finish: view === FINISH, spread: wings });
    particles.update(dt);
    shake = damp(shake, 0, 7, dt);
    // The camera keeps its distance along the path exactly and is soft in everything else.
    orbit = damp(orbit, view.around, view === FINISH ? 1.5 : 3.4, dt);
    const aim = aimCamera();
    const { soft } = view;
    const forward = running && view.road ? 9 : soft;
    for (const v of [eye, look]) v.z -= running ? run.speed * dt : 0;
    for (const axis of ['x', 'y', 'z'] as const) {
      const k = axis === 'z' ? forward : soft;
      eye[axis] = damp(eye[axis], aim.eye[axis], k, dt);
      look[axis] = damp(look[axis], aim.look[axis], k, dt);
    }
    camera.position.copy(eye);
    if (!calm) camera.position.add(new Vector3(Math.sin(t * 41) * 0.05, Math.sin(t * 53) * 0.05, 0).multiplyScalar(shake + (part === 'chase' ? run.danger * 0.25 : 0)));
    camera.lookAt(look);
    const back = view === FINISH || Math.cos(orbit) < 0;
    world.update(dt, new Vector3(roadX(at.z), 0, at.z + (back ? 4 : -4)), at, particles, running ? run.speed : 0);
    music.update();
    stage.render();
  }
  const lastBody = () => ({ hands: input.state.tracked ? SIDES.filter((s) => input.state.hands[s].visible).map((s) => input.state.hands[s]) : [] });

  function start({ speed, from, seed }: Pick<PlayOptions, 'speed' | 'from' | 'seed'>): void {
    run = new Run({ difficulty, seed, kindness, level, speed, from });
    props.start(run.course, run.first);
    running = false;
    sign = null;
    dance = null;
    hintFor = 0;
    duckFor = 0;
    view = START;
    hud.steps(null);
    hud.warn(null);
    hud.progress(null);
    hero.show('smile', 0.1);
    snap();
  }

  stage.onResize = (pixels) => particles.resize(pixels, camera.fov);
  const amount = (q: QualitySettings) => q.particles * (calm ? 0.6 : 1);
  particles.amount = amount(quality);
  stage.setQuality(quality);
  props.seen = seenOn(quality.level);
  start({ speed: 'medium', from: 0, seed: 1 });

  return {
    level,
    get at() {
      return running && !run.finished ? run.distance : 0;
    },
    play(options) {
      const longest = new Run({ difficulty, seed: options.seed, level, speed: options.speed }).course.length;
      start({ ...options, from: Math.min(options.from, longest * 0.9) });
      resting = false;
      hud.coins(0);
      tale = story(options.first);
      tale.next();
    },
    rest() {
      resting = true;
      tale = null;
    },
    update(dt) {
      if (tale?.next(dt).done) tale = null;
      draw(dt);
    },
    idle(dt) {
      draw(dt * (running ? 0 : 1));
    },
    resize(width, height) {
      camera.aspect = width / Math.max(1, height);
      camera.fov = camera.aspect < 1.5 ? 44 * Math.min(1.5, 1.5 / camera.aspect) : 44;
      camera.updateProjectionMatrix();
      stage.resize(width, height);
    },
    setQuality(next) {
      stage.setQuality(next);
      world.setQuality(next);
      props.seen = seenOn(next.level);
      particles.amount = amount(next);
    },
    dispose() {
      stopListening();
      assets.dispose();
      stage.dispose();
    },
  };
}
