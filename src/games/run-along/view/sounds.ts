import type { AudioEngine } from '../../../engine/audio';
import type { Song } from '../../../engine/music';
import type { Answer, HurdleKind } from '../rules/course';

/** A Saturday morning in G: skipping, with room for the footsteps. */
export const RUN_SONG: Song = {
  tempo: 138, root: 196, chords: [[0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -1, 2]], pluck: [0, -1, 2, 3, -1, 2, 1, 2],
  melody: [7, null, 9, 12, null, 9, 7, null, 4, null, 7, 9, null, 7, null, null, 5, null, 9, 12, null, 14, 12, null, 11, null, 9, 7, null, null, null, null],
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
    const [a, b] = { jump: [523, 1047], duck: [784, 523], aside: [587, 784] }[answer] as [number, number];
    this.chime([a, b], 0.13, 0.16, 0.3);
  }

  clear(): void {
    this.chime([988, 1319], 0.06, 0.07, 0.3);
  }

  /** The bonk: a hollow knock, a spring that swings out and something small that falls over. */
  bonk(kind: HurdleKind): void {
    const a = this.audio;
    const base = { log: 210, bar: 320, bonker: 170, cart: 140, swing: 120 }[kind];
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
