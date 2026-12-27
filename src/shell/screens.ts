import { button, el } from '../engine/dom';
import type { Difficulty } from '../engine/game';
import { t, type Language } from '../engine/i18n';
import { GESTURE_ICONS, ICONS } from '../engine/icons';
import type { QualityLevel } from '../engine/quality';
import type { CameraProblem } from '../tracking/cameraSource';
import { landscape } from './landscape';
import { settings } from './settings';

const picture = (icon: string, label: string) =>
  el('li', {}, el('span', { class: 'icon', html: icon }), el('span', { text: label }));

export function safetyScreen(onReady: () => void): HTMLElement {
  return el(
    'main',
    { class: 'screen sheet' },
    landscape(),
    el(
      'section',
      { class: 'paper' },
      el('h2', { text: t('safety.title') }),
      el(
        'ul',
        { class: 'pictures' },
        picture(ICONS.sweep, t('safety.space')),
        picture(ICONS.lamp, t('safety.lamp')),
        picture(ICONS.siblings, t('safety.sibling')),
        picture(ICONS.soft, t('safety.soft')),
      ),
      button(t('safety.go'), { icon: ICONS.check, kind: 'main', onclick: onReady, id: 'safety-ok' }),
    ),
  );
}

const PROBLEM_ICONS: Record<CameraProblem, string> = {
  refused: ICONS.cameraOff,
  missing: ICONS.camera,
  busy: ICONS.cameraBusy,
  unsupported: ICONS.browser,
  insecure: ICONS.lock,
  other: ICONS.oops,
};

export function problemScreen(problem: CameraProblem, onRetry: () => void, onHome: () => void): HTMLElement {
  return el(
    'main',
    { class: 'screen sheet', attrs: { 'data-problem': problem } },
    landscape(),
    el(
      'section',
      { class: 'paper narrow' },
      el('span', { class: 'icon huge', html: PROBLEM_ICONS[problem] }),
      el('h2', { text: t(`error.${problem}.title`) }),
      el('p', { text: t(`error.${problem}.next`) }),
      el(
        'div',
        { class: 'actions' },
        button(t('game.home'), { icon: ICONS.home, onclick: onHome, id: 'home' }),
        button(t('error.retry'), { icon: ICONS.again, kind: 'main', onclick: onRetry, id: 'retry' }),
      ),
    ),
  );
}

export function creditsScreen(onDone: () => void): HTMLElement {
  const work: [string, string][] = [
    ['MediaPipe Tasks Vision, Pose and Hand Landmarker', 'Google, Apache License 2.0'],
    ['Three.js', 'three.js authors, MIT License'],
    ['Baloo 2', 'Ek Type, SIL Open Font License 1.1'],
    ['Poly Haven, CC0', 'Charlotte Baglioni, Dario Barresi, Rico Cilliers, eye-candy.xyz, Jarod Guest, Dimitrios Savva, Rob Tuytel, Greg Zaal'],
  ];
  return el(
    'main',
    { class: 'screen sheet' },
    landscape(),
    el(
      'section',
      { class: 'paper narrow' },
      el('h2', { text: t('credits.title') }),
      el('p', { text: t('credits.text') }),
      el('dl', {}, ...work.flatMap(([name, by]) => [el('dt', { text: name }), el('dd', { text: by })])),
      button(t('settings.done'), { icon: ICONS.check, kind: 'main', onclick: onDone, id: 'done' }),
    ),
  );
}

interface Choice<T> {
  value: T;
  label: string;
  icon?: string;
}

/** One row of the settings: a name and a few big buttons. */
function choices<T>(name: string, options: Choice<T>[], current: T, pick: (value: T) => void): HTMLElement {
  const group = el('div', { class: 'choices', attrs: { role: 'radiogroup', 'aria-label': name } });
  for (const { value, label, icon } of options) {
    const option = el(
      'button',
      {
        class: 'choice',
        attrs: { type: 'button', role: 'radio', 'aria-checked': String(value === current) },
        onclick: () => {
          group.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b === option)));
          pick(value);
        },
      },
      icon ? el('span', { class: 'icon', html: icon }) : null,
      el('span', { text: label }),
    );
    group.append(option);
  }
  return el('div', { class: 'row' }, el('h3', { text: name }), group);
}

/** The same figure in three sizes, so children find their own without reading. */
const sized = (scale: number) =>
  GESTURE_ICONS.still.replace('<svg ', `<svg style="transform:scale(${scale});transform-origin:50% 92%" `);

export function settingsScreen(onDone: () => void, onLanguage: () => void): HTMLElement {
  const now = settings.get();
  const onOff: Choice<boolean>[] = [
    { value: true, label: t('settings.on') },
    { value: false, label: t('settings.off') },
  ];
  return el(
    'main',
    { class: 'screen sheet' },
    landscape(),
    el(
      'section',
      { class: 'paper settings' },
      el('h2', { text: t('settings.title') }),
      choices<Difficulty>(
        t('settings.size'),
        [
          { value: 'small', label: t('settings.small'), icon: sized(0.6) },
          { value: 'medium', label: t('settings.medium'), icon: sized(0.8) },
          { value: 'big', label: t('settings.big'), icon: sized(1) },
        ],
        now.difficulty,
        (difficulty) => settings.set({ difficulty }),
      ),
      choices<Language>(
        t('settings.language'),
        [
          { value: 'cs', label: 'Čeština' },
          { value: 'en', label: 'English' },
        ],
        now.language,
        (language) => {
          settings.set({ language });
          onLanguage();
        },
      ),
      choices<number>(
        t('settings.volume'),
        [0, 0.35, 0.7, 1].map((value, i) => ({ value, label: '▮'.repeat(i) || t('settings.off') })),
        now.volume,
        (volume) => settings.set({ volume }),
      ),
      choices<boolean>(t('settings.voice'), onOff, now.voice, (voice) => settings.set({ voice })),
      choices<boolean>(t('settings.calm'), onOff, now.calm, (calm) => settings.set({ calm })),
      choices<QualityLevel | 'auto'>(
        t('settings.quality'),
        [
          { value: 'auto', label: t('settings.auto') },
          { value: 'low', label: t('settings.low') },
          { value: 'medium', label: t('settings.mid') },
          { value: 'high', label: t('settings.high') },
        ],
        now.quality,
        (quality) => settings.set({ quality }),
      ),
      button(t('settings.done'), { icon: ICONS.check, kind: 'main', onclick: onDone, id: 'done' }),
    ),
  );
}
