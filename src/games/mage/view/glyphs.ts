import { CanvasTexture, SRGBColorSpace } from 'three';
import { shapeLine } from '../../../tracking/api';
import { SPELLS, type Answer, type Cut, type SpellId, type Style } from '../rules/spells';

/** The shape as an SVG path in a box of 100 by 100. */
export const glyphPath = (shape: string): string =>
  shapeLine(shape).map(({ x, y }, i) => `${i ? 'L' : 'M'}${(50 + x * 32).toFixed(1)} ${(50 - y * 32).toFixed(1)}`).join('');

const svg = (inner: string) => `<svg viewBox="0 0 100 100" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

export const glyph = (shape: string): string => svg(`<path d="${glyphPath(shape)}" stroke="currentColor" stroke-width="9"/>`);

/** A drawing that draws itself, again and again, with a hand that shows the way. */
export const lesson = (shape: string): string =>
  svg(`<path d="${glyphPath(shape)}" stroke="currentColor" stroke-width="7" opacity=".28"/>
    <path class="draw" pathLength="1" d="${glyphPath(shape)}" stroke="currentColor" stroke-width="9"/>
    <g class="hand" style="offset-path:path('${glyphPath(shape)}')"><circle r="11" fill="#fff" opacity=".35"/><circle r="6" fill="#fff"/></g>`);

/** What the spell does, as a small picture. */
export const PICTURES: Record<SpellId, string> = {
  shield: svg('<path d="M50 12c12 9 23 12 34 12 1 32-9 53-34 66C25 77 15 56 16 24c11 0 22-3 34-12z" fill="currentColor"/>'),
  lightning: svg('<path d="M58 8L22 56h24l-8 36 40-52H52z" fill="currentColor"/>'),
  fire: svg('<path d="M53 8c4 19 27 27 25 54-1 18-13 30-29 30S20 81 21 62c1-13 9-17 11-29 6 4 8 8 9 13 8-9 14-20 12-38z" fill="currentColor"/>'),
  meteor: svg('<circle cx="37" cy="64" r="24" fill="currentColor"/><path d="M58 42L88 12M66 58l22-20M42 34l20-20" stroke="currentColor" stroke-width="8"/>'),
  wind: svg('<path d="M10 38h48c18 0 18-24 3-24-8 0-12 5-12 11M10 56h66c20 0 20 27 3 27-9 0-13-6-13-12M10 74h30" stroke="currentColor" stroke-width="9"/>'),
  ice: svg('<path d="M50 8v84M14 29l72 42M86 29L14 71M50 26l-11-10M50 26l11-10M50 74l-11 10M50 74l11 10M28 37l-14 5M28 37l-3-14M72 63l14-5M72 63l3 14" stroke="currentColor" stroke-width="7"/>'),
  vines: svg('<path d="M22 92C20 60 76 66 72 40 69 18 38 22 42 42" stroke="currentColor" stroke-width="9"/><path d="M34 70c-16-2-22-12-20-24 14 2 22 10 20 24zM68 58c4-14 14-18 26-15-2 14-12 20-26 15z" fill="currentColor"/>'),
  slow: svg('<circle cx="50" cy="50" r="38" stroke="currentColor" stroke-width="9"/><path d="M50 28v24l16 10" stroke="currentColor" stroke-width="9"/>'),
  heart: svg('<path d="M50 88C18 66 8 46 14 30c6-15 27-16 36 2 9-18 30-17 36-2 6 16-4 36-36 58z" fill="currentColor"/>'),
  wall: svg('<path d="M12 22h76v58H12zM12 41h76M12 61h76M38 22v19M64 22v19M25 41v20M50 41v20M76 41v20M38 61v19M64 61v19" stroke="currentColor" stroke-width="7"/>'),
};

/** A picture for each way to play. */
export const STYLE_PICTURES: Record<Style, string> = {
  mage: svg('<path d="M20 86L62 40" stroke="currentColor" stroke-width="11"/><path d="M71 8l6 16 16 6-16 6-6 16-6-16-16-6 16-6z" fill="currentColor"/><path d="M30 14l3 8 8 3-8 3-3 8-3-8-8-3 8-3zM86 62l2.500 6 6 2.500-6 2.500-2.500 6-2.500-6-6-2.500 6-2.500z" fill="currentColor"/>'),
  sword: svg('<path d="M84 10c3 18-6 34-34 58l-9-9C62 32 70 15 84 10z" fill="currentColor"/><path d="M28 48c0 14 10 24 24 24M34 66L16 84" stroke="currentColor" stroke-width="9"/>'),
  shadow: svg('<path d="M50 8c22 0 34 18 34 44 0 16 3 26 8 36-12 0-16-6-20-6-5 0-8 8-22 8s-17-8-22-8c-4 0-8 6-20 6 5-10 8-20 8-36C16 26 28 8 50 8z" fill="currentColor"/><path d="M32 42c6-3 11-2 14 3-6 5-12 4-14-3zM68 42c-6-3-11-2-14 3 6 5 12 4 14-3z" fill="#1c1434"/>'),
};

const ARROW: Record<Cut, string> = { across: 'M20 50h60M34 34L18 50l16 16M66 34l16 16-16 16', down: 'M50 16v64M28 58l22 24 22-24', up: 'M50 84V20M28 42l22-24 22 24' };
const signOf = (answer: Answer): { path: string; colour: string } =>
  answer in SPELLS ? { path: glyphPath(SPELLS[answer as SpellId].shape), colour: SPELLS[answer as SpellId].colour }
    : answer === 'dagger' ? { path: 'M50 14L62 54H38zM30 58h40M50 58v26', colour: '#b48cff' }
      : { path: ARROW[answer as Cut], colour: '#ffb347' };

const cache = new Map<string, CanvasTexture>();
/** A round medal with the right answer, for floating above an enemy. */
export function medal(answer: Answer): CanvasTexture {
  let texture = cache.get(answer);
  if (texture) return texture;
  const { path, colour } = signOf(answer);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 192;
  const c = canvas.getContext('2d')!;
  c.scale(1.92, 1.92);
  c.beginPath();
  c.arc(50, 50, 45, 0, 7);
  c.fillStyle = 'rgba(28, 20, 52, .86)';
  c.fill();
  c.lineWidth = 5;
  c.strokeStyle = colour;
  c.stroke();
  c.lineCap = c.lineJoin = 'round';
  c.translate(12, 12);
  c.scale(0.76, 0.76);
  const line = new Path2D(path);
  c.lineWidth = 16;
  c.stroke(line);
  c.strokeStyle = '#fff';
  c.lineWidth = 8;
  c.stroke(line);
  texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  cache.set(answer, texture);
  return texture;
}
