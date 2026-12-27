import { CanvasTexture, SRGBColorSpace } from 'three';
import { shapeLine } from '../../../tracking/api';
import type { Spell, SpellId } from '../rules/spells';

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
};

const cache = new Map<string, CanvasTexture>();
/** A round medal with the shape, for floating above an enemy. */
export function medal(spell: Spell): CanvasTexture {
  let texture = cache.get(spell.id);
  if (texture) return texture;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 192;
  const c = canvas.getContext('2d')!;
  c.scale(1.92, 1.92);
  c.beginPath();
  c.arc(50, 50, 45, 0, 7);
  c.fillStyle = 'rgba(28, 20, 52, .86)';
  c.fill();
  c.lineWidth = 5;
  c.strokeStyle = spell.colour;
  c.stroke();
  c.lineCap = c.lineJoin = 'round';
  c.translate(12, 12);
  c.scale(0.76, 0.76);
  const line = new Path2D(glyphPath(spell.shape));
  c.lineWidth = 16;
  c.stroke(line);
  c.strokeStyle = '#fff';
  c.lineWidth = 8;
  c.stroke(line);
  texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  cache.set(spell.id, texture);
  return texture;
}
