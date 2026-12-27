import './playground.css';
import { DirectionalLight, type Object3D, PerspectiveCamera, Scene, Vector3 } from 'three';
import { Assets } from '../../engine/assets';
import type { SoundName } from '../../engine/audio';
import { el } from '../../engine/dom';
import { Particles } from '../../engine/fx/particles';
import type { CreateGame } from '../../engine/game';
import { GRADES } from '../../engine/grade';
import { Hero } from '../../engine/hero/hero';
import { t } from '../../engine/i18n';
import { GESTURE_ICONS, type GestureIcon } from '../../engine/icons';
import { characterLook } from '../../engine/look';
import { damp, Stage } from '../../engine/stage';
import type { PlayerEvent } from '../../tracking/api';
import { World } from './world';

const BOARD = ['run', 'jump', 'duckStart', 'dodgeLeft', 'dodgeRight', 'handsUp', 'push', 'swing'] as const satisfies readonly GestureIcon[];
type BoardGesture = (typeof BOARD)[number];

const SOUNDS: Partial<Record<PlayerEvent['type'], SoundName>> = {
  jump: 'jump',
  duckStart: 'duck',
  dodgeLeft: 'dodge',
  dodgeRight: 'dodge',
  handsUp: 'handsUp',
  push: 'push',
  swing: 'swing',
};

const PARTY = ['#ffc928', '#ff7a5c', '#58c4f0', '#8fd14f', '#ff9dba'];
/** The jump of the real body, a little bigger, because small jumps look tiny on a TV. */
const JUMP_HEIGHT = 0.9;

/** The village green with one hero who mirrors the player and names every movement that was recognised. */
export const createGame: CreateGame = async ({ container, input, audio, calm, quality }) => {
  const scene = new Scene();
  const camera = new PerspectiveCamera(36, 16 / 9, 0.1, 400);
  const stage = new Stage(container, scene, camera, new DirectionalLight(), quality, GRADES.day);
  const assets = new Assets(stage.renderer);
  const [world, model] = await Promise.all([World.create(scene, stage.renderer, assets, quality), assets.model('hero-runner')]);
  stage.sun = world.backdrop.sun;
  const hero = new Hero(model, 'player');
  for (const m of hero.materials) characterLook(m, '#fff4d6', 0.6);
  scene.add(hero.root);
  const particles = new Particles({ add: (...o: Object3D[]) => scene.add(...o) });

  /** Dust from the sand under the feet. */
  const puff = (count: number, side = 0) =>
    particles.burst({ at: new Vector3(hero.chest.x + side, 0.08, hero.root.position.z + 0.1), count, sprite: 'dust', light: false, colour: '#fff0cf', speed: 1.8, size: 0.3, grow: 2, life: 0.55, drag: 3, alpha: 0.6 });
  const party = (at: Vector3, count: number) => {
    particles.burst({ at: at.clone(), count, sprite: 'star', light: false, colour: PARTY, speed: 2.8, size: 0.2, life: 0.9, drag: 2, spin: 3, gravity: 1.5 });
    particles.burst({ at: at.clone(), count: 10, sprite: 'petal', light: false, colour: PARTY, speed: 2.2, size: 0.15, grow: 1, life: 1.8, gravity: 1.8, drag: 1.4, spin: 5, swirl: 1 });
  };
  const ring = (at: Vector3, colour: string, size: number) => particles.burst({ at: at.clone(), count: 1, sprite: 'ring', colour, speed: 0, size, grow: 3.4, life: 0.45, alpha: 0.85 });

  const call = el('div', { class: 'call', attrs: { 'aria-live': 'polite' } });
  const tiles = new Map<BoardGesture, { tile: HTMLElement; count: HTMLElement; total: number }>(
    BOARD.map((gesture) => {
      const count = el('b', { text: '0' });
      const tile = el(
        'li',
        { attrs: { 'data-gesture': gesture } },
        el('span', { class: 'icon', html: GESTURE_ICONS[gesture] }),
        gesture === 'run' ? el('i', {}, el('em')) : count,
      );
      return [gesture as BoardGesture, { tile, count, total: 0 }];
    }),
  );
  const board = el('ul', { class: 'board' }, ...[...tiles.values()].map((x) => x.tile));
  container.append(call, board);
  const runTile = tiles.get('run')!.tile;
  const runBar = runTile.querySelector('em')!;

  function announce(gesture: BoardGesture): void {
    const entry = tiles.get(gesture)!;
    entry.total++;
    entry.count.textContent = String(entry.total);
    const pulse = [{ transform: 'scale(1.28)', background: '#ffbe3d' }, { transform: 'scale(1)' }];
    entry.tile.animate(pulse, { duration: 550, easing: 'cubic-bezier(.3,1.5,.5,1)' });
    call.replaceChildren(
      el('span', { class: 'icon', html: GESTURE_ICONS[gesture] }),
      el('strong', { text: t(`gesture.${gesture}`) }),
    );
    call.animate(
      [
        { opacity: 0, transform: 'translate(-50%, 12%) scale(.7)' },
        { opacity: 1, transform: 'translate(-50%, 0) scale(1.06)', offset: 0.1 },
        { opacity: 1, transform: 'translate(-50%, 0) scale(1)', offset: 0.2 },
        { opacity: 1, transform: 'translate(-50%, 0) scale(1)', offset: 0.75 },
        { opacity: 0, transform: 'translate(-50%, -10%) scale(1)' },
      ],
      { duration: 1100 },
    );
  }

  let running = false;
  let airborne = false;
  let shake = 0;
  let lift = 0;
  let active = true;

  const stopListening = input.onEvent((event) => {
    if (!active) return;
    const sound = SOUNDS[event.type];
    if (sound) audio.play(sound);
    if (event.type in GESTURE_ICONS) announce(event.type as BoardGesture);
    switch (event.type) {
      case 'jump':
        hero.show('joy', 1);
        puff(14);
        break;
      case 'duckStart':
        hero.show('oh', 0.7);
        puff(8);
        break;
      case 'dodgeLeft':
      case 'dodgeRight':
        hero.show('grin', 0.8);
        puff(8);
        break;
      case 'handsUp':
        hero.show('joy', 1.4);
        party(hero.hands.left, 12);
        party(hero.hands.right, 12);
        break;
      case 'push':
        shake = calm ? 0 : 1;
        hero.show('focus', 0.8);
        ring(hero.chest.clone().add(new Vector3(0, 0, 0.5)), '#ffe37a', 0.9);
        particles.burst({ at: hero.chest.clone(), count: 16, sprite: 'spark', colour: ['#ffc928', '#fff0a8'], speed: 1.6, push: new Vector3(0, 0.3, 4), size: 0.2, life: 0.6, drag: 1.5 });
        break;
      case 'swing':
        hero.show('grin', 0.7);
        break;
    }
  });

  let stepSide = 1;
  let stepClock = 0;

  function draw(dt: number): void {
    const { state } = input;
    lift = damp(lift, state.tracked ? state.lift * JUMP_HEIGHT : 0, 30, dt);
    hero.update(dt, state, { run: running ? state.runIntensity : 0, hop: lift, sideStep: 1 });
    world.update(dt, hero.root.position, camera.position, particles);
    particles.update(dt);
    shake = damp(shake, 0, 7, dt);
    // The camera leans along a little, which makes side steps feel bigger without moving the world too much.
    camera.position.set(damp(camera.position.x, hero.chest.x * 0.3, 3, dt), 1.2 + Math.sin(shake * 19) * shake * 0.03, 4.35);
    camera.lookAt(camera.position.x * 0.65, 0.84, 0);
    stage.render();
  }
  stage.onResize = (pixels) => particles.resize(pixels, camera.fov);
  particles.amount = quality.particles * (calm ? 0.6 : 1);
  stage.setQuality(quality);

  return {
    update(dt) {
      active = true;
      const { state } = input;
      if (state.lift > 0.2) airborne = true;
      if (airborne && state.lift < 0.06) {
        airborne = false;
        hero.bounce(0.8);
        puff(14);
        audio.play('step');
      }
      if (!running && state.runIntensity > 0.25) {
        running = true;
        announce('run');
      } else if (running && state.runIntensity < 0.08) {
        running = false;
      }
      runTile.classList.toggle('on', running);
      runBar.style.height = `${state.runIntensity * 100}%`;
      stepClock += dt * state.cadence;
      if (running && stepClock > 1) {
        stepClock = 0;
        stepSide = -stepSide;
        audio.play('step');
        puff(3, stepSide * 0.15);
      }
      for (const side of ['left', 'right'] as const) {
        if (state.hands[side].speed > 3.2) particles.burst({ at: hero.hands[side].clone(), count: 2, sprite: 'spark', colour: ['#ffe37a', '#fff6cf'], speed: 0.3, size: 0.16, life: 0.4, drag: 2 });
      }
      draw(dt);
    },
    idle(dt) {
      active = false;
      draw(dt);
    },
    resize(width, height) {
      camera.aspect = width / Math.max(1, height);
      camera.fov = 36 * Math.min(1.5, Math.max(1, 1.5 / camera.aspect));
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
      assets.dispose();
      stage.dispose();
      call.remove();
      board.remove();
    },
  };
};
