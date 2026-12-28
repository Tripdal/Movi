import type { AudioEngine } from '../../../engine/audio';
import type { Song } from '../../../engine/music';
import type { PetKind } from '../rules/pets';

/** An afternoon in the garden in F: slow, warm, with a melody that has time. */
export const GARDEN_SONG: Song = {
  tempo: 92, root: 174.6, chords: [[0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -1, 2]], pluck: [0, 2, 1, 2, 3, 2, 1, 2],
  melody: [12, null, null, 9, 7, null, 9, null, 4, null, null, 7, 9, null, null, null, 5, null, 9, null, 12, null, 14, null, 11, null, 7, null, null, null, null, null],
};

/** Every sound has layers. The voices of the pets are made of the same few tones, only each one in its own way. */
export class Sounds {
  private purring = 0;
  private scrubbing = 0;
  private pops = 0;
  constructor(private readonly audio: AudioEngine) {}

  private chime(notes: number[], gap: number, volume = 0.12, length = 0.5): void {
    notes.forEach((from, i) => {
      this.audio.tone({ from, at: i * gap, length, volume, shape: 'triangle' });
      this.audio.tone({ from: from * 3, at: i * gap, length: length * 0.35, volume: volume * 0.15 });
    });
  }

  /** Says something in its own language. */
  voice({ id, voice }: PetKind, mood: 'hello' | 'joy' | 'ask' | 'no' = 'hello'): void {
    const a = this.audio;
    const lift = { hello: 1, joy: 1.22, ask: 1.1, no: 0.8 }[mood];
    const f = voice * lift * (0.96 + Math.random() * 0.08);
    const times = mood === 'joy' ? 3 : mood === 'hello' ? 2 : 1;
    for (let i = 0; i < times; i++) {
      const at = i * { puppy: 0.17, kitten: 0.36, bunny: 0.1, hedgehog: 0.12, owl: 0.32, dragon: 0.24 }[id];
      if (id === 'puppy') {
        a.tone({ from: f * 0.8, to: f * 1.5, at, length: 0.05, volume: 0.26, shape: 'triangle' });
        a.tone({ from: f * 1.5, to: f * 0.6, at: at + 0.045, length: 0.11, volume: 0.3, shape: 'sawtooth', attack: 0.004 });
        a.noise({ from: 1500, to: 500, at, length: 0.1, volume: 0.16 });
      } else if (id === 'kitten') {
        a.tone({ from: f * 0.85, to: f * 1.35, at, length: 0.13, volume: 0.15, shape: 'triangle', attack: 0.03 });
        a.tone({ from: f * 1.35, to: mood === 'ask' ? f * 1.6 : f * 0.8, at: at + 0.11, length: 0.22, volume: 0.17, shape: 'triangle', attack: 0.02 });
        a.tone({ from: f * 2.7, to: f * 1.7, at: at + 0.11, length: 0.18, volume: 0.03, shape: 'sawtooth', attack: 0.02 });
      } else if (id === 'bunny') {
        a.tone({ from: f * 1.2, to: f * 1.9, at, length: 0.07, volume: 0.15, shape: 'triangle' });
        a.tone({ from: f * 2.4, to: f * 3.2, at, length: 0.05, volume: 0.03 });
      } else if (id === 'hedgehog') {
        a.noise({ from: 2400, to: 1300, at, length: 0.08, volume: 0.24, narrow: 3 });
        a.tone({ from: f, to: f * 1.4, at: at + 0.02, length: 0.07, volume: 0.11, shape: 'triangle' });
      } else if (id === 'owl') {
        a.tone({ from: f * 0.92, to: f, at, length: i ? 0.4 : 0.2, volume: 0.24, attack: 0.05 });
        a.tone({ from: f * 1.84, to: f * 2, at, length: i ? 0.3 : 0.15, volume: 0.04, attack: 0.05 });
        a.noise({ from: 700, to: 500, at, length: 0.22, volume: 0.06, narrow: 2 });
      } else {
        for (let k = 0; k < 4; k++) a.tone({ from: f * (1.3 - k * 0.08), to: f * (0.9 + k * 0.1), at: at + k * 0.035, length: 0.05, volume: 0.15, shape: 'sawtooth' });
        a.tone({ from: f * 2, to: f * 3, at: at + 0.1, length: 0.12, volume: 0.12, shape: 'triangle' });
      }
    }
  }

  /** A soft purr while a hand strokes. Call on every frame. */
  purr(dt: number, share: number): void {
    this.purring -= dt;
    if (share < 0.05 || this.purring > 0) return;
    this.purring = 0.052;
    this.audio.tone({ from: 62 + share * 16, to: 48, length: 0.045, volume: 0.13 * share, shape: 'triangle', attack: 0.01 });
    if (Math.random() < 0.3) this.audio.noise({ from: 3200, to: 2200, length: 0.06, volume: 0.025 * share });
  }
  scrub(dt: number, share: number): void {
    this.scrubbing -= dt;
    if (share < 0.1 || this.scrubbing > 0) return;
    this.scrubbing = 0.13;
    this.audio.noise({ from: 2600 + Math.random() * 1400, to: 1500, length: 0.1, volume: 0.09 * share });
    if (Math.random() < 0.4) this.audio.tone({ from: 700 + Math.random() * 700, to: 1500, length: 0.05, volume: 0.05 });
  }

  giggle(): void {
    for (let i = 0; i < 5; i++) this.audio.tone({ from: 880 + (i % 2) * 180 - i * 25, to: 700, at: i * 0.075, length: 0.06, volume: 0.1, shape: 'triangle' });
  }
  heart(): void {
    this.chime([1047 * 2 ** (Math.floor(Math.random() * 3) / 6)], 0, 0.045, 0.35);
  }
  take(): void {
    this.audio.tone({ from: 420, to: 840, length: 0.11, volume: 0.2, shape: 'triangle' });
    this.audio.noise({ from: 1500, to: 2500, length: 0.07, volume: 0.1 });
  }
  back(): void {
    this.audio.tone({ from: 520, to: 260, length: 0.16, volume: 0.13, shape: 'triangle' });
  }
  munch(): void {
    this.audio.noise({ from: 1700 + Math.random() * 600, to: 700, length: 0.075, volume: 0.3 });
    this.audio.tone({ from: 190, to: 120, length: 0.05, volume: 0.16 });
  }
  gulp(): void {
    this.audio.tone({ from: 170, to: 420, length: 0.13, volume: 0.24 });
  }
  whoosh(): void {
    this.audio.noise({ from: 600, to: 2600, length: 0.28, volume: 0.3, narrow: 1.2 });
    this.audio.tone({ from: 300, to: 700, length: 0.25, volume: 0.09, shape: 'triangle' });
  }
  bounce(volume = 1): void {
    this.audio.tone({ from: 260, to: 120, length: 0.13, volume: 0.3 * volume });
    this.audio.tone({ from: 520, to: 330, length: 0.06, volume: 0.1 * volume, shape: 'triangle' });
  }
  hop(): void {
    this.audio.tone({ from: 300, to: 760, length: 0.18, volume: 0.13, shape: 'triangle' });
  }
  splat(): void {
    this.audio.noise({ from: 900, to: 220, length: 0.3, volume: 0.5 });
    this.audio.tone({ from: 200, to: 60, length: 0.2, volume: 0.35 });
    for (let i = 0; i < 5; i++) this.audio.tone({ from: 300 + Math.random() * 400, to: 700, at: 0.08 + i * 0.05, length: 0.05, volume: 0.08 });
  }
  shakeDry(): void {
    for (let i = 0; i < 11; i++) this.audio.noise({ from: 1500 + (i % 2) * 900, to: 900, at: i * 0.065, length: 0.06, volume: 0.24 });
  }
  /** Climbs a scale, so popping bubbles plays a tune. */
  pop(): void {
    const scale = [0, 2, 4, 7, 9, 12];
    const f = 523 * 2 ** (scale[this.pops++ % scale.length]! / 12);
    this.audio.noise({ from: 2400, to: 900, length: 0.04, volume: 0.24 });
    this.audio.tone({ from: f, to: f * 1.5, length: 0.09, volume: 0.17, shape: 'triangle' });
    this.audio.tone({ from: f * 3, at: 0.02, length: 0.12, volume: 0.03 });
  }
  rustle(): void {
    for (let i = 0; i < 4; i++) this.audio.noise({ from: 2600 + Math.random() * 1500, to: 1600, at: i * 0.07, length: 0.08, volume: 0.13 });
  }
  wish(): void {
    this.chime([659, 880], 0.12, 0.11, 0.4);
  }
  granted(): void {
    this.chime([523, 659, 784, 1047], 0.08, 0.13, 0.5);
    this.audio.tone({ from: 131, length: 0.7, volume: 0.13, attack: 0.03 });
  }
  sparkle(): void {
    this.chime([1175, 1568, 1976], 0.05, 0.06, 0.35);
  }
  drums(): void {
    for (let i = 0; i < 16; i++) this.audio.noise({ from: 420, to: 260, at: i * 0.055, length: 0.05, volume: 0.09 + i * 0.012 });
  }
  fanfare(): void {
    this.chime([349, 440, 523, 698, 523, 698, 880], 0.115, 0.15, 0.55);
    this.chime([233, 349, 440], 0, 0.06, 1.4);
    this.audio.tone({ from: 116.5, length: 1.4, volume: 0.22, attack: 0.04 });
  }
  /** Three notes of a lullaby. */
  lullaby(): void {
    this.chime([523, 440, 349, 392, 349], 0.42, 0.08, 1.1);
  }
  snore(): void {
    this.audio.noise({ from: 260, to: 420, length: 0.8, volume: 0.09, narrow: 2 });
    this.audio.tone({ from: 900, to: 620, at: 0.95, length: 0.5, volume: 0.02, attack: 0.1 });
  }
}
