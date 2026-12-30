import type { AudioEngine } from '../engine/audio';
import { BreakClock } from '../engine/breakClock';
import { button, el } from '../engine/dom';
import { frameTime } from '../engine/frameTime';
import type { Game, GameManifest } from '../engine/game';
import { HandCursor } from '../engine/handCursor';
import { t } from '../engine/i18n';
import { ICONS } from '../engine/icons';
import { benchmark, QUALITY, QualityController, type QualityLevel } from '../engine/quality';
import type { TrackingSession } from '../tracking/session';
import { settings } from './settings';

type Phase = 'countdown' | 'playing' | 'paused' | 'lost' | 'break';

interface RunnerOptions {
  manifest: GameManifest;
  session: TrackingSession;
  audio: AudioEngine;
  breakClock: BreakClock;
  /** How much graphics the last game had to give up, so the next one does not start too heavy again. */
  givenUp: number;
  onHome: () => void;
  onCalibrate: () => void;
}

const COUNTDOWN_S = 3;

/** Runs one game: loop, pause, lost player, countdown, breaks and quality. The same for every game. */
export class GameRunner {
  readonly element = el('main', { class: 'screen game' });
  readonly quality: QualityController;
  phase: Phase = 'countdown';
  fps = 0;

  private readonly stage = el('div', { class: 'stage' });
  private readonly overlay = el('div', { class: 'overlay', attrs: { hidden: '' } });
  private readonly cursor: HandCursor;
  private readonly stopEvents: () => void;
  private game: Game | null = null;
  private request = 0;
  private last = 0;
  /** Answers of the detector when the last picture was drawn. */
  private answers = 0;
  private countdown = COUNTDOWN_S;
  private disposed = false;

  constructor(private readonly options: RunnerOptions) {
    const { session, audio, manifest } = options;
    const chosen = settings.get().quality;
    this.quality = chosen === 'auto' ? new QualityController('high', true, options.givenUp) : new QualityController(chosen, false);
    this.cursor = new HandCursor(session.tracker, audio);
    this.element.dataset.game = manifest.id;
    const cameraSign =
      session.source.kind === 'camera'
        ? el('div', { class: 'camera-sign' }, el('i'), el('span', { text: t('camera.on') }))
        : null;
    this.element.append(
      this.stage,
      el(
        'div',
        { class: 'corner' },
        button(t('game.pause'), { icon: ICONS.pause, kind: 'round', onclick: () => this.pause(), id: 'pause' }),
      ),
      this.overlay,
      this.cursor.element,
    );
    if (cameraSign) this.element.append(cameraSign);
    this.stopEvents = session.tracker.onEvent((event) => {
      if (event.type === 'playerLost' && (this.phase === 'playing' || this.phase === 'countdown')) this.showLost();
      if (event.type === 'playerFound' && this.phase === 'lost') {
        audio.play('found');
        this.startCountdown();
      }
    });
    window.addEventListener('resize', this.resize);
    window.addEventListener('keydown', this.keyDown);
    document.addEventListener('visibilitychange', this.hidden);
  }

  async load(): Promise<void> {
    const { createGame } = await this.options.manifest.load!();
    const { difficulty, calm, voice } = settings.get();
    const game = await createGame({
      container: this.stage,
      input: this.options.session.tracker,
      audio: this.options.audio,
      difficulty,
      calm,
      voice,
      quality: this.quality.settings,
    });
    if (this.disposed) {
      game.dispose();
      return;
    }
    this.game = game;
    if (settings.get().quality === 'auto' && game.idle) this.chooseLevel(game);
  }

  /** Draws a few real pictures behind the loading screen, so nobody has to watch the first seconds stutter. */
  private chooseLevel(game: Game): void {
    const gl = this.stage.querySelector('canvas')?.getContext('webgl2');
    if (!gl) return;
    game.resize(window.innerWidth, window.innerHeight);
    const before = this.quality.level;
    let now = before;
    const use = (level: QualityLevel) => {
      if (level !== now) game.setQuality(QUALITY[level]);
      now = level;
    };
    const pixel = new Uint8Array(4);
    const best = benchmark(before, (level) => {
      use(level);
      const start = performance.now();
      game.idle!(1 / 60);
      // Reading one pixel back makes the browser wait until the graphics card is really done.
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return performance.now() - start;
    });
    this.quality.startWith(best);
    game.setQuality(this.quality.settings);
  }

  /** Call once the element is on the page. */
  start(): void {
    this.resize();
    this.last = performance.now();
    this.request = requestAnimationFrame(this.frame);
    if (this.options.session.tracker.state.tracked) this.startCountdown();
    else this.showLost();
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.request);
    this.stopEvents();
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('keydown', this.keyDown);
    document.removeEventListener('visibilitychange', this.hidden);
    this.game?.dispose();
    this.element.remove();
  }

  pause(): void {
    if (this.phase === 'paused') return;
    this.enter('paused');
    this.show(
      el('h2', { text: t('game.pause') }),
      el(
        'div',
        { class: 'actions big' },
        button(t('game.home'), { icon: ICONS.home, onclick: this.options.onHome, id: 'home' }),
        button(t('game.again'), { icon: ICONS.person, onclick: this.options.onCalibrate, id: 'calibrate' }),
        button(t('game.resume'), { icon: ICONS.play, kind: 'main', onclick: () => this.resume(), id: 'resume' }),
      ),
    );
  }

  private resume(): void {
    if (this.options.session.tracker.state.tracked) this.startCountdown();
    else this.showLost();
  }

  private showLost(): void {
    this.enter('lost');
    this.options.audio.play('lost');
    if (settings.get().voice) this.options.audio.speak(t('game.comeBack'));
    this.show(el('span', { class: 'icon huge wave', html: ICONS.person }), el('h2', { text: t('game.comeBack') }));
  }

  private showBreak(): void {
    this.enter('break');
    this.options.audio.play('found');
    this.show(
      el('span', { class: 'icon huge', html: ICONS.cup }),
      el('h2', { text: t('break.title') }),
      el('p', { text: t('break.text') }),
      el(
        'div',
        { class: 'actions big' },
        button(t('game.home'), { icon: ICONS.home, onclick: this.options.onHome, id: 'home' }),
        button(t('break.go'), { icon: ICONS.play, kind: 'main', onclick: () => this.resume(), id: 'resume' }),
      ),
    );
  }

  private startCountdown(): void {
    this.enter('countdown');
    this.countdown = COUNTDOWN_S;
    this.showNumber(COUNTDOWN_S);
  }

  private showNumber(value: number): void {
    this.options.audio.play('count');
    this.show(el('div', { class: 'number', text: String(value) }));
  }

  private enter(phase: Phase): void {
    this.phase = phase;
    this.element.dataset.phase = phase;
  }

  private show(...content: HTMLElement[]): void {
    this.overlay.replaceChildren(el('div', { class: 'card' }, ...content));
    this.overlay.hidden = false;
  }

  private frame = (now: number) => {
    this.request = requestAnimationFrame(this.frame);
    const { answers } = this.options.session;
    if (!this.quality.mayDraw(now - this.last, answers !== this.answers)) return;
    this.answers = answers;
    // Motion takes small steps. Waiting for a person follows the real clock, or it would drag on a slow computer.
    const { ms: frameMs, step: dt, real: realDt } = frameTime(now, this.last);
    this.last = now;
    if (frameMs > 0) this.fps += (1000 / frameMs - this.fps) * 0.05;

    if (this.phase === 'countdown') {
      const before = Math.ceil(this.countdown);
      this.countdown -= realDt;
      const after = Math.ceil(this.countdown);
      if (after <= 0) {
        this.enter('playing');
        this.overlay.hidden = true;
        this.options.audio.play('go');
      } else if (after !== before) this.showNumber(after);
    }
    if (this.phase === 'playing') {
      this.options.session.checkAlive();
      this.game?.update(dt);
      if (this.quality.frame(frameMs, this.options.session.load)) this.game?.setQuality(this.quality.settings);
      if (this.options.breakClock.play(dt)) this.showBreak();
    } else {
      this.game?.idle?.(dt);
      this.options.breakClock.rest(dt);
    }
    this.cursor.update(realDt, this.phase === 'paused' || this.phase === 'break');
  };

  private resize = () => this.game?.resize(this.element.clientWidth, this.element.clientHeight);

  private hidden = () => {
    if (document.hidden && this.phase !== 'paused') this.pause();
  };

  private keyDown = (event: KeyboardEvent) => {
    if (event.code !== 'Escape') return;
    if (this.phase === 'paused') this.resume();
    else this.pause();
  };
}
