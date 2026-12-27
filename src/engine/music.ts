import type { AudioEngine } from './audio';

export interface Song {
  /** Beats per minute. */
  tempo: number;
  /** Chords as notes counted in half steps from the root. One chord per bar. */
  chords: number[][];
  root: number;
  /** One bar of eight steps, as positions in the chord. -1 is silence. */
  pluck: number[];
  melody: (number | null)[];
}

export const pitch = (root: number, steps: number) => root * 2 ** (steps / 12);

/** Plays a small endless song made from tones. `drive` 0 is a calm walk, 1 adds drums and bass. */
export class Music {
  drive = 0;
  volume = 1;
  private step = 0;
  private next = 0;

  constructor(private readonly audio: AudioEngine, private song: Song) {}

  play(song: Song): void {
    if (song === this.song) return;
    this.song = song;
    this.step = 0;
  }

  /** Call every frame. Notes are planned a little ahead, so a slow frame is never heard. */
  update(): void {
    const { now } = this.audio;
    if (now === null) return;
    if (this.next < now) this.next = now + 0.05;
    while (this.next < now + 0.25) {
      this.note(this.next - now);
      this.next += 30 / this.song.tempo;
      this.step++;
    }
  }

  private note(at: number): void {
    const { audio, song, step, drive } = this;
    const v = this.volume;
    const bar = Math.floor(step / 8);
    const beat = step % 8;
    const chord = song.chords[bar % song.chords.length]!;
    const long = 240 / song.tempo;
    if (beat === 0) {
      for (const [i, n] of chord.entries()) audio.tone({ from: pitch(song.root, n), at, length: long * 1.15, volume: 0.022 * v, attack: long * 0.35, shape: i % 2 ? 'sine' : 'triangle' });
      audio.tone({ from: pitch(song.root / 2, chord[0]!), at, length: long * 0.9, volume: (0.05 + drive * 0.05) * v, attack: 0.03 });
    }
    const k = song.pluck[beat]!;
    if (k >= 0) {
      const n = chord[k % chord.length]! + 12 * Math.floor(k / chord.length);
      audio.tone({ from: pitch(song.root * 2, n), at, length: 0.55, volume: 0.034 * v, shape: 'triangle' });
      audio.tone({ from: pitch(song.root * 4, n), at, length: 0.2, volume: 0.009 * v });
    }
    // The melody rests in every other round, so it does not get on anybody's nerves.
    const tune = Math.floor(step / song.melody.length) % 2 === 0 ? song.melody[step % song.melody.length] : null;
    if (tune != null) {
      audio.tone({ from: pitch(song.root * 2, tune), at, length: 0.7, volume: 0.04 * v, attack: 0.04 });
      audio.tone({ from: pitch(song.root * 2, tune) * 2.01, at, length: 0.35, volume: 0.008 * v, attack: 0.03 });
    }
    if (drive < 0.1) return;
    if (beat === 0 || beat === 4 || (beat === 7 && bar % 2)) audio.tone({ from: 105, to: 42, at, length: 0.16, volume: 0.15 * drive * v });
    if (beat === 2 || beat === 6) audio.noise({ from: 1900, to: 1500, at, length: 0.07, volume: 0.05 * drive * v });
    audio.noise({ from: 7500, at, length: 0.03, volume: (beat % 2 ? 0.012 : 0.022) * drive * v });
    if (beat % 2 === 0) audio.tone({ from: pitch(song.root / 2, chord[beat === 6 ? 1 : 0]!), at, length: 0.2, volume: 0.075 * drive * v, shape: 'triangle' });
  }
}
