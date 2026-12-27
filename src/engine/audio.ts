import { getLanguage } from './i18n';

export type SoundName =
  | 'jump'
  | 'duck'
  | 'dodge'
  | 'handsUp'
  | 'push'
  | 'swing'
  | 'step'
  | 'hover'
  | 'press'
  | 'count'
  | 'go'
  | 'lost'
  | 'found';

export interface Tone {
  from: number;
  to?: number;
  at?: number;
  length: number;
  volume: number;
  shape?: OscillatorType;
  /** Seconds until it is loud. */
  attack?: number;
}

export interface Noise {
  from: number;
  to?: number;
  at?: number;
  length: number;
  volume: number;
  /** Narrow is a whistle, wide is wind. */
  narrow?: number;
}

/** Every sound is made here from oscillators and noise. Nothing is downloaded and nothing needs a licence. */
export class AudioEngine {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private echo: DelayNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private volume = 0.7;

  /** Browsers only allow sound after a click or key press. Safe to call often. */
  unlock(): void {
    if (!this.context) {
      const context = new AudioContext();
      const limiter = context.createDynamicsCompressor();
      limiter.connect(context.destination);
      this.master = context.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(limiter);
      // A quiet echo gives the short sounds some room.
      this.echo = context.createDelay(0.5);
      this.echo.delayTime.value = 0.11;
      const feedback = context.createGain();
      feedback.gain.value = 0.28;
      const wet = context.createGain();
      wet.gain.value = 0.22;
      this.echo.connect(feedback).connect(this.echo);
      this.echo.connect(wet).connect(this.master);
      this.noiseBuffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const samples = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      this.context = context;
    }
    if (this.context.state === 'suspended') void this.context.resume();
  }

  /** The clock of the sound card, or null while sound is not allowed yet. */
  get now(): number | null {
    return this.context && this.context.state === 'running' && this.volume > 0 ? this.context.currentTime : null;
  }

  setVolume(volume: number): void {
    this.volume = volume;
    if (this.master) this.master.gain.value = volume;
  }

  play(name: SoundName): void {
    if (!this.context || this.volume === 0) return;
    switch (name) {
      case 'jump':
        this.tone({ from: 260, to: 780, length: 0.22, volume: 0.32, shape: 'triangle' });
        this.tone({ from: 520, to: 1560, length: 0.18, volume: 0.1 });
        this.noise({ from: 900, to: 2600, length: 0.08, volume: 0.12 });
        break;
      case 'duck':
        this.tone({ from: 420, to: 130, length: 0.24, volume: 0.34, shape: 'triangle' });
        this.noise({ from: 700, to: 250, length: 0.12, volume: 0.16 });
        break;
      case 'dodge':
        this.noise({ from: 500, to: 2400, length: 0.24, volume: 0.4 });
        this.tone({ from: 330, to: 440, length: 0.12, volume: 0.12 });
        break;
      case 'swing':
        this.noise({ from: 900, to: 4200, length: 0.18, volume: 0.38 });
        break;
      case 'push':
        this.tone({ from: 150, to: 48, length: 0.34, volume: 0.6 });
        this.noise({ from: 1800, to: 200, length: 0.3, volume: 0.4 });
        this.tone({ from: 660, to: 330, length: 0.2, volume: 0.08, shape: 'triangle' });
        break;
      case 'handsUp':
        [523, 659, 784, 1047].forEach((f, i) =>
          this.tone({ from: f, at: i * 0.06, length: 0.26, volume: 0.17, shape: 'triangle' }),
        );
        break;
      case 'step':
        this.noise({ from: 420, to: 160, length: 0.05, volume: 0.16 });
        this.tone({ from: 120, to: 70, length: 0.06, volume: 0.14 });
        break;
      case 'hover':
        this.tone({ from: 700, length: 0.05, volume: 0.07 });
        break;
      case 'press':
        this.tone({ from: 520, to: 880, length: 0.1, volume: 0.24, shape: 'triangle' });
        this.tone({ from: 1320, at: 0.05, length: 0.12, volume: 0.09 });
        break;
      case 'count':
        this.tone({ from: 440, length: 0.14, volume: 0.28, shape: 'triangle' });
        break;
      case 'go':
        [523, 659, 784].forEach((f) => this.tone({ from: f, length: 0.4, volume: 0.17, shape: 'triangle' }));
        break;
      case 'lost':
        this.tone({ from: 440, length: 0.18, volume: 0.2, shape: 'triangle' });
        this.tone({ from: 330, at: 0.18, length: 0.3, volume: 0.2, shape: 'triangle' });
        break;
      case 'found':
        this.tone({ from: 440, length: 0.14, volume: 0.2, shape: 'triangle' });
        this.tone({ from: 660, at: 0.13, length: 0.28, volume: 0.22, shape: 'triangle' });
        break;
    }
  }

  /** Speaks a hint, but only with a voice that is installed on this device. Other voices send the text to a server. */
  speak(text: string): void {
    if (typeof speechSynthesis === 'undefined' || this.volume === 0) return;
    const language = getLanguage();
    const voice = speechSynthesis.getVoices().find((v) => v.localService && v.lang.toLowerCase().startsWith(language));
    if (!voice) return;
    speechSynthesis.cancel();
    const speech = new SpeechSynthesisUtterance(text);
    speech.voice = voice;
    speech.lang = voice.lang;
    speech.volume = this.volume;
    speechSynthesis.speak(speech);
  }

  /** One note, or a slide from one pitch to another. Games build their own sounds from tones and noise. */
  tone({ from, to = from, at = 0, length, volume, shape = 'sine', attack = 0.008 }: Tone): void {
    const { context, master, echo } = this;
    if (!context || !master || !echo) return;
    const start = context.currentTime + at;
    const oscillator = context.createOscillator();
    oscillator.type = shape;
    oscillator.frequency.setValueAtTime(from, start);
    oscillator.frequency.exponentialRampToValueAtTime(to, start + length);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(attack, length * 0.8));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    oscillator.connect(gain);
    gain.connect(master);
    gain.connect(echo);
    oscillator.start(start);
    oscillator.stop(start + length + 0.02);
  }

  /** Filtered noise that sweeps from one pitch to another: whooshes, dust and impacts. */
  noise({ from, to = from, at = 0, length, volume, narrow = 1.1 }: Noise): void {
    const { context, master, echo } = this;
    if (!context || !master || !echo) return;
    const start = context.currentTime + at;
    const source = context.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = narrow;
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(to, start + length);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + length * 0.3);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    source.connect(filter).connect(gain);
    gain.connect(master);
    gain.connect(echo);
    source.start(start, Math.random() * 0.5, length + 0.02);
  }
}
