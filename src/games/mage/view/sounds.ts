import type { AudioEngine } from '../../../engine/audio';
import type { Song } from '../../../engine/music';
import type { EnemyKind, SpellId } from '../rules/spells';

/** An evening in D, slow and warm. */
export const VILLAGE_SONG: Song = {
  tempo: 76, root: 146.83, chords: [[0, 4, 7, 11], [-3, 0, 4, 9], [-7, 0, 5, 9], [-5, -1, 2, 7]], pluck: [0, -1, 2, 1, 3, -1, 2, 1],
  melody: [7, null, null, 9, 11, null, null, null, 12, null, 11, null, 9, null, null, null, 9, null, 7, null, 5, null, 4, null, 2, null, null, 4, 7, null, null, null],
};
/** The same key, but it wants to go somewhere. */
export const QUEST_SONG: Song = {
  tempo: 104, root: 146.83, chords: [[-3, 0, 4], [-7, -3, 0], [0, 4, 7], [-5, -1, 2]], pluck: [0, 1, 2, 1, 3, 1, 2, 1],
  melody: [9, null, 12, null, 11, 9, 7, null, 9, null, 5, null, 4, null, null, null, 7, null, 11, null, 9, 7, 4, null, 2, null, 4, null, 7, null, null, null],
};

/** Every sound has layers: a body, a sparkle and some air. */
export class Sounds {
  constructor(private readonly audio: AudioEngine) {}

  private chime(notes: number[], gap: number, volume = 0.12, length = 0.5): void {
    notes.forEach((from, i) => {
      this.audio.tone({ from, at: i * gap, length, volume, shape: 'triangle' });
      this.audio.tone({ from: from * 2.76, at: i * gap, length: length * 0.4, volume: volume * 0.18 });
    });
  }

  /** While a line is drawn: a soft sparkle that rises with the hand. */
  spark(height: number): void {
    this.audio.tone({ from: 1100 * 2 ** height, length: 0.09, volume: 0.022 });
  }

  cast(id: SpellId): void {
    const a = this.audio;
    if (id === 'shield') {
      this.chime([392, 587, 784], 0.05, 0.13, 0.9);
      a.noise({ from: 700, to: 2400, length: 0.5, volume: 0.1 });
    } else if (id === 'lightning') {
      a.noise({ from: 5200, to: 900, length: 0.28, volume: 0.4, narrow: 0.6 });
      a.tone({ from: 1900, to: 90, length: 0.24, volume: 0.13, shape: 'sawtooth' });
      a.tone({ from: 90, to: 40, at: 0.05, length: 0.5, volume: 0.35 });
    } else if (id === 'fire') {
      a.noise({ from: 380, to: 1300, length: 0.55, volume: 0.42, narrow: 0.7 });
      a.tone({ from: 130, to: 260, length: 0.4, volume: 0.2 });
    } else if (id === 'meteor') {
      a.noise({ from: 3000, to: 260, length: 1.1, volume: 0.35, narrow: 1.4 });
      a.tone({ from: 760, to: 90, length: 1.1, volume: 0.12, attack: 0.3 });
    } else if (id === 'ice') {
      this.chime([2093, 2637, 3136, 2349], 0.045, 0.07, 0.5);
      a.noise({ from: 6500, to: 3200, length: 0.4, volume: 0.18, narrow: 1.5 });
    } else if (id === 'vines') {
      a.tone({ from: 110, to: 220, length: 0.6, volume: 0.22, shape: 'triangle', attack: 0.15 });
      for (let i = 0; i < 5; i++) a.noise({ from: 900 + i * 250, at: i * 0.08, length: 0.07, volume: 0.22, narrow: 3 });
    } else if (id === 'slow') {
      a.tone({ from: 880, to: 220, length: 1.4, volume: 0.14, attack: 0.05 });
      this.chime([587, 494, 392, 294], 0.22, 0.09, 1);
    } else if (id === 'heart') {
      this.chime([523, 659, 784, 1047], 0.1, 0.12, 0.9);
    } else if (id === 'wall') {
      a.noise({ from: 220, to: 90, length: 0.7, volume: 0.6, narrow: 0.7 });
      for (let i = 0; i < 3; i++) a.tone({ from: 120 - i * 14, to: 50, at: i * 0.12, length: 0.2, volume: 0.5 });
    } else {
      a.noise({ from: 500, to: 2600, length: 0.6, volume: 0.45, narrow: 2.2 });
      this.chime([988, 1319], 0.08, 0.04);
    }
  }

  hit(id: SpellId | null, strong: boolean): void {
    const a = this.audio;
    if (!strong) {
      a.tone({ from: 300, to: 210, length: 0.12, volume: 0.16, shape: 'triangle' });
      a.noise({ from: 1200, length: 0.06, volume: 0.1 });
      return;
    }
    a.tone({ from: id === 'meteor' ? 90 : 170, to: 42, length: id === 'meteor' ? 0.7 : 0.28, volume: 0.6 });
    a.noise({ from: 1600, to: 220, length: id === 'meteor' ? 0.8 : 0.3, volume: 0.45, narrow: 0.6 });
  }

  /** A round wet pop and a handful of bells: the ink turns into fireflies. */
  pop(): void {
    this.audio.tone({ from: 240, to: 900, length: 0.09, volume: 0.4 });
    this.audio.noise({ from: 700, to: 2000, length: 0.12, volume: 0.25 });
    this.chime([784, 988, 1175, 1568], 0.055, 0.09);
  }

  /** Small voices made of two sliding tones. Every kind has its own height. */
  voice(kind: EnemyKind, mood: 'hello' | 'laugh' | 'attack' | 'ouch'): void {
    const base = { bucket: 260, straw: 340, umbrella: 430, boss: 105 }[kind];
    const talk = (steps: [number, number][], length: number, gap: number) =>
      steps.forEach(([from, to], i) => {
        this.audio.tone({ from: base * from, to: base * to, at: i * gap, length, volume: 0.15, shape: 'triangle' });
        this.audio.tone({ from: base * from * 2.02, to: base * to * 1.98, at: i * gap, length, volume: 0.045, shape: 'sawtooth' });
      });
    if (mood === 'hello') talk([[1, 1.5], [1.3, 1.1]], 0.13, 0.15);
    else if (mood === 'laugh') talk([[1.5, 1.2], [1.45, 1.1], [1.35, 1], [1.2, 0.9]], 0.09, 0.115);
    else if (mood === 'attack') talk([[0.8, 1.8]], 0.5, 0);
    else talk([[1.9, 0.9]], 0.22, 0);
  }

  /** Two clear notes. Always the same, so children learn what they mean. */
  warn(answer: 'duck' | 'aside' | 'block'): void {
    const [a, b] = { duck: [784, 523], aside: [587, 784], block: [659, 659] }[answer] as [number, number];
    this.chime([a, b], 0.14, 0.15, 0.3);
  }

  splat(): void {
    this.audio.noise({ from: 900, to: 180, length: 0.24, volume: 0.5, narrow: 0.8 });
    this.audio.tone({ from: 320, to: 70, length: 0.25, volume: 0.35, shape: 'triangle' });
    this.audio.tone({ from: 200, to: 420, at: 0.2, length: 0.12, volume: 0.12 });
  }

  blocked(): void {
    this.chime([1175, 1760], 0.04, 0.15, 0.7);
    this.audio.tone({ from: 220, to: 110, length: 0.2, volume: 0.25 });
  }

  /** A warm hum that bends with the speed of the arm, with a flutter like a flame in the wind. */
  swing(speed: number): void {
    const k = Math.min(1, speed / 12);
    this.audio.noise({ from: 380, to: 1500 + 1400 * k, length: 0.24, volume: 0.32 + 0.2 * k, narrow: 1.6 });
    this.audio.tone({ from: 294, to: 440 + 180 * k, length: 0.2, volume: 0.07, shape: 'triangle', attack: 0.03 });
    this.audio.tone({ from: 1760, to: 1175, at: 0.04, length: 0.18, volume: 0.025 });
  }

  /** Metal with a small bell inside. */
  clang(): void {
    for (const [k, v] of [[1, 0.2], [2.41, 0.12], [3.9, 0.08], [5.7, 0.05]] as const) this.audio.tone({ from: 620 * k, length: 0.5 / Math.sqrt(k), volume: v });
    this.audio.noise({ from: 5200, to: 1800, length: 0.07, volume: 0.35 });
  }

  charged(): void {
    this.chime([587, 740, 880, 1175, 1480], 0.06, 0.1, 0.8);
  }

  wave(): void {
    this.audio.noise({ from: 260, to: 3200, length: 0.7, volume: 0.5, narrow: 0.8 });
    this.audio.tone({ from: 110, to: 440, length: 0.6, volume: 0.28 });
    this.chime([880, 1175, 1760], 0.05, 0.12, 0.9);
  }

  dagger(): void {
    this.audio.noise({ from: 2400, to: 5200, length: 0.14, volume: 0.24, narrow: 2.5 });
    this.audio.tone({ from: 440, to: 220, length: 0.2, volume: 0.08, shape: 'triangle' });
  }

  whoosh(): void {
    this.audio.noise({ from: 500, to: 1900, length: 0.28, volume: 0.3 });
  }

  lift(): void {
    this.audio.tone({ from: 196, to: 392, length: 0.5, volume: 0.14, attack: 0.1 });
    this.chime([587, 880], 0.09, 0.07);
  }

  /** Wood on wood, then a bell that climbs with every piece. */
  place(step: number): void {
    this.audio.tone({ from: 150, to: 62, length: 0.16, volume: 0.6 });
    this.audio.noise({ from: 900, to: 300, length: 0.1, volume: 0.4 });
    const note = [587, 659, 740, 880, 988, 1175][step % 6]!;
    this.chime([note, note * 1.5], 0.07, 0.12);
  }

  nothing(): void {
    this.audio.noise({ from: 900, to: 500, length: 0.16, volume: 0.12 });
    this.audio.tone({ from: 330, to: 262, length: 0.16, volume: 0.07, shape: 'triangle' });
  }

  star(): void {
    this.chime([1175 + Math.random() * 400], 0, 0.045, 0.25);
  }

  fanfare(): void {
    this.chime([587, 740, 880, 1175], 0.13, 0.15, 0.7);
    this.chime([440, 587, 740], 0.0, 0.05, 1.4);
    this.audio.tone({ from: 147, length: 1.3, volume: 0.2, attack: 0.05 });
  }

  bell(): void {
    for (const [k, v] of [[1, 0.35], [2.02, 0.16], [2.9, 0.12], [4.1, 0.07], [5.4, 0.04]] as const) this.audio.tone({ from: 196 * k, length: 3 / Math.sqrt(k), volume: v });
  }

  step(): void {
    this.audio.noise({ from: 1500, to: 700, length: 0.05, volume: 0.06 });
    this.audio.tone({ from: 130, to: 80, length: 0.05, volume: 0.07 });
  }
}
