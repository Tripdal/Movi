import type { PlayerInput, Side } from '../tracking/api';
import type { AudioEngine } from './audio';
import { el } from './dom';
import { HoldTimer } from './holdTimer';
import { SmoothPoint } from './smoothPoint';

const HOLD_SECONDS = 1;
/** Size of the ring around the hand, as an SVG circle length. */
const RING = 2 * Math.PI * 42;

/** Where a hand points on the screen, 0 to 1 from the top left. The middle is a relaxed raised hand, not a stretched arm. */
export const handOnScreen = (hand: { x: number; y: number }, side: Side) => ({
  x: 0.5 + (hand.x - (side === 'right' ? 1 : -1) * 0.25) / 1.6,
  y: 0.5 - (hand.y - 0.35) / 1.3,
});

/** Shows where the raised hand is and presses a button when the hand rests on it for a second. */
export class HandCursor {
  readonly element: HTMLElement;
  private readonly ring: SVGCircleElement;
  private readonly timer = new HoldTimer<HTMLElement>(HOLD_SECONDS);
  private side: Side = 'right';
  private wasActive = false;
  private hovered: HTMLElement | null = null;
  private readonly point = new SmoothPoint();

  constructor(
    private readonly input: PlayerInput,
    private readonly audio: AudioEngine,
  ) {
    this.element = el('div', {
      class: 'hand-cursor',
      attrs: { hidden: '' },
      html: `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" class="track"/><circle cx="50" cy="50" r="42" class="fill" stroke-dasharray="${RING}" stroke-dashoffset="${RING}"/><circle cx="50" cy="50" r="17" class="dot"/></svg>`,
    });
    this.ring = this.element.querySelector('.fill')!;
  }

  update(dt: number, active: boolean): void {
    const hand = active && this.input.state.tracked ? this.raisedHand() : null;
    this.element.hidden = hand === null;
    let over: HTMLElement | null = null;
    let at: { x: number; y: number } | null = null;
    if (!hand) this.point.reset();
    if (hand) {
      at = this.point.follow(dt, handOnScreen(hand, this.side));
      const x = Math.min(0.99, Math.max(0.01, at.x)) * window.innerWidth;
      const y = Math.min(0.99, Math.max(0.01, at.y)) * window.innerHeight;
      this.element.style.transform = `translate(${x}px, ${y}px)`;
      over = document.elementFromPoint(x, y)?.closest<HTMLElement>('button:not(:disabled)') ?? null;
    }
    if (active && !this.wasActive && at) this.timer.settle(at);
    this.wasActive = active;
    const { target, progress, pressed } = this.timer.update(over, dt, at);
    if (target !== this.hovered) {
      this.hovered?.classList.remove('held');
      target?.classList.add('held');
      if (target) this.audio.play('hover');
      this.hovered = target;
    }
    this.ring.style.strokeDashoffset = String(RING * (1 - Math.min(1, progress)));
    pressed?.click();
  }

  /** Stays with one hand until the other one is clearly the raised one. */
  private raisedHand() {
    const { hands } = this.input.state;
    const other: Side = this.side === 'right' ? 'left' : 'right';
    const height = (side: Side) => (hands[side].visible ? hands[side].y : -9);
    if (height(other) > height(this.side) + 0.35) this.side = other;
    return height(this.side) > -0.55 ? hands[this.side] : null;
  }
}
