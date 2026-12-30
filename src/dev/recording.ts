import type { BodyProfile } from '../tracking/calibration';
import { LANDMARK_COUNT, type FrameExtras, type PoseFrame } from '../tracking/types';

/** What the player was asked to do. `t` in ms from the start; `until` for things that last, such as running. */
export interface Label {
  gesture: string;
  t: number;
  until?: number;
}

/** How fast everything was at one moment. Pictures per second, detection in ms. */
export interface Speed {
  t: number;
  /** What the camera really delivered. */
  camera: number;
  tracking: number;
  detection: number;
  /** Pictures on the screen. */
  picture: number;
  /** Step of the graphics, see `STEPS`. */
  step: number;
  everybody: boolean;
}

/** Body landmarks only. There is no picture, no video and no name in here. */
export interface Recording {
  app: 'movi';
  version: 1;
  /** Free text from the tester, for example "age 7, legs hidden". */
  note: string;
  aspect: number;
  profile: BodyProfile;
  frames: PoseFrame[];
  labels: Label[];
  /** About once a second. Empty in older recordings. */
  speed: Speed[];
}

const round = (x: number, digits: number) => Math.round(x * 10 ** digits) / 10 ** digits;

export class Recorder {
  private frames: PoseFrame[] = [];
  private labels: Label[] = [];
  private speed: Speed[] = [];
  private start: number | null = null;

  constructor(
    private readonly profile: BodyProfile,
    private readonly note: string,
  ) {}

  frame(frame: PoseFrame): void {
    this.start ??= frame.t;
    this.frames.push({ ...frame, t: round(frame.t - this.start, 1) });
  }

  /** Times are on the same clock as the frames. A label may come before the first frame, as in the guided test. */
  label(gesture: string, t: number, until?: number): void {
    this.labels.push(until === undefined ? { gesture, t } : { gesture, t, until });
  }

  measure(t: number, speed: Omit<Speed, 't'>): void {
    this.speed.push({ t, ...speed });
  }

  finish(): Recording {
    const start = this.start ?? 0;
    return {
      app: 'movi',
      version: 1,
      note: this.note,
      aspect: this.profile.aspect,
      profile: this.profile,
      frames: this.frames.map((f) => ({
        ...f,
        poses: f.poses.map((pose) =>
          pose.map((p) => ({ x: round(p.x, 4), y: round(p.y, 4), z: round(p.z, 4), visibility: round(p.visibility, 2) })),
        ),
      })),
      labels: this.labels.map(({ gesture, t, until }) => ({
        gesture,
        t: Math.round(t - start),
        ...(until === undefined ? {} : { until: Math.round(until - start) }),
      })),
      speed: this.speed.map((s) => ({
        ...s,
        t: Math.round(s.t - start),
        camera: round(s.camera, 1),
        tracking: round(s.tracking, 1),
        detection: round(s.detection, 1),
        picture: round(s.picture, 1),
      })),
    };
  }
}

/** Landmarks are written as flat number lists, which keeps a minute of recording at around 1 MB. */
export function serialise(recording: Recording): string {
  return JSON.stringify({
    ...recording,
    frames: recording.frames.map((f) => ({
      t: f.t,
      poses: f.poses.map((pose) => pose.flatMap((p) => [p.x, p.y, p.z, p.visibility])),
      ...(f.extras && { extras: f.extras }),
    })),
  });
}

export function parseRecording(text: string): Recording {
  const data = JSON.parse(text) as Omit<Recording, 'frames' | 'speed'> & {
    speed?: Speed[];
    frames: { t: number; poses: number[][]; extras?: FrameExtras }[];
  };
  const valid =
    data?.app === 'movi' &&
    data.version === 1 &&
    typeof data.profile?.torso === 'number' &&
    Array.isArray(data.frames) &&
    Array.isArray(data.labels) &&
    data.frames.every((f) => f.poses.every((p) => p.length === LANDMARK_COUNT * 4));
  if (!valid) throw new Error('This file is not a Movi recording.');
  return {
    ...data,
    speed: data.speed ?? [],
    frames: data.frames.map((f) => ({
      t: f.t,
      aspect: data.aspect,
      ...(f.extras && { extras: f.extras }),
      poses: f.poses.map((flat) =>
        Array.from({ length: LANDMARK_COUNT }, (_, i) => ({
          x: flat[i * 4]!,
          y: flat[i * 4 + 1]!,
          z: flat[i * 4 + 2]!,
          visibility: flat[i * 4 + 3]!,
        })),
      ),
    })),
  };
}
