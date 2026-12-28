import './hud.css';
import { button, el } from '../../../engine/dom';
import { t } from '../../../engine/i18n';
import { GESTURE_ICONS, ICONS, type GestureIcon } from '../../../engine/icons';
import type { PetKind } from '../rules/pets';

const HEART = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 56S7 41 7 24C7 14 14 8 21 8c5 0 9 3 11 7 2-4 6-7 11-7 7 0 14 6 14 16 0 17-25 32-25 32z" fill="currentColor"/><path d="M16 24c0-5 3-8 6-8" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none" opacity=".75"/></svg>';
/** A hand that strokes. */
const STROKE = '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 56c6-13 16-19 27-19s20 6 25 19"/><path d="M14 27c4-7 10-10 17-9l17 3c4 1 4 6 0 6l-9-1M14 27l-6 4M39 26l12 3c4 1 3 6-1 6l-15-3-9 2-9-2" stroke-width="4.500"/><path d="M20 9c5-4 13-5 19-2l-1-5M39 7l-6 2" stroke-width="3.500" opacity=".6"/></svg>';
export type HintIcon = GestureIcon | 'stroke';
const MOST_HEARTS = 5;

/** Everything flat on top of the garden. What the pet wants is a picture in its thought bubble, taken from the real thing. */
export class Hud {
  readonly element = el('div', { class: 'garden' });
  private readonly hearts = el('ul', { class: 'hearts', attrs: { 'aria-hidden': 'true' } });
  private readonly hint = el('div', { class: 'hint', attrs: { 'aria-live': 'polite', hidden: '' } });
  private readonly picture = el('div', { class: 'picture' });
  private readonly bubble = el('div', { class: 'wish', attrs: { hidden: '' } }, el('i', { class: 'puff' }), el('i', { class: 'puff' }), el('div', { class: 'cloud' }), this.picture);
  private readonly moves = el('div', { class: 'moves', attrs: { hidden: '' } });
  private readonly shout = el('div', { class: 'cheer' });
  private readonly friends = el('div', { class: 'friends', attrs: { hidden: '' } });
  private readonly panel = el('div', { class: 'panel', attrs: { hidden: '' } });
  private readonly curtain = el('div', { class: 'curtain' });
  private hintKey = '';
  private shoutEnds = 0;

  constructor(container: HTMLElement) {
    this.element.append(this.hearts, this.bubble, this.moves, this.shout, this.hint, this.friends, this.panel, this.curtain);
    container.append(this.element);
  }

  /** One heart for each wish of today. */
  progress(done: number, all: number): void {
    this.hearts.replaceChildren(...Array.from({ length: all }, (_, i) => el('li', { class: i < done ? 'done' : i === done ? 'now' : '', html: HEART })));
  }

  wish(picture: HTMLElement | null): void {
    this.bubble.hidden = picture === null;
    if (!picture) return;
    this.picture.replaceChildren(picture);
    this.fill(0);
    this.bubble.animate([{ scale: 0, opacity: 0 }, { scale: 1, opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.3,1.6,.5,1)' });
  }
  /** How much of the wish is granted, 0 to 1. */
  fill(share: number): void {
    this.bubble.style.setProperty('--full', Math.min(1, share).toFixed(3));
  }

  tell(text: string, icon?: HintIcon): void {
    if (this.hintKey === text) return;
    this.hintKey = text;
    this.hint.hidden = false;
    this.hint.replaceChildren(...(icon ? [el('span', { class: 'icon', html: icon === 'stroke' ? STROKE : GESTURE_ICONS[icon] })] : []), el('strong', { text }));
    this.hint.animate([{ opacity: 0, transform: 'translate(-50%, 30%) scale(.9)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], { duration: 280, delay: Math.max(0, this.shoutEnds - performance.now()), fill: 'backwards', easing: 'cubic-bezier(.3,1.4,.5,1)' });
  }
  quiet(): void {
    this.hintKey = '';
    this.hint.hidden = true;
  }

  tricks(all: readonly GestureIcon[] | null, done: ReadonlySet<string> = new Set()): void {
    this.moves.hidden = all === null;
    if (all) this.moves.replaceChildren(...all.map((m) => el('span', { class: done.has(m) ? 'done' : '', html: GESTURE_ICONS[m] })));
  }

  cheer(text: string): void {
    // The next hint waits until the cheer is gone, both use the same place.
    this.shoutEnds = performance.now() + 1000;
    this.shout.textContent = text;
    this.shout.animate([
      { opacity: 0, transform: 'translate(-50%, -50%) scale(.3) rotate(-8deg)' }, { opacity: 1, transform: 'translate(-50%, -50%) scale(1.1) rotate(3deg)', offset: 0.2 },
      { opacity: 1, transform: 'translate(-50%, -50%)', offset: 0.7 }, { opacity: 0, transform: 'translate(-50%, -110%)' },
    ], { duration: 1200, easing: 'ease-out' });
  }

  /** Six friends to choose from. Their name plates stand where the pets sit, see `place`. */
  choose(kinds: readonly PetKind[], visits: (kind: PetKind) => number, pick: (i: number) => void, greet: (i: number) => void): void {
    this.friends.hidden = false;
    this.friends.replaceChildren(el('h2', { text: Hud.text('choose') }), ...kinds.map((kind, i) => {
      const love = el('span', { class: 'love' }, ...Array.from({ length: Math.min(MOST_HEARTS, visits(kind)) }, () => el('span', { html: HEART })));
      const friend = el('button', { class: 'button friend', onclick: () => pick(i), attrs: { type: 'button', 'data-id': kind.id, style: `--c:${kind.colour}` } }, el('span', { class: 'plate' }, el('span', { text: Hud.text(kind.id) }), love));
      friend.addEventListener('pointerenter', () => greet(i));
      new MutationObserver(() => friend.classList.contains('held') && greet(i)).observe(friend, { attributeFilter: ['class'] });
      return friend;
    }));
  }
  place(i: number, box: { x: number; top: number; bottom: number; width: number }): void {
    const friend = this.friends.children[i + 1] as HTMLElement | undefined;
    if (friend) Object.assign(friend.style, { left: `${box.x * 100}%`, top: `${box.top * 100}%`, height: `${(box.bottom - box.top) * 100}%`, width: `${box.width * 100}%` });
  }
  chosen(): void {
    this.friends.hidden = true;
    this.friends.replaceChildren();
  }

  goodbye(present: HTMLCanvasElement | null, more: () => void): void {
    this.panel.hidden = false;
    const next = button(Hud.text('more'), { id: 'more', icon: ICONS.heart, onclick: more });
    next.classList.add('go');
    this.panel.replaceChildren(el('h2', { text: Hud.text('night') }), ...(present ? [el('div', { class: 'present' }, present, el('span', { text: Hud.text('newHat') }))] : []), next);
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

  static readonly text = (key: string) => t(`pets.${key}`);
}
