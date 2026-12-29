import type { PoseFrame, PoseSource } from '../tracking/types';
import type { Recording } from './recording';
import { SimulatedBody } from './simulatedBody';

/** Plays a recording as if it were live. */
export class RecordingPoseSource implements PoseSource {
  readonly kind = 'recording';
  onFrame: ((frame: PoseFrame) => void) | null = null;
  onEnd: (() => void) | null = null;
  private request = 0;
  private next = 0;

  constructor(readonly recording: Recording) {}

  start(): Promise<void> {
    const start = performance.now();
    const { frames } = this.recording;
    const step = () => {
      const t = performance.now() - start;
      while (this.next < frames.length && frames[this.next]!.t <= t) this.onFrame?.(frames[this.next++]!);
      if (this.next < frames.length) this.request = requestAnimationFrame(step);
      else this.onEnd?.();
    };
    this.request = requestAnimationFrame(step);
    return Promise.resolve();
  }

  stop(): void {
    cancelAnimationFrame(this.request);
  }
}

const TICK_MS = 1000 / 30;
const CONTROL_KEYS = /^(Arrow|Space|Key[WQERUFXCVBL]$|Digit|Shift)/;

/** Keyboard and mouse as a source of poses, at 30 frames per second like a typical webcam. */
export class SimulatedPoseSource implements PoseSource {
  readonly kind = 'simulated';
  readonly body = new SimulatedBody();
  onFrame: ((frame: PoseFrame) => void) | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  private pointerTimer: ReturnType<typeof setTimeout> | undefined;
  private nextT = 0;

  start(): Promise<void> {
    window.addEventListener('keydown', this.keyDown);
    window.addEventListener('keyup', this.keyUp);
    window.addEventListener('blur', this.release);
    window.addEventListener('pointermove', this.pointerMove);
    window.addEventListener('pointerdown', this.pointerDown);
    window.addEventListener('pointerup', this.pointerUp);
    this.nextT = performance.now();
    this.timer = setInterval(() => {
      // On a slow computer the timer comes late. Catching up in equal steps keeps the simulated camera at 30 fps.
      const now = performance.now();
      if (now - this.nextT > 500) this.nextT = now;
      for (; this.nextT <= now; this.nextT += TICK_MS) this.onFrame?.(this.body.frame(this.nextT, TICK_MS / 1000));
    }, TICK_MS);
    return Promise.resolve();
  }

  stop(): void {
    clearInterval(this.timer);
    clearTimeout(this.pointerTimer);
    window.removeEventListener('keydown', this.keyDown);
    window.removeEventListener('keyup', this.keyUp);
    window.removeEventListener('blur', this.release);
    window.removeEventListener('pointermove', this.pointerMove);
    window.removeEventListener('pointerdown', this.pointerDown);
    window.removeEventListener('pointerup', this.pointerUp);
  }

  private keyDown = (event: KeyboardEvent) => {
    if (event.target instanceof HTMLInputElement || event.ctrlKey || event.metaKey || event.altKey) return;
    if (!CONTROL_KEYS.test(event.code)) return;
    // A focused button must not be pressed by the key that means "jump".
    event.preventDefault();
    this.body.keyDown(event.code);
  };

  private keyUp = (event: KeyboardEvent) => this.body.keyUp(event.code);
  private release = () => this.body.releaseAll();

  private pointerDown = () => this.body.press(true);
  private pointerUp = () => this.body.press(false);

  private pointerMove = (event: PointerEvent) => {
    this.body.point({
      x: 0.25 + (event.clientX / window.innerWidth - 0.5) * 1.6,
      y: 0.35 - (event.clientY / window.innerHeight - 0.5) * 1.3,
    });
    clearTimeout(this.pointerTimer);
    this.pointerTimer = setTimeout(() => this.body.point(null), 3000);
  };
}
