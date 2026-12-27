import './hud.css';
import { button, el } from '../../../engine/dom';
import { t } from '../../../engine/i18n';
import { GESTURE_ICONS, type GestureIcon } from '../../../engine/icons';

const COIN = '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="34" r="27" fill="#c97a10"/><circle cx="32" cy="31" r="27" fill="#ffc928"/><circle cx="32" cy="31" r="20" fill="#ffe37a"/><path d="M45 34a13 13 0 1 1-9-15M32 38a7 7 0 1 1 7-7" fill="none" stroke="#e8981c" stroke-width="5" stroke-linecap="round"/><path d="M14 20c3-5 7-8 12-9" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none" opacity=".9"/></svg>';
const STAR = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 5l8.200 17.600 19.300 2.400-14.200 13.200 3.700 19L32 47.800 15 57.200l3.700-19L4.500 25l19.300-2.400z" fill="currentColor" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/></svg>';
const FLAG = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M14 6v54" stroke="#16405f" stroke-width="6" stroke-linecap="round"/><path d="M17 8h40v28H17z" fill="#fff" stroke="#16405f" stroke-width="3"/><path d="M17 8h10v9H17zM37 8h10v9H37zM27 17h10v10H27zM47 17h10v10H47zM17 27h10v9H17zM37 27h10v9H37z" fill="#2f9e92"/></svg>';
const FACE = '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="33" r="27" fill="#ffc928"/><circle cx="32" cy="36" r="19" fill="#f8c9a0"/><path d="M12 32C10 12 30 4 40 10c10 0 14 12 12 22-6-8-14-11-21-9-8-1-14 2-19 9z" fill="#c4502a"/><circle cx="25" cy="38" r="3" fill="#1d3b4a"/><circle cx="39" cy="38" r="3" fill="#1d3b4a"/><path d="M25 46c4 5 10 5 14 0" stroke="#8c3a2a" stroke-width="3" fill="none" stroke-linecap="round"/></svg>';

/** Everything flat on top of the world. One sign at a time, large and in the same colours as the hurdles. */
export class Hud {
  readonly element = el('div', { class: 'dash' });
  private readonly count = el('b', { text: '0' });
  private readonly purse = el('div', { class: 'purse' }, el('span', { class: 'icon', html: COIN }), this.count);
  private readonly way = el('div', { class: 'way', attrs: { hidden: '' } }, el('i'), el('span', { class: 'flag', html: FLAG }), el('span', { class: 'me', html: FACE }));
  private readonly hint = el('div', { class: 'hint', attrs: { 'aria-live': 'polite', hidden: '' } });
  private readonly warning = el('div', { class: 'warning', attrs: { hidden: '' } });
  private readonly shout = el('div', { class: 'cheer' });
  private readonly panel = el('div', { class: 'panel', attrs: { hidden: '' } });
  private readonly curtain = el('div', { class: 'curtain' });
  private hintKey = '';

  constructor(container: HTMLElement) {
    this.element.append(this.purse, this.way, this.warning, this.shout, this.hint, this.panel, this.curtain);
    container.append(this.element);
  }

  coins(value: number): void {
    const before = Number(this.count.textContent);
    if (before === value) return;
    this.count.textContent = String(value);
    const down = value < before;
    this.purse.classList.toggle('less', down);
    this.purse.animate(down ? [{ rotate: '-6deg' }, { rotate: '6deg' }, { rotate: '0deg' }] : [{ transform: 'scale(1.16)' }, { transform: 'none' }], { duration: down ? 420 : 240, easing: 'ease-out' });
  }

  /** How much of the way is done, or null before and after a run. */
  progress(share: number | null): void {
    this.way.hidden = share === null;
    if (share !== null) this.way.style.setProperty('--done', Math.min(1, share).toFixed(3));
  }

  tell(text: string, icon?: GestureIcon): void {
    if (this.hintKey === text) return;
    this.hintKey = text;
    this.hint.hidden = false;
    this.hint.replaceChildren(...(icon ? [el('span', { class: 'icon', html: GESTURE_ICONS[icon] })] : []), el('strong', { text }));
    this.hint.animate([{ opacity: 0, transform: 'translate(-50%, 30%) scale(.9)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], { duration: 280, easing: 'cubic-bezier(.3,1.4,.5,1)' });
  }

  quiet(): void {
    this.hintKey = '';
    this.hint.hidden = true;
  }

  /** `share` is the part of the time that is left. `good` = the child already stands or moves right. */
  warn(icon: GestureIcon | null, share = 1, good = false): void {
    this.warning.hidden = icon === null;
    if (!icon) {
      this.warning.dataset.icon = '';
      return;
    }
    this.warning.style.setProperty('--left', Math.max(0, share).toFixed(3));
    this.warning.classList.toggle('good', good);
    if (this.warning.dataset.icon === icon) return;
    this.warning.dataset.icon = icon;
    this.warning.style.left = `${icon === 'dodgeLeft' ? 24 : icon === 'dodgeRight' ? 76 : 50}%`;
    this.warning.replaceChildren(el('span', { class: 'icon', html: GESTURE_ICONS[icon] }));
    this.warning.animate([{ transform: 'translate(-50%, -50%) scale(.4)' }, { transform: 'translate(-50%, -50%)' }], { duration: 300, easing: 'cubic-bezier(.3,1.7,.5,1)' });
  }

  cheer(text: string): void {
    this.shout.textContent = text;
    this.shout.animate([
      { opacity: 0, transform: 'translate(-50%, -50%) scale(.3) rotate(-8deg)' }, { opacity: 1, transform: 'translate(-50%, -50%) scale(1.1) rotate(3deg)', offset: 0.2 },
      { opacity: 1, transform: 'translate(-50%, -50%)', offset: 0.7 }, { opacity: 0, transform: 'translate(-50%, -110%)' },
    ], { duration: 1000, easing: 'ease-out' });
  }

  /** The end of a run: one to three stars and the coins. */
  praise(stars: number, coins: number, text: string): void {
    this.panel.hidden = false;
    this.panel.className = 'panel praise';
    this.panel.replaceChildren(
      el('div', { class: 'stars' }, ...[0, 1, 2].map((i) => el('span', { class: i < stars ? 'icon on' : 'icon', html: STAR, attrs: { style: `--i:${i}` } }))),
      el('h2', { text }),
      el('div', { class: 'sum' }, el('span', { class: 'icon', html: COIN }), el('b', { text: String(coins) })),
    );
  }

  /** Adds the big button for another run. */
  offer(label: string, go: () => void): void {
    const again = button(label, { id: 'again', icon: GESTURE_ICONS.run, onclick: go });
    again.classList.add('go');
    this.panel.append(again);
    again.animate([{ opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1 }], { duration: 300, easing: 'cubic-bezier(.3,1.6,.5,1)' });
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

  static text = (key: string, values?: Record<string, string | number>) => t(`run-along.${key}`, values);
}
