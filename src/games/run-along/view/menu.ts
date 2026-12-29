import './menu.css';
import { button, el } from '../../../engine/dom';
import type { Speed } from '../rules/course';
import { LEVEL_IDS, type LevelId } from '../rules/levels';
import type { Save } from '../rules/memory';
import { ICONS } from '../../../engine/icons';
import { STAR } from './hud';

const POSTERS = import.meta.glob<string>('../posters/*.webp', { eager: true, import: 'default', query: '?url' });
export const posterOf = (level: LevelId): string => POSTERS[`../posters/${level}.webp`] ?? '';

/** Three animals that everybody knows: a snail, a rabbit and a cheetah. */
const ANIMALS: Record<Speed, string> = {
  slow: '<svg viewBox="0 0 120 90" aria-hidden="true"><path d="M8 78c10-3 14-8 18-16 6 6 20 6 34 6 24 0 34 4 50 10-2 6-10 6-16 6H20c-6 0-12-1-12-6z" fill="#f4c98a"/><path d="M26 62C20 50 14 40 20 28c3-6 12-5 14 1 3 10 0 22 6 33z" fill="#f4c98a"/><path d="M21 30L14 12M31 28l3-19" stroke="#f4c98a" stroke-width="5" stroke-linecap="round"/><circle cx="14" cy="11" r="6" fill="#fff"/><circle cx="34" cy="8" r="6" fill="#fff"/><circle cx="13" cy="11" r="3" fill="#1d3b4a"/><circle cx="33" cy="8" r="3" fill="#1d3b4a"/><path d="M19 42c3 4 7 4 10 1" stroke="#a5563a" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="68" cy="42" r="31" fill="#e8703a"/><circle cx="68" cy="42" r="31" fill="none" stroke="#b8481e" stroke-width="4"/><path d="M68 42a6 6 0 0 1 8 6c0 8-10 11-17 6-9-7-7-22 5-26 15-5 28 7 27 22" fill="none" stroke="#fff0cf" stroke-width="6" stroke-linecap="round"/></svg>',
  medium: '<svg viewBox="0 0 120 90" aria-hidden="true"><path d="M22 62c-9-3-15-1-15 5 0 7 9 9 17 5z" fill="#fff"/><path d="M20 60c4-22 26-30 46-24 8 2 14 7 18 12l10 6c4 5 0 11-6 11l-10-1c-8 6-18 8-28 8-16 0-30-2-30-12z" fill="#c9b6a4"/><path d="M80 40C70 26 62 10 70 6c8-3 14 14 18 28zM90 36c-3-16-2-32 6-32 8 1 5 20 2 33z" fill="#c9b6a4"/><path d="M80 34C74 24 69 13 73 11c4-1 8 11 11 22zM92 33c-1-12 0-24 3-24s2 13 0 24z" fill="#f3a9b2"/><circle cx="91" cy="46" r="17" fill="#d8c8b8"/><circle cx="96" cy="42" r="3.600" fill="#1d3b4a"/><circle cx="97" cy="41" r="1.200" fill="#fff"/><path d="M106 47l5-1-3 5z" fill="#e8788a"/><path d="M99 53c3 2 6 2 8-1" stroke="#8c5a48" stroke-width="2.500" fill="none" stroke-linecap="round"/><path d="M34 66L14 82h16l16-10zM72 68l24 12 8-6-20-14z" fill="#b8a48f"/></svg>',
  fast: '<svg viewBox="0 0 120 90" aria-hidden="true"><path d="M30 44C18 42 12 30 4 26" stroke="#ffb52e" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M4 26l6 5" stroke="#5a3418" stroke-width="7" stroke-linecap="round"/><path d="M26 48c4-14 26-14 42-14 10 0 16-2 22-6l14 8c4 8-2 14-10 14-8 8-20 12-36 11-18 0-34-1-32-13z" fill="#ffb52e"/><path d="M34 52L8 72l6 6 30-16zM42 58L26 82l9 2 20-24zM78 52l22 20 7-5-16-22zM84 46l30 8 2-8-26-10z" fill="#f09a1c"/><circle cx="95" cy="28" r="15" fill="#ffc452"/><circle cx="84" cy="15" r="6" fill="#ffb52e"/><circle cx="100" cy="12" r="6" fill="#ffb52e"/><circle cx="99" cy="25" r="3.400" fill="#1d3b4a"/><circle cx="100" cy="24" r="1.100" fill="#fff"/><path d="M96 30c-1 4-3 6-3 9M106 29l5 1-4 4z" stroke="#5a3418" stroke-width="2.500" fill="#5a3418" stroke-linecap="round"/><path d="M99 37c3 2 6 1 8-1" stroke="#5a3418" stroke-width="2.500" fill="none" stroke-linecap="round"/><g fill="#5a3418"><circle cx="40" cy="42" r="3.500"/><circle cx="52" cy="46" r="3.500"/><circle cx="54" cy="39" r="3"/><circle cx="66" cy="42" r="3.500"/><circle cx="46" cy="52" r="3"/><circle cx="68" cy="51" r="3"/><circle cx="78" cy="41" r="3"/></g><path d="M20 12h22M10 86h20M2 50h14" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".7"/></svg>',
};
const GIFT = '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="8" y="26" width="48" height="32" rx="4" fill="#ff7a5c"/><rect x="4" y="18" width="56" height="13" rx="4" fill="#ff9478"/><path d="M27 18h10v40H27z" fill="#ffc928"/><path d="M32 18C20 18 14 4 23 4c6 0 8 8 9 14 1-6 3-14 9-14 9 0 3 14-9 14z" fill="none" stroke="#ffc928" stroke-width="5" stroke-linejoin="round"/></svg>';

/** The way into the game: first the place, then the speed. Pictures only have names, so nobody has to read. */
export class Menu {
  readonly element = el('div', { class: 'dash-menu', attrs: { hidden: '' } });

  constructor(container: HTMLElement, private readonly text: (key: string) => string, private readonly click: () => void) {
    container.append(this.element);
  }

  get open(): boolean {
    return !this.element.hidden;
  }

  places(save: Save, choose: (level: LevelId | null) => void): void {
    const card = (level: LevelId | null, i: number) => {
      const name = this.text(level ? `level.${level}` : 'surprise');
      const stars = level ? (save.stars[level] ?? 0) : 0;
      return el(
        'button',
        { class: `place${level === save.level && save.runs + save.at > 0 ? ' last' : ''}${level ? '' : ' gift'}`, onclick: () => (this.click(), choose(level)), attrs: { type: 'button', 'data-id': level ? `level-${level}` : 'level-surprise', style: `--i:${i}` } },
        level ? el('img', { attrs: { src: posterOf(level), alt: '', draggable: 'false' } }) : el('span', { class: 'icon', html: GIFT }),
        level ? el('span', { class: 'stars', attrs: { 'aria-label': `${stars} / 3` } }, ...[0, 1, 2].map((k) => el('span', { class: k < stars ? 'icon on' : 'icon', html: STAR }))) : null,
        el('b', { text: name }),
      );
    };
    this.show('places', el('h2', { text: this.text('choose') }), el('div', { class: 'grid' }, ...[...LEVEL_IDS, null].map(card)));
  }

  speeds(level: LevelId, last: Speed, choose: (speed: Speed) => void, back: () => void): void {
    const speeds: Speed[] = ['slow', 'medium', 'fast'];
    const picture = el('img', { class: 'behind', attrs: { src: posterOf(level), alt: '' } });
    const home = button(this.text('back'), { icon: ICONS.left, kind: 'round', id: 'speed-back', onclick: () => (this.click(), back()) });
    this.show(
      'speeds', picture, home, el('h2', { text: this.text('speed') }),
      el('div', { class: 'row' }, ...speeds.map((speed, i) => el(
        'button',
        { class: `speed ${speed}${speed === last ? ' last' : ''}`, onclick: () => (this.click(), choose(speed)), attrs: { type: 'button', 'data-id': `speed-${speed}`, style: `--i:${i}` } },
        el('span', { class: 'animal', html: ANIMALS[speed] }), el('b', { text: this.text(speed) }),
      ))),
    );
  }

  /** The picture of the place, while it is being built. */
  loading(level: LevelId): void {
    this.show('loading', el('img', { class: 'behind', attrs: { src: posterOf(level), alt: '' } }), el('h2', { text: this.text(`level.${level}`) }), el('i', { class: 'dots', html: '<i></i><i></i><i></i>' }));
  }

  close(): void {
    this.element.hidden = true;
    this.element.replaceChildren();
  }

  private show(kind: string, ...content: HTMLElement[]): void {
    this.element.hidden = false;
    this.element.dataset.kind = kind;
    this.element.replaceChildren(...content);
  }
}
