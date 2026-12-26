import { AudioEngine } from '../engine/audio';
import { BreakClock } from '../engine/breakClock';
import type { GameManifest } from '../engine/game';
import { setLanguage, t } from '../engine/i18n';
import type { QualityLevel } from '../engine/quality';
import type { DebugHost } from '../dev/debugOverlay';
import type { Recording } from '../dev/recording';
import { CameraError, CameraPoseSource, type CameraProblem } from '../tracking/cameraSource';
import { TrackingSession } from '../tracking/session';
import { GameRunner } from './gameRunner';
import { homeScreen } from './homeScreen';
import { games } from './registry';
import { creditsScreen, problemScreen, safetyScreen, settingsScreen } from './screens';
import { settings } from './settings';
import { permissionScreen, setupScreen, waitScreen } from './setupScreen';

const BREAK_AFTER_MINUTES = 15;
/** More than one, so the player can be told apart from siblings. */
const MAX_PEOPLE = 3;

/**
 * Decides which screen is shown. Address options for development:
 * `?sim` plays with the keyboard, `?sim&setup` also walks through calibration, `?debug` opens the debug overlay,
 * `?model=lite|full` and `?people=1` change the detector.
 */
export class App {
  private readonly audio = new AudioEngine();
  private readonly breakClock = new BreakClock(BREAK_AFTER_MINUTES);
  private readonly query = new URLSearchParams(location.search);
  private session: TrackingSession | null = null;
  private runner: GameRunner | null = null;
  private safetyShown = false;
  private cameraAllowed = false;
  private level: QualityLevel = 'high';
  private toggleDebug: (() => void) | null = null;
  /** Changes with every navigation, so a slow camera start cannot come back later and replace the current screen. */
  private visit = 0;

  constructor(private readonly root: HTMLElement) {}

  start(): void {
    this.applySettings();
    settings.subscribe(() => this.applySettings());
    const unlock = () => this.audio.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    window.addEventListener('keydown', (event) => {
      if (event.code === 'KeyD' && !(event.target instanceof HTMLInputElement)) void this.debug();
    });
    this.root.addEventListener('click', (event) => {
      if ((event.target as Element).closest('button')) this.audio.play('press');
    });
    // A page kept alive in the background must not keep the camera on.
    window.addEventListener('pagehide', () => this.leave());
    this.home();
    if (this.query.has('debug')) void this.debug();
  }

  private applySettings(): void {
    const { language, volume } = settings.get();
    setLanguage(language);
    this.audio.setVolume(volume);
  }

  private show(screen: HTMLElement): void {
    this.root.replaceChildren(screen);
  }

  private home = (): void => {
    this.leave();
    this.show(
      homeScreen({
        play: (game) => this.open(game),
        settings: () => this.settings(),
        credits: () => this.show(creditsScreen(this.home)),
      }),
    );
  };

  private settings(): void {
    this.show(settingsScreen(this.home, () => this.settings()));
  }

  /** Ends the running game and switches the camera off. */
  private leave(): void {
    this.visit++;
    this.runner?.dispose();
    this.runner = null;
    this.session?.stop();
    this.session = null;
  }

  private open(game: GameManifest): void {
    this.leave();
    if (this.query.has('sim')) {
      void this.openSimulated(game);
    } else if (!this.safetyShown) {
      this.show(
        safetyScreen(() => {
          this.safetyShown = true;
          this.open(game);
        }),
      );
    } else if (!this.cameraAllowed) {
      this.show(permissionScreen(() => void this.openCamera(game), this.home));
    } else {
      void this.openCamera(game);
    }
  }

  private async openSimulated(game: GameManifest): Promise<void> {
    const visit = this.visit;
    const { SimulatedPoseSource } = await import('../dev/sources');
    if (visit !== this.visit) return;
    const source = new SimulatedPoseSource();
    this.session = new TrackingSession(source);
    await this.session.start();
    if (this.query.has('setup')) {
      this.setup(game);
    } else {
      this.session.usePlayer(source.body.profile());
      await this.play(game);
    }
  }

  private async openCamera(game: GameManifest): Promise<void> {
    this.leave();
    const visit = this.visit;
    this.show(waitScreen(t('camera.loading')));
    const asked = this.query.get('model');
    const source = new CameraPoseSource({
      assetBase: new URL('mediapipe/', document.baseURI).href,
      deviceId: settings.get().cameraId,
      model: asked === 'lite' || asked === 'full' ? asked : settings.get().model,
      maxPeople: Number(this.query.get('people')) || MAX_PEOPLE,
      // Graphics quality goes down first. During setup nothing heavy is drawn, so the measurement is fair.
      mayUseLighterModel: () => this.runner === null || this.runner.quality.level === 'low',
    });
    const session = new TrackingSession(source);
    this.session = session;
    source.onProblem = (problem) => this.problem(problem, game);
    try {
      await session.start();
    } catch (error) {
      // The screen explains it to the family, the console tells the developer.
      console.warn('The camera could not be started.', error, error instanceof CameraError ? error.cause : '');
      if (visit === this.visit) this.problem(error instanceof CameraError ? error.problem : 'other', game);
      return;
    }
    if (visit !== this.visit) return;
    this.cameraAllowed = true;
    this.setup(game);
  }

  private problem(problem: CameraProblem, game: GameManifest): void {
    this.leave();
    this.show(problemScreen(problem, () => void this.openCamera(game), this.home));
  }

  private setup(game: GameManifest): void {
    const session = this.session;
    if (!session) return;
    this.runner?.dispose();
    this.runner = null;
    session.tracker.clearProfile();
    this.show(
      setupScreen({
        session,
        audio: this.audio,
        onReady: () => void this.play(game),
        onHome: this.home,
        onCamera: (cameraId) => {
          settings.set({ cameraId });
          void this.openCamera(game);
        },
      }),
    );
  }

  private async play(game: GameManifest): Promise<void> {
    const session = this.session;
    if (!session) return;
    const visit = this.visit;
    this.show(waitScreen(t('game.loading'), game.colour));
    const runner = new GameRunner({
      manifest: game,
      session,
      audio: this.audio,
      breakClock: this.breakClock,
      startLevel: this.level,
      onHome: () => {
        this.level = runner.quality.level;
        this.home();
      },
      onCalibrate: () => this.setup(game),
    });
    this.runner = runner;
    try {
      await runner.load();
    } catch (error) {
      console.error('The game could not be started.', error);
      // The screen explains it to the family, the console tells the developer.
      console.warn('The camera could not be started.', error, error instanceof CameraError ? error.cause : '');
      if (visit === this.visit) this.problem('other', game);
      return;
    }
    if (visit !== this.visit) return;
    this.show(runner.element);
    runner.start();
  }

  private async replay(recording: Recording): Promise<void> {
    const { RecordingPoseSource } = await import('../dev/sources');
    const game = games.find((g) => g.id === this.runner?.element.dataset.game) ?? games.find((g) => g.load)!;
    this.leave();
    this.session = new TrackingSession(new RecordingPoseSource(recording));
    this.session.usePlayer(recording.profile);
    await this.play(game);
    await this.session?.start();
  }

  private async debug(): Promise<void> {
    if (!this.toggleDebug) {
      this.toggleDebug = () => undefined;
      const { createDebugOverlay } = await import('../dev/debugOverlay');
      const host: DebugHost = {
        session: () => this.session,
        runner: () => this.runner && { fps: this.runner.fps, level: this.runner.quality.level },
        replay: (recording) => void this.replay(recording),
        prompt: () => this.audio.play('count'),
      };
      const overlay = createDebugOverlay(host);
      document.body.append(overlay.element);
      this.toggleDebug = overlay.toggle;
    }
    this.toggleDebug();
  }
}
