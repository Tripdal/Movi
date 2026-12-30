import type { AudioEngine } from '../engine/audio';
import { button, el } from '../engine/dom';
import { t } from '../engine/i18n';
import { ICONS } from '../engine/icons';
import { Calibrator, type CalibrationHint } from '../tracking/calibration';
import { CameraPoseSource } from '../tracking/cameraSource';
import { assessLight, slowCamera, type Box, type LightQuality } from '../tracking/light';
import type { TrackingSession } from '../tracking/session';
import { LM, type PoseFrame } from '../tracking/types';
import { settings } from './settings';

const HINT_ICONS: Record<CalibrationHint, string> = {
  noPerson: ICONS.person,
  closer: ICONS.closer,
  back: ICONS.back,
  left: ICONS.left,
  right: ICONS.right,
  holdStill: ICONS.person,
  ready: ICONS.check,
};

/**
 * A child at a good distance: the torso takes about a quarter of the picture height and there is room above the head.
 * The feet run out of the picture, as they do in most living rooms.
 */
const OUTLINE =
  'M200 40c42 0 68 32 68 74 0 30-13 55-32 68v22c50 10 92 24 104 66l34 190c4 24-34 34-42 10l-40-140V860H212V560H188V860H108V330L68 470c-8 24-46 14-42-10l34-190c12-42 54-56 104-66v-22c-19-13-32-38-32-68 0-42 26-74 68-74z';

const LIGHT_SIZE = [32, 18] as const;

interface SetupOptions {
  session: TrackingSession;
  audio: AudioEngine;
  onReady: () => void;
  onCamera: (id: string) => void;
  onHome: () => void;
}

/** Explains the camera in one sentence and asks for it. The browser's own question comes after this. */
export function permissionScreen(onAllow: () => void, onHome: () => void): HTMLElement {
  return el(
    'main',
    { class: 'screen sheet night' },
    el(
      'section',
      { class: 'paper narrow' },
      el('span', { class: 'icon huge', html: ICONS.camera }),
      el('h2', { text: t('camera.title') }),
      el('p', { text: t('camera.privacy') }),
      el(
        'div',
        { class: 'actions' },
        button(t('game.home'), { icon: ICONS.home, onclick: onHome, id: 'home' }),
        button(t('camera.allow'), { icon: ICONS.camera, kind: 'main', onclick: onAllow, id: 'camera-on' }),
      ),
    ),
  );
}

export function waitScreen(text: string, colour = '#16324a'): HTMLElement {
  return el(
    'main',
    { class: 'screen wait', attrs: { style: `background:${colour}`, 'aria-busy': 'true' } },
    el('div', { class: 'bouncer' }, el('i'), el('i'), el('i')),
    el('p', { text }),
  );
}

/** The player steps into an outline and stands still for a moment. */
export function setupScreen({ session, audio, onReady, onCamera, onHome }: SetupOptions): HTMLElement {
  const calibrator = new Calibrator();
  const camera = session.source instanceof CameraPoseSource ? session.source : null;
  const icon = el('span', { class: 'icon' });
  const text = el('span', { class: 'text', attrs: { role: 'status' } });
  const lightHint = el('p', { class: 'light-hint', attrs: { hidden: '' } });
  const outline = el('div', {
    class: 'outline',
    html: `<svg viewBox="0 -203 400 1019" preserveAspectRatio="xMidYMid meet"><defs><clipPath id="fill"><rect x="0" y="830" width="400" height="830"/></clipPath></defs><path class="shape" d="${OUTLINE}"/><path class="full" d="${OUTLINE}" clip-path="url(#fill)"/></svg>`,
  });
  const fill = outline.querySelector('#fill rect')!;
  const cameras = el('div', { class: 'cameras' });
  const screen = el(
    'main',
    { class: 'screen setup' },
    camera?.video,
    outline,
    el('div', { class: 'hint' }, icon, text),
    lightHint,
    cameras,
    button(t('game.home'), { icon: ICONS.home, kind: 'round', onclick: onHome, id: 'home' }),
  );

  let shown: CalibrationHint | null = null;
  let spokenAt = -Infinity;
  const show = (hint: CalibrationHint) => {
    if (hint === shown) return;
    shown = hint;
    screen.dataset.hint = hint;
    icon.innerHTML = HINT_ICONS[hint];
    text.textContent = t(`setup.${hint}`);
    // Speaking every change would be chatter, so spoken hints keep a distance.
    if (settings.get().voice && performance.now() - spokenAt > 2500) {
      spokenAt = performance.now();
      audio.speak(t(`setup.${hint}`));
    }
  };
  show('noPerson');

  const judge = camera ? lightMeter(camera.video) : null;
  let lastLight = 0;
  let done = false;
  const stop = session.onRawFrame((frame) => {
    if (done) return;
    if (!screen.isConnected && frame.t - lastLight > 5000) return;
    const { hint, progress, profile } = calibrator.update(frame);
    show(hint);
    fill.setAttribute('y', String(830 - 800 * progress));
    if (judge && frame.t - lastLight > 700) {
      lastLight = frame.t;
      const light = judge(frame);
      const quality = light === 'ok' && slowCamera(camera!.cameraFps, camera!.info?.fps ?? 0) ? 'slow' : light;
      lightHint.hidden = quality === 'ok';
      if (quality !== 'ok') lightHint.textContent = t(`setup.${quality}`);
    }
    if (!profile) return;
    done = true;
    stop();
    session.usePlayer(profile);
    audio.play('found');
    setTimeout(() => {
      if (screen.isConnected) onReady();
    }, 900);
  });

  if (camera) {
    void CameraPoseSource.list().then((list) => {
      if (list.length < 2) return;
      const select = el('select', { attrs: { 'aria-label': t('camera.choose') } });
      for (const { id, label } of list) select.append(el('option', { text: label, attrs: { value: id } }));
      select.value = camera.deviceId;
      select.addEventListener('change', () => onCamera(select.value));
      cameras.append(el('span', { class: 'icon', html: ICONS.camera }), select);
    });
  }
  return screen;
}

/** Looks at a stamp-sized copy of the picture. The copy is overwritten each time and never kept. */
function lightMeter(video: HTMLVideoElement): (frame: PoseFrame) => LightQuality {
  const [width, height] = LIGHT_SIZE;
  const canvas = el('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  return (frame) => {
    if (!context) return 'ok';
    context.drawImage(video, 0, 0, width, height);
    const pose = frame.poses[0];
    let box: Box | null = null;
    if (pose) {
      const xs = [pose[LM.leftShoulder]!.x, pose[LM.rightShoulder]!.x];
      box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: pose[LM.nose]!.y - 0.08, y1: pose[LM.leftHip]!.y };
    }
    return assessLight(context.getImageData(0, 0, width, height).data, width, height, box);
  };
}
