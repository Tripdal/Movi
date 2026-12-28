import { CanvasTexture, SRGBColorSpace } from 'three';

/** Painted by code when a game starts, so nothing has to be downloaded. 4 by 4 pictures in one texture. */
export const SPRITES = ['glow', 'spark', 'smoke', 'flame', 'leaf', 'ring', 'drop', 'dust', 'star', 'petal', 'streak', 'feather', 'heart'] as const;
export type SpriteName = (typeof SPRITES)[number];

const CELL = 128;
let shared: CanvasTexture | null = null;

export function spriteTexture(): CanvasTexture {
  if (shared) return shared;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = CELL * 4;
  const c = canvas.getContext('2d')!;
  const soft = (x: number, y: number, r: number, stops: [number, number][]) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    for (const [at, alpha] of stops) g.addColorStop(at, `rgba(255,255,255,${alpha})`);
    c.fillStyle = g;
    c.fillRect(-64, -64, CELL, CELL);
  };
  const paint: Record<SpriteName, () => void> = {
    glow: () => soft(0, 0, 62, [[0, 1], [0.18, 0.72], [0.45, 0.22], [1, 0]]),
    spark: () => {
      soft(0, 0, 60, [[0, 1], [0.12, 0.8], [0.3, 0.12], [1, 0]]);
      c.fillStyle = '#fff';
      for (const a of [0, Math.PI / 2]) {
        c.save();
        c.rotate(a);
        c.beginPath();
        c.moveTo(0, -60);
        c.quadraticCurveTo(3, -4, 9, 0);
        c.quadraticCurveTo(3, 4, 0, 60);
        c.quadraticCurveTo(-3, 4, -9, 0);
        c.quadraticCurveTo(-3, -4, 0, -60);
        c.fill();
        c.restore();
      }
    },
    smoke: () => {
      // Overlapping brush dabs with a lit upper side.
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4;
        const r = 6 + i * 3.1;
        c.globalAlpha = 0.5;
        soft(Math.cos(a) * r, Math.sin(a) * r, 34 - i * 1.4, [[0, 0.9], [0.55, 0.7], [0.8, 0.2], [1, 0]]);
      }
    },
    flame: () => {
      const g = c.createLinearGradient(0, 56, 0, -60);
      g.addColorStop(0, 'rgba(255,255,255,0.15)');
      g.addColorStop(0.3, 'rgba(255,255,255,1)');
      g.addColorStop(1, 'rgba(255,255,255,0.5)');
      c.fillStyle = g;
      c.filter = 'blur(2px)';
      c.beginPath();
      c.moveTo(4, -60);
      c.bezierCurveTo(12, -30, 40, -8, 32, 24);
      c.bezierCurveTo(26, 50, -26, 52, -32, 22);
      c.bezierCurveTo(-36, 0, -16, -10, -14, -30);
      c.bezierCurveTo(-6, -22, -2, -38, 4, -60);
      c.fill();
    },
    leaf: () => {
      c.fillStyle = '#fff';
      c.beginPath();
      c.moveTo(0, -54);
      c.bezierCurveTo(40, -24, 34, 24, 0, 50);
      c.bezierCurveTo(-34, 24, -40, -24, 0, -54);
      c.fill();
      c.strokeStyle = 'rgba(0,0,0,0.25)';
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(0, -46);
      c.lineTo(0, 58);
      c.stroke();
    },
    ring: () => {
      c.strokeStyle = '#fff';
      for (const [w, a] of [[16, 0.12], [9, 0.3], [4, 1]] as const) {
        c.globalAlpha = a;
        c.lineWidth = w;
        c.beginPath();
        c.arc(0, 0, 50, 0, 7);
        c.stroke();
      }
    },
    drop: () => {
      c.fillStyle = '#fff';
      c.beginPath();
      c.moveTo(0, -52);
      c.bezierCurveTo(10, -20, 32, 4, 30, 24);
      c.arc(0, 24, 30, 0, Math.PI);
      c.bezierCurveTo(-32, 4, -10, -20, 0, -52);
      c.fill();
    },
    dust: () => soft(0, 0, 60, [[0, 0.5], [0.5, 0.3], [1, 0]]),
    star: () => {
      c.fillStyle = '#fff';
      c.beginPath();
      for (let i = 0; i < 8; i++) {
        const r = i % 2 ? 16 : 56;
        c.lineTo(Math.sin((i * Math.PI) / 4) * r, -Math.cos((i * Math.PI) / 4) * r);
      }
      c.fill();
    },
    heart: () => {
      const g = c.createLinearGradient(0, -44, 0, 52);
      g.addColorStop(0, '#fff');
      g.addColorStop(1, '#d9b8c4');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(0, 52);
      c.bezierCurveTo(-34, 26, -56, 4, -50, -22);
      c.bezierCurveTo(-44, -48, -12, -50, 0, -24);
      c.bezierCurveTo(12, -50, 44, -48, 50, -22);
      c.bezierCurveTo(56, 4, 34, 26, 0, 52);
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.9)';
      c.beginPath();
      c.ellipse(-25, -21, 8, 12, 0.6, 0, 7);
      c.fill();
    },
    petal: () => {
      c.fillStyle = '#fff';
      c.beginPath();
      c.ellipse(0, 0, 26, 46, 0, 0, 7);
      c.fill();
    },
    streak: () => {
      const g = c.createLinearGradient(0, -60, 0, 60);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, 'rgba(255,255,255,1)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.filter = 'blur(2px)';
      c.fillRect(-6, -60, 12, 120);
    },
    feather: () => {
      c.fillStyle = '#fff';
      c.beginPath();
      c.moveTo(6, -56);
      c.bezierCurveTo(36, -20, 20, 30, -8, 56);
      c.bezierCurveTo(-8, 20, -24, -20, 6, -56);
      c.fill();
    },
  };
  SPRITES.forEach((name, i) => {
    c.save();
    c.translate((i % 4) * CELL + 64, Math.floor(i / 4) * CELL + 64);
    c.beginPath();
    c.rect(-63, -63, 126, 126);
    c.clip();
    paint[name]();
    c.restore();
  });
  shared = new CanvasTexture(canvas);
  shared.colorSpace = SRGBColorSpace;
  shared.flipY = false;
  return shared;
}
