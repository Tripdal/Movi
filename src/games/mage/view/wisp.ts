import './wisp.css';
import { el } from '../../../engine/dom';
import type { Spot } from '../../../engine/smoothPoint';
import { damp } from '../../../engine/stage';
import type { LiftStep } from '../rules/lifter';

const RING = 2 * Math.PI * 40;
const STAR = 'M50 22c2.500 17 11 25.500 28 28-17 2.500-25.500 11-28 28-2.500-17-11-25.500-28-28 17-2.500 25.500-11 28-28z';

export interface WispNow {
  step: LiftStep;
  /** Where the hand points, already smoothed, or null when no hand can be seen. */
  hand: Spot | null;
  /** 0 to 1, how much of the catching time has passed. */
  progress: number;
  thing: Spot;
  goal: Spot;
}

const MARGIN = 0.04;
/** The light never leaves the picture, however far somebody reaches. */
export const inPicture = ({ x, y }: Spot): Spot => ({ x: Math.min(1 - MARGIN, Math.max(MARGIN, x)), y: Math.min(1 - MARGIN * 1.5, Math.max(MARGIN * 1.5, y)) });

/** The magic light that follows the hand, a trail of dots to where it should go, and a ring around that place. */
export class Wisp {
  readonly element = el('div', { class: 'wisp', attrs: { hidden: '' } });
  private readonly light = el('div', {
    class: 'light',
    html: `<i class="halo"></i><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="track" cx="50" cy="50" r="40"/><circle class="fill" cx="50" cy="50" r="40" stroke-dasharray="${RING}"/><g class="star"><path class="far" d="${STAR}"/><path d="${STAR}"/></g><circle class="core" cx="50" cy="50" r="11"/></svg>`,
  });
  private readonly aim = el('div', { class: 'aim' });
  private readonly way = el('div', { class: 'way', html: '<i></i>'.repeat(7) });
  private readonly fill = this.light.querySelector<SVGCircleElement>('.fill')!;
  private at: Spot = { x: 0.5, y: 0.5 };
  /** 0: the light is at the hand, 1: it sits on the thing. */
  private onThing = 0;
  private t = 0;

  constructor() {
    this.element.append(this.aim, this.way, this.light);
  }

  update(dt: number, { step, hand, progress, thing, goal }: WispNow): void {
    this.t += dt;
    this.element.hidden = false;
    this.element.dataset['step'] = step;
    if (hand) {
      // While carrying, the light sits on the thing itself, so both move as one.
      this.onThing = damp(this.onThing, step === 'carry' ? 1 : 0, 12, dt);
      this.at = { x: hand.x + (thing.x - hand.x) * this.onThing, y: hand.y + (thing.y - hand.y) * this.onThing };
    }
    this.light.classList.toggle('away', !hand);
    this.place(this.light, this.at);
    this.light.classList.toggle('catching', progress > 0.02);
    this.fill.style.strokeDashoffset = String(RING * (1 - progress));
    const to = step === 'carry' ? goal : thing;
    this.place(this.aim, to);
    this.dots(this.at, to, hand !== null);
  }

  hide(): void {
    this.element.hidden = true;
    this.onThing = 0;
  }

  /** Dots that run along a soft bow. They leave room around the light and around the ring. */
  private dots(from: Spot, to: Spot, shown: boolean): void {
    const wide = this.element.clientWidth / Math.max(1, this.element.clientHeight);
    const far = Math.hypot((to.x - from.x) * wide, to.y - from.y);
    const free = far - 0.13;
    const bow = Math.min(0.12, far * 0.25);
    [...this.way.children].forEach((dot, i, all) => {
      const share = (i / all.length + this.t * 0.35) % 1;
      const k = (0.08 + free * share) / Math.max(far, 0.01);
      const style = (dot as HTMLElement).style;
      style.opacity = String(shown && free > 0.02 ? Math.sin(share * Math.PI) : 0);
      this.place(dot as HTMLElement, { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k - Math.sin(k * Math.PI) * bow });
    });
  }

  private place(element: HTMLElement, { x, y }: Spot): void {
    element.style.transform = `translate(${x * this.element.clientWidth}px, ${y * this.element.clientHeight}px)`;
  }
}
