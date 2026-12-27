import './hud.css';
import { button, el } from '../../../engine/dom';
import { t } from '../../../engine/i18n';
import { GESTURE_ICONS, type GestureIcon } from '../../../engine/icons';
import { SPELLS, type SpellId } from '../rules/spells';
import { glyph, lesson, PICTURES, STYLE_PICTURES } from './glyphs';

export interface Choice {
  id: string;
  label: string;
  picture: string;
  colour: string;
}

const FIREFLY = '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="34" r="26" fill="#ffe08a" opacity=".28"/><circle cx="32" cy="34" r="15" fill="#ffe08a"/><path d="M20 20C8 10 4 22 16 27M44 20c12-10 16 2 4 7" fill="#fff" opacity=".85"/><circle cx="27" cy="33" r="2.500" fill="#4a2c5a"/><circle cx="37" cy="33" r="2.500" fill="#4a2c5a"/><path d="M28 39c3 3 5 3 8 0" stroke="#4a2c5a" stroke-width="2.200" fill="none" stroke-linecap="round"/></svg>';
export const STAR = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 5l8.200 17.600 19.300 2.400-14.200 13.200 3.700 19L32 47.800 15 57.200l3.700-19L4.500 25l19.300-2.400z" fill="currentColor" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/></svg>';

/** Everything flat on top of the world: spells, hints, warnings and the counter. Pictures first, words second. */
export class Hud {
  readonly element = el('div', { class: 'emberwick' });
  private readonly spells = new Map<SpellId, HTMLElement>();
  private readonly bar = el('ul', { class: 'spells' });
  private readonly power = el('div', { class: 'power', attrs: { hidden: '' } }, el('i'), el('span', { class: 'icon', html: STYLE_PICTURES.sword }));
  private readonly count = el('b', { text: '0' });
  private readonly purse = el('div', { class: 'purse' }, el('span', { class: 'icon', html: FIREFLY }), this.count);
  private readonly route = el('ol', { class: 'route', attrs: { hidden: '' } });
  private readonly hint = el('div', { class: 'hint', attrs: { 'aria-live': 'polite', hidden: '' } });
  private readonly warning = el('div', { class: 'warning', attrs: { hidden: '' } });
  private readonly life = el('div', { class: 'life', attrs: { hidden: '' } }, el('i'));
  private readonly panel = el('div', { class: 'panel', attrs: { hidden: '' } });
  private readonly ink = el('div', { class: 'ink' });
  private readonly curtain = el('div', { class: 'curtain' });
  private hintKey = '';

  constructor(container: HTMLElement) {
    this.element.append(this.ink, this.bar, this.power, this.purse, this.route, this.life, this.hint, this.warning, this.panel, this.curtain);
    container.append(this.element);
  }

  equip(ids: readonly SpellId[]): void {
    this.spells.clear();
    this.bar.replaceChildren(
      ...ids.map((id) => {
        const { shape, colour } = SPELLS[id];
        const item = el('li', { attrs: { style: `--c:${colour}`, 'data-spell': id } }, el('span', { class: 'glyph', html: glyph(shape) }), el('span', { class: 'what', html: PICTURES[id] }), el('i'));
        this.spells.set(id, item);
        return item;
      }),
    );
  }

  showSpells(shown: boolean): void {
    this.bar.classList.toggle('away', !shown);
  }

  /** How full of light the sword is, or null for other ways to play. */
  charge(share: number | null, colour = '#ffb347'): void {
    this.power.hidden = share === null;
    if (share === null) return;
    this.power.style.setProperty('--full', share.toFixed(2));
    this.power.style.setProperty('--c', colour);
    this.power.classList.toggle('ready', share >= 1);
  }

  rest(id: SpellId, share: number): void {
    this.spells.get(id)?.style.setProperty('--rest', share.toFixed(3));
  }

  used(id: SpellId): void {
    this.spells.get(id)?.animate([{ transform: 'translateY(-30%) scale(1.35)' }, { transform: 'none' }], { duration: 500, easing: 'cubic-bezier(.3,1.6,.5,1)' });
  }

  fireflies(value: number): void {
    if (this.count.textContent === String(value)) return;
    this.count.textContent = String(value);
    this.purse.animate([{ transform: 'scale(1.18)' }, { transform: 'none' }], { duration: 350, easing: 'ease-out' });
  }

  /** The stops of a quest as dots. The last one is the big one. */
  progress(done: number, total: number): void {
    this.route.hidden = total === 0;
    this.route.replaceChildren(...Array.from({ length: total }, (_, i) => el('li', { class: `${i < done ? 'done' : i === done ? 'now' : ''}${i === total - 1 ? ' last' : ''}` })));
  }

  bossLife(share: number | null): void {
    this.life.hidden = share === null;
    if (share !== null) this.life.style.setProperty('--life', share.toFixed(3));
  }

  private say(key: string, content: () => (Node | null)[]): void {
    if (this.hintKey === key) return;
    this.hintKey = key;
    this.hint.hidden = false;
    this.hint.replaceChildren(...content().filter((x): x is Node => x !== null));
    this.hint.animate([{ opacity: 0, transform: 'translate(-50%, -14%) scale(.9)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], { duration: 280, easing: 'cubic-bezier(.3,1.4,.5,1)' });
  }

  teach(id: SpellId, text: string): void {
    this.say(`spell ${id} ${text}`, () => {
      this.hint.className = 'hint big';
      this.hint.style.setProperty('--c', SPELLS[id].colour);
      return [el('span', { class: 'lesson', html: lesson(SPELLS[id].shape) }), el('strong', { text })];
    });
  }

  tell(text: string, icon?: GestureIcon): void {
    this.say(text, () => {
      this.hint.className = 'hint';
      return [icon ? el('span', { class: 'icon', html: GESTURE_ICONS[icon] }) : null, el('strong', { text })];
    });
  }

  quiet(): void {
    this.hintKey = '';
    this.hint.hidden = true;
  }

  /** `share` is the part of the time that is left. */
  warn(icon: GestureIcon | null, share = 1): void {
    this.warning.hidden = icon === null;
    if (!icon) {
      this.warning.dataset.icon = '';
      return;
    }
    this.warning.style.setProperty('--left', Math.max(0, share).toFixed(3));
    if (this.warning.dataset.icon === icon) return;
    this.warning.dataset.icon = icon;
    // The sign stands on the side where there is room, so it shows the way as well.
    this.warning.style.left = `${icon === 'dodgeLeft' ? 27 : icon === 'dodgeRight' ? 73 : icon === 'block' ? 66 : 50}%`;
    this.warning.style.top = icon === 'duckStart' ? '24%' : '58%';
    this.warning.replaceChildren(el('span', { class: 'icon', html: GESTURE_ICONS[icon] }));
    this.warning.animate([{ transform: 'translate(-50%, -50%) scale(.4)' }, { transform: 'translate(-50%, -50%)' }], { duration: 300, easing: 'cubic-bezier(.3,1.7,.5,1)' });
  }

  /** Ink on the glass. It runs down and disappears. */
  splat(): void {
    for (let i = 0; i < 5; i++) {
      const left = i % 2 ? 68 + Math.random() * 28 : Math.random() * 28;
      const drop = el('i', { attrs: { style: `left:${left}%;top:${6 + Math.random() * 60}%;--s:${(0.6 + Math.random()).toFixed(2)};--r:${Math.round(Math.random() * 360)}deg` } });
      this.ink.append(drop);
      drop.animate([{ opacity: 0, scale: 0.2 }, { opacity: 0.92, scale: 1, offset: 0.05 }, { opacity: 0.9, translate: '0 8%', offset: 0.55 }, { opacity: 0, translate: '0 60%' }], { duration: 1900 + Math.random() * 700, easing: 'ease-in' }).onfinish = () => drop.remove();
    }
  }

  ask(title: string, choices: Choice[], pick: (id: string) => void): void {
    this.panel.hidden = false;
    this.panel.className = 'panel';
    this.panel.replaceChildren(
      el('h2', { text: title }),
      el('div', { class: 'picks' }, ...choices.map(({ id, label, picture, colour }) => {
        const b = button(label, { icon: picture, onclick: () => pick(id), id });
        b.classList.add('pick');
        b.style.setProperty('--c', colour);
        return b;
      })),
    );
  }

  /** Which five spells come along. The sixth one pushes the oldest out. */
  book(title: string, known: readonly SpellId[], taken: readonly SpellId[], ready: string, done: (ids: SpellId[]) => void): void {
    let mine = [...taken];
    const pages = known.map((id) => {
      const b = button('', { id: `spell-${id}`, icon: glyph(SPELLS[id].shape), onclick: () => {
        mine = mine.includes(id) ? mine.filter((x) => x !== id) : [...mine.slice(-4), id];
        show();
      } });
      b.classList.add('page');
      b.setAttribute('aria-label', id);
      b.style.setProperty('--c', SPELLS[id].colour);
      b.append(el('span', { class: 'what', html: PICTURES[id] }));
      return b;
    });
    const go = button(ready, { id: 'book-ready', onclick: () => done(known.filter((id) => mine.includes(id))) });
    go.classList.add('go');
    const show = () => {
      known.forEach((id, i) => pages[i]!.setAttribute('aria-pressed', String(mine.includes(id))));
      go.disabled = mine.length === 0;
    };
    show();
    this.panel.hidden = false;
    this.panel.className = 'panel';
    this.panel.replaceChildren(el('h2', { text: title }), el('div', { class: 'pages' }, ...pages), go);
  }

  /** The end of a quest: one to three stars and the fireflies. */
  praise(stars: number, fireflies: number, text: string): void {
    this.panel.hidden = false;
    this.panel.className = 'panel praise';
    this.panel.replaceChildren(
      el('div', { class: 'stars' }, ...[0, 1, 2].map((i) => el('span', { class: i < stars ? 'icon on' : 'icon', html: STAR, attrs: { style: `--i:${i}` } }))),
      el('h2', { text }),
      el('div', { class: 'sum' }, el('span', { class: 'icon', html: FIREFLY }), el('b', { text: String(fireflies) })),
    );
  }

  clearPanel(): void {
    this.panel.hidden = true;
    this.panel.replaceChildren();
  }

  curtainDown(down: boolean): void {
    this.curtain.classList.toggle('down', down);
  }

  dispose(): void {
    this.element.remove();
  }

  static text = (key: string, values?: Record<string, string | number>) => t(`mage.${key}`, values);
}
