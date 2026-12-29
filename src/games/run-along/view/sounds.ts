import type { AudioEngine } from '../../../engine/audio';
import type { Song } from '../../../engine/music';
import type { Answer, HurdleKind } from '../rules/course';
import type { LevelId } from '../rules/levels';

const tune = (tempo: number, root: number, chords: number[][], pluck: number[], melody: (number | null)[]): Song => ({ tempo, root, chords, pluck, melody });
const _ = null;
/** One small song for every land. */
export const SONGS: Record<LevelId, Song> = {
  /** A Saturday morning in G: skipping, with room for the footsteps. */
  meadow: tune(138, 196, [[0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -1, 2]], [0, -1, 2, 3, -1, 2, 1, 2], [7, _, 9, 12, _, 9, 7, _, 4, _, 7, 9, _, 7, _, _, 5, _, 9, 12, _, 14, 12, _, 11, _, 9, 7, _, _, _, _]),
  /** Lazy and bouncing, like steel drums. */
  beach: tune(126, 220, [[0, 4, 7], [5, 9, 12], [-5, -1, 2], [0, 4, 7]], [0, 2, -1, 3, 2, -1, 4, 2], [12, _, _, 9, _, 7, _, 9, 5, _, _, 9, _, 12, _, _, 11, _, _, 7, _, 2, _, 4, 4, _, 7, _, 4, _, _, _]),
  /** Bells on a sledge. */
  snow: tune(144, 233, [[0, 4, 7], [-5, -1, 2], [-3, 0, 4], [-7, -3, 0]], [3, 4, 5, 4, 3, 4, 5, 4], [_, 7, 7, 9, 7, _, 4, _, _, 2, 2, 4, 7, _, _, _, _, 4, 4, 7, 9, _, 12, _, 9, _, 7, 5, 4, _, _, _]),
  /** A music box that has eaten too much sugar. */
  candy: tune(150, 262, [[0, 4, 7], [2, 5, 9], [-5, -1, 2], [0, 4, 7]], [0, 3, 1, 4, 2, 3, 1, 4], [12, 11, 12, _, 7, _, 4, _, 14, 12, 14, _, 9, _, 5, _, 11, 9, 7, _, 5, _, 2, _, 4, 7, 12, _, _, _, _, _]),
  /** Quiet and curious. */
  night: tune(104, 175, [[0, 3, 7], [-4, 0, 3], [-7, -4, 0], [-2, 2, 5]], [0, -1, 3, -1, 4, -1, 3, 2], [7, _, _, _, 10, _, 8, _, 7, _, _, 3, _, _, _, _, 5, _, _, _, 8, _, 7, _, 5, _, 2, _, _, _, _, _]),
  /** Pickaxes in a row. */
  mine: tune(122, 165, [[0, 3, 7], [0, 3, 7], [-4, 0, 3], [-2, 2, 5]], [0, 0, 2, -1, 0, 0, 3, -1], [_, 0, 3, 7, _, 7, 5, 3, _, 0, 3, 7, _, 10, _, _, _, 8, _, 7, _, 3, _, 0, 2, _, 5, _, 2, _, _, _]),
  /** A gallop. */
  canyon: tune(148, 196, [[0, 3, 7], [-2, 2, 5], [-4, 0, 3], [-5, -1, 2]], [0, -1, 1, 2, -1, 1, 2, 3], [7, _, 7, 10, _, 12, _, _, 10, _, 10, 9, _, 5, _, _, 8, _, 8, 12, _, 15, _, 14, 11, _, 14, _, 7, _, _, _]),
  /** An accordion on the way home. */
  roofs: tune(116, 208, [[0, 3, 7], [-7, -4, 0], [-5, -1, 2], [0, 3, 7]], [0, 2, 3, -1, 1, 2, 3, -1], [12, _, 14, 15, _, 14, 12, _, 8, _, _, 12, _, _, _, _, 11, _, 14, 17, _, 15, 14, _, 12, _, 7, _, _, _, _, _]),
  /** Wide and light. */
  sky: tune(112, 247, [[0, 4, 7], [-3, 0, 4], [5, 9, 12], [-5, -1, 2]], [0, 2, 4, 5, 4, 2, 4, 5], [7, _, _, _, 12, _, 11, _, 9, _, _, _, 4, _, _, _, 9, _, _, _, 14, _, 12, _, 11, _, 7, _, 14, _, _, _]),
  /** Low drums and a grumble. */
  lava: tune(140, 147, [[0, 3, 7], [1, 5, 8], [0, 3, 7], [-2, 1, 5]], [0, 0, -1, 2, 0, -1, 3, 1], [0, _, 0, 3, _, 5, 3, _, 1, _, 1, 5, _, 8, _, _, 7, _, 7, 5, _, 3, 0, _, -2, _, 1, _, 0, _, _, _]),
  /** Slow steps and much space between them. */
  moon: tune(100, 185, [[0, 4, 7], [2, 6, 9], [-3, 0, 4], [-1, 2, 6]], [0, -1, 4, -1, 5, -1, 4, -1], [7, _, _, 11, _, _, 14, _, 13, _, _, 9, _, _, _, _, 12, _, _, 7, _, _, 4, _, 6, _, _, 11, _, _, _, _]),
};

/** Every sound has layers: a body, a sparkle and some air. */
export class Sounds {
  private streak = 0;
  constructor(private readonly audio: AudioEngine) {}

  private chime(notes: number[], gap: number, volume = 0.12, length = 0.5): void {
    notes.forEach((from, i) => {
      this.audio.tone({ from, at: i * gap, length, volume, shape: 'triangle' });
      this.audio.tone({ from: from * 3, at: i * gap, length: length * 0.35, volume: volume * 0.15 });
    });
  }

  step(speed: number): void {
    this.audio.noise({ from: 1300, to: 500, length: 0.05, volume: 0.07 + speed * 0.05 });
    this.audio.tone({ from: 150, to: 85, length: 0.05, volume: 0.09 });
  }

  /** Climbs a scale while the coins come without a break. */
  coin(): void {
    const scale = [0, 2, 4, 7, 9, 12, 14, 16];
    const note = 784 * 2 ** (scale[Math.min(scale.length - 1, this.streak++)]! / 12);
    this.audio.tone({ from: note, length: 0.09, volume: 0.11, shape: 'square' });
    this.audio.tone({ from: note * 1.5, at: 0.06, length: 0.32, volume: 0.13, shape: 'triangle' });
    this.audio.tone({ from: note * 4, at: 0.06, length: 0.16, volume: 0.025 });
  }

  rest(): void {
    this.streak = 0;
  }

  hop(): void {
    this.audio.tone({ from: 260, to: 720, length: 0.22, volume: 0.16, shape: 'triangle' });
    this.audio.noise({ from: 700, to: 2200, length: 0.2, volume: 0.14 });
  }

  land(): void {
    this.audio.tone({ from: 160, to: 60, length: 0.13, volume: 0.35 });
    this.audio.noise({ from: 900, to: 300, length: 0.12, volume: 0.2 });
  }

  duck(): void {
    this.audio.tone({ from: 560, to: 230, length: 0.22, volume: 0.13, shape: 'triangle' });
    this.audio.noise({ from: 1800, to: 500, length: 0.22, volume: 0.13 });
  }

  aside(): void {
    this.audio.noise({ from: 500, to: 1900, length: 0.24, volume: 0.24, narrow: 1.2 });
  }

  /** Two clear notes, the same ones as in Emberwick, so children learn what they mean. */
  warn(answer: Answer): void {
    const [a, b] = { jump: [523, 1047], duck: [784, 523], aside: [587, 784], smash: [659, 988] }[answer] as [number, number];
    this.chime([a, b], 0.13, 0.16, 0.3);
  }

  clear(): void {
    this.chime([988, 1319], 0.06, 0.07, 0.3);
  }

  /** The bonk: a hollow knock, a spring that swings out and something small that falls over. */
  bonk(kind: HurdleKind): void {
    const a = this.audio;
    const base = { log: 210, bar: 320, bonker: 170, cart: 140, swing: 120, wave: 150, jelly: 200, wall: 260, lava: 130 }[kind];
    a.tone({ from: base * 2.2, to: base, length: 0.16, volume: 0.55, shape: 'triangle' });
    a.tone({ from: base * 5.1, to: base * 4.6, length: 0.07, volume: 0.16 });
    a.noise({ from: 1400, to: 300, length: 0.12, volume: 0.4 });
    for (let i = 0; i < 6; i++) a.tone({ from: 190 + (i % 2 ? 150 : 0), to: 190 + (i % 2 ? 0 : 150), at: 0.1 + i * 0.075, length: 0.085, volume: 0.13 * (1 - i / 7), shape: 'triangle' });
    if (kind === 'cart') for (let i = 0; i < 4; i++) a.tone({ from: 240 - i * 25, to: 90, at: 0.18 + i * 0.09, length: 0.1, volume: 0.26 });
    // The toys laugh, but in a friendly way.
    if (kind === 'bonker' || kind === 'swing') for (let i = 0; i < 3; i++) a.tone({ from: 520 - i * 40, to: 400 - i * 40, at: 0.6 + i * 0.12, length: 0.09, volume: 0.1, shape: 'triangle' });
  }

  spill(): void {
    for (let i = 0; i < 4; i++) this.audio.tone({ from: 1760 - i * 190, at: 0.12 + i * 0.07, length: 0.12, volume: 0.05, shape: 'triangle' });
  }

  splash(): void {
    this.audio.noise({ from: 900, to: 2600, length: 0.18, volume: 0.3 });
    this.audio.noise({ from: 2400, to: 500, at: 0.12, length: 0.55, volume: 0.28 });
    for (let i = 0; i < 5; i++) this.audio.tone({ from: 700 + Math.random() * 700, to: 1500, at: 0.15 + i * 0.07, length: 0.06, volume: 0.05 });
  }

  boing(): void {
    this.audio.tone({ from: 130, to: 520, length: 0.34, volume: 0.4, shape: 'triangle' });
    for (let i = 0; i < 5; i++) this.audio.tone({ from: 300 + i * 90, to: 380 + i * 110, at: 0.05 + i * 0.05, length: 0.08, volume: 0.09 });
    this.chime([784, 1175, 1568], 0.07, 0.07, 0.5);
  }

  /** Glass that breaks and rings. */
  crack(): void {
    this.audio.noise({ from: 5200, to: 1400, length: 0.16, volume: 0.45 });
    this.audio.tone({ from: 190, to: 60, length: 0.2, volume: 0.4 });
    for (let i = 0; i < 10; i++) this.audio.tone({ from: 1400 + Math.random() * 2400, at: 0.03 + i * 0.045 + Math.random() * 0.03, length: 0.28, volume: 0.045, shape: 'triangle' });
  }

  /** The boulder. Call again and again while it rolls. */
  rumble(near: number): void {
    this.audio.noise({ from: 130, to: 80, length: 0.3, volume: 0.25 + near * 0.35 });
    this.audio.tone({ from: 62 + Math.random() * 14, to: 44, length: 0.2, volume: 0.2 + near * 0.35 });
  }

  boom(): void {
    this.audio.tone({ from: 120, to: 34, length: 0.6, volume: 0.5 });
    this.audio.noise({ from: 900, to: 120, length: 0.7, volume: 0.45 });
  }

  wind(amount: number): void {
    this.audio.noise({ from: 500, to: 900 + amount * 500, length: 0.7, volume: 0.05 + amount * 0.07, narrow: 0.8 });
  }

  whistle(): void {
    for (const at of [0, 0.16]) {
      this.audio.tone({ from: 2350, to: 2480, at, length: at ? 0.5 : 0.11, volume: 0.09, attack: 0.01 });
      this.audio.tone({ from: 2390, to: 2520, at, length: at ? 0.5 : 0.11, volume: 0.07, attack: 0.01 });
    }
    this.chime([784, 988, 1175], 0.05, 0.1, 0.5);
  }

  sparkle(): void {
    this.chime([1175, 1568, 1976], 0.05, 0.06, 0.35);
  }

  star(i: number): void {
    this.chime([784, 988, 1319].slice(i, i + 1), 0, 0.16, 0.7);
    this.chime([1568 + i * 200], 0.05, 0.05, 0.4);
  }

  fanfare(): void {
    this.chime([392, 523, 659, 784, 659, 784, 1047], 0.115, 0.15, 0.55);
    this.chime([262, 392, 523], 0, 0.06, 1.4);
    this.audio.tone({ from: 131, length: 1.4, volume: 0.22, attack: 0.04 });
    for (let i = 0; i < 9; i++) this.audio.noise({ from: 1500 + Math.random() * 1200, at: 0.2 + i * 0.11 + Math.random() * 0.05, length: 0.07, volume: 0.12 });
  }
}
