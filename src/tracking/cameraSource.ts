import { createBackend, type DetectorBackend } from './detectorBackend';
import { FrameGate, ModelTuner, Pulse, Rolling, Workload } from './timing';
import type { ExtraWishes, ModelName, PoseFrame, PoseSource, Strip } from './types';

export type CameraProblem = 'refused' | 'missing' | 'busy' | 'unsupported' | 'insecure' | 'other';

export class CameraError extends Error {
  constructor(
    readonly problem: CameraProblem,
    cause?: unknown,
  ) {
    super(`Camera problem: ${problem}`, { cause });
  }
}

/** Translates what the browser says into something we can explain with a picture. */
export function cameraProblem(error: unknown): CameraProblem {
  const name = error instanceof Error || error instanceof DOMException ? error.name : '';
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'refused';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'missing';
    case 'NotReadableError':
    case 'AbortError':
      return 'busy';
    default:
      return 'other';
  }
}

export interface CameraOptions {
  assetBase: string;
  deviceId: string;
  model: ModelName | 'auto';
  maxPeople: number;
  /** Asked before judging the speed of the full model, so graphics quality can go down first. */
  mayUseLighterModel?: () => boolean;
}

export interface CameraInfo {
  model: ModelName;
  place: string;
  delegate: string;
  width: number;
  height: number;
  fps: number;
}

type FrameMetadata = { captureTime?: number; presentedFrames?: number };

/** The webcam as a source of poses. Pictures never leave this class except as landmarks and as the local preview. */
export class CameraPoseSource implements PoseSource {
  readonly kind = 'camera';
  readonly video = document.createElement('video');
  readonly detectMs = new Rolling(60);
  readonly gate = new FrameGate();
  /** How much of the time the detector is at work, waiting for the graphics card included. */
  readonly workload = new Workload();
  onFrame: ((frame: PoseFrame) => void) | null = null;
  /** Search the whole picture for everybody, or just follow the person from the last frame. Set by the session. */
  everybody = true;
  wishes: ExtraWishes = {};
  /** Where the player is, or null for the whole picture. Set by the session. */
  focus: Strip | null = null;
  /** Judge the speed of the device only while playing. Calibration always searches for everybody, which is slower. */
  measuring = false;
  /** The camera was unplugged or taken away while running. */
  onProblem: ((problem: CameraProblem) => void) | null = null;

  private stream: MediaStream | null = null;
  private backend: DetectorBackend | null = null;
  private model: ModelName;
  private tuner = new ModelTuner();
  private stopped = false;
  private captureT = 0;
  private readonly pictures = new Pulse();
  private presented = 0;
  private lastPicture = 0;
  private callback = 0;

  constructor(private readonly options: CameraOptions) {
    this.model = options.model === 'auto' ? 'full' : options.model;
    this.video.muted = true;
    this.video.playsInline = true;
    // Browsers pause a video when it leaves the page, which happens when the setup screen closes.
    this.video.addEventListener('pause', () => {
      if (!this.stopped && this.stream) void this.video.play().catch(() => undefined);
    });
  }

  get info(): CameraInfo | null {
    if (!this.backend || !this.stream) return null;
    const settings = this.stream.getVideoTracks()[0]?.getSettings();
    return {
      model: this.model,
      place: this.backend.place,
      delegate: this.backend.delegate,
      width: this.video.videoWidth,
      height: this.video.videoHeight,
      fps: Math.round(settings?.frameRate ?? 0),
    };
  }

  /** Pictures per second that the camera really delivers. Many webcams promise 30 and give 15 when it is dim. */
  get cameraFps(): number {
    return this.pictures.rate(performance.now());
  }

  /** The camera that is really in use. */
  get deviceId(): string {
    return this.stream?.getVideoTracks()[0]?.getSettings().deviceId ?? '';
  }

  static async list(): Promise<{ id: string; label: string }[]> {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'videoinput').map((d) => ({ id: d.deviceId, label: d.label }));
  }

  async start(): Promise<void> {
    if (!window.isSecureContext) throw new CameraError('insecure');
    if (typeof navigator.mediaDevices?.getUserMedia !== 'function' || typeof WebAssembly === 'undefined') {
      throw new CameraError('unsupported');
    }
    await this.openCamera();
    const backend = await createBackend(this.detectorOptions()).catch((error: unknown) => {
      this.stop();
      throw new CameraError('unsupported', error);
    });
    if (this.stopped) {
      backend.close();
      return;
    }
    this.backend = backend;
    this.waitForFrame();
  }

  stop(): void {
    this.stopped = true;
    if ('cancelVideoFrameCallback' in this.video) this.video.cancelVideoFrameCallback(this.callback);
    else cancelAnimationFrame(this.callback);
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.video.srcObject = null;
    this.backend?.close();
    this.backend = null;
  }

  private detectorOptions() {
    return { assetBase: this.options.assetBase, model: this.model, maxPeople: this.options.maxPeople };
  }

  private async openCamera(): Promise<void> {
    const size = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } };
    const open = (video: MediaTrackConstraints) => navigator.mediaDevices.getUserMedia({ video, audio: false });
    let stream: MediaStream;
    try {
      const { deviceId } = this.options;
      // The remembered camera may be unplugged, so it is a wish and not a condition.
      stream = await open(deviceId ? { ...size, deviceId: { ideal: deviceId } } : { ...size, facingMode: 'user' });
    } catch (error) {
      throw new CameraError(cameraProblem(error), error);
    }
    if (this.stopped) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    this.stream = stream;
    stream.getVideoTracks()[0]?.addEventListener('ended', () => {
      if (!this.stopped) this.onProblem?.('missing');
    });
    this.video.srcObject = stream;
    await this.video.play().catch((error: unknown) => {
      if (!this.stopped) throw new CameraError('busy', error);
    });
  }

  private waitForFrame(): void {
    if (this.stopped) return;
    if ('requestVideoFrameCallback' in this.video) {
      this.callback = this.video.requestVideoFrameCallback((now, metadata: FrameMetadata) => {
        // Chrome knows when the camera took the picture. That makes the measured latency honest.
        const capture = metadata.captureTime;
        this.captureT = capture !== undefined && capture <= now && now - capture < 1000 ? capture : now;
        // The page may have been too busy to look at some of them.
        const missed = Math.min(10, (metadata.presentedFrames ?? 0) - this.presented);
        const last = this.lastPicture;
        for (let i = 1; i < missed && this.presented > 0; i++) this.pictures.beat(last + ((now - last) * i) / missed);
        this.presented = metadata.presentedFrames ?? 0;
        this.newFrame();
      });
      return;
    }
    this.callback = requestAnimationFrame((now) => {
      this.captureT = now;
      this.newFrame();
    });
  }

  private newFrame(): void {
    this.lastPicture = performance.now();
    this.pictures.beat(this.lastPicture);
    this.waitForFrame();
    if (this.gate.offer()) void this.detect();
  }

  private async detect(): Promise<void> {
    let backend: DetectorBackend | null = null;
    try {
      do {
        backend = this.backend;
        if (this.stopped || !backend) return;
        this.workload.begin(performance.now());
        const { t, poses, extras, ms } = await backend.detect(this.video, this.captureT, this.everybody, this.wishes, this.focus);
        if (this.stopped) return;
        this.workload.end(performance.now());
        this.detectMs.add(ms);
        // Measured only once it matters: with less graphics the full model may be quick enough after all.
        const tuning = this.measuring && this.options.model === 'auto' && this.model === 'full';
        const slow = tuning && (this.options.mayUseLighterModel?.() ?? true) && this.tuner.add(ms);
        this.onFrame?.({ t, poses, aspect: this.video.videoWidth / this.video.videoHeight, ...(extras && { extras }) });
        if (slow) this.switchToLighterModel();
      } while (this.gate.done());
    } catch (error) {
      this.gate.reset();
      // A detector that was just replaced may fail on its last frame. That is expected and the next frame goes on.
      if (!this.stopped && backend === this.backend) {
        console.error('Pose detection failed.', error);
        this.onProblem?.('other');
      }
    }
  }

  /** Loads the light model next to the running one and swaps when it is ready, so tracking never pauses. */
  private switchToLighterModel(): void {
    const prepare = async () => {
      const lighter = await createBackend({ ...this.detectorOptions(), model: 'lite' });
      // The first frame takes much longer than all others, so it happens before the swap.
      if (!this.stopped) await lighter.detect(this.video, this.captureT, this.everybody, {}, null);
      return lighter;
    };
    prepare().then(
      (lighter) => {
        if (this.stopped) {
          lighter.close();
          return;
        }
        const old = this.backend;
        this.backend = lighter;
        this.model = 'lite';
        this.detectMs.clear();
        // The old one may still be busy with a frame. Give it time to answer.
        setTimeout(() => old?.close(), 1000);
      },
      (error: unknown) => console.warn('The lighter pose model could not be loaded.', error),
    );
  }
}
