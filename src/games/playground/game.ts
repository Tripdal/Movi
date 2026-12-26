import './playground.css';
import { Color, DirectionalLight, PerspectiveCamera, Scene, Vector3 } from 'three';
import { el } from '../../engine/dom';
import type { CreateGame } from '../../engine/game';
import { t } from '../../engine/i18n';
import { GESTURE_ICONS, type GestureIcon } from '../../engine/icons';
import type { SoundName } from '../../engine/audio';
import { damp, Stage } from '../../engine/stage';
import type { PlayerEvent } from '../../tracking/api';
import { Character } from './character';
import { Effects } from './effects';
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

/** A meadow with one hero who copies the player and names every movement that was recognised. */
export const createGame: CreateGame = ({ container, input, audio, calm, quality }) => {
  const scene = new Scene();
  scene.background = new Color('#d9ecd2');
  const camera = new PerspectiveCamera(34, 16 / 9, 0.1, 150);
  const sun = new DirectionalLight('#fff0cc', 3.4);
  sun.position.set(-5, 8.5, 6);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 8, bottom: -5, near: 1, far: 34 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);
  const world = new World(scene);
  const hero = new Character();
  scene.add(hero.root);
  const effects = new Effects(calm);
  scene.add(effects.group);
  const stage = new Stage(container, scene, camera, sun, quality);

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
  let active = true;

  const stopListening = input.onEvent((event) => {
    if (!active) return;
    const sound = SOUNDS[event.type];
    if (sound) audio.play(sound);
    if (event.type in GESTURE_ICONS) announce(event.type as BoardGesture);
    switch (event.type) {
      case 'jump':
        airborne = true;
        hero.cheer();
        hero.bounce(-0.8);
        effects.puff(hero.x, 14);
        break;
      case 'duckStart':
        hero.bounce(0.7);
        effects.puff(hero.x, 8);
        break;
      case 'handsUp':
        hero.cheer();
        effects.burst(hero.hands.left, 26);
        effects.burst(hero.hands.right, 26);
        break;
      case 'push':
        shake = calm ? 0 : 1;
        effects.ring(hero.chest, true);
        effects.burst(hero.chest, 20, new Vector3(0, 0.2, 1.3));
        break;
    }
  });

  let stepSide = 1;
  let stepClock = 0;

  function draw(dt: number): void {
    hero.update(dt, input.state);
    world.update(dt);
    effects.update(dt);
    shake = damp(shake, 0, 7, dt);
    // The camera leans along a little, which makes side steps feel bigger without moving the world too much.
    camera.position.set(damp(camera.position.x, hero.x * 0.22, 3, dt), 1.75 + Math.sin(shake * 19) * shake * 0.035, 8.8);
    camera.lookAt(camera.position.x * 0.65, 1.62, 0);
    stage.render();
  }

  return {
    update(dt) {
      active = true;
      const { state } = input;
      if (airborne && state.lift < 0.06) {
        airborne = false;
        hero.bounce(0.9);
        effects.puff(hero.x, 12);
        effects.ring(new Vector3(hero.x, 0.05, 0), false);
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
        effects.puff(hero.x + stepSide * 0.25, 3);
      }
      for (const side of ['left', 'right'] as const) {
        if (state.hands[side].speed > 3.2) effects.trail(hero.hands[side]);
      }
      draw(dt);
    },
    idle(dt) {
      active = false;
      draw(dt);
    },
    resize(width, height) {
      camera.aspect = width / Math.max(1, height);
      camera.updateProjectionMatrix();
      stage.resize(width, height);
    },
    setQuality: (next) => stage.setQuality(next),
    dispose() {
      stopListening();
      stage.dispose();
      call.remove();
      board.remove();
    },
  };
};
