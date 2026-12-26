import type { PlayerEvent } from '../tracking/playerInput';
import { PlayerTracker } from '../tracking/playerTracker';
import type { Recording } from './recording';

export interface GestureScore {
  gesture: string;
  asked: number;
  found: number;
}

export interface Report {
  note: string;
  seconds: number;
  gestures: GestureScore[];
  /** Events during stretches labelled as standing still or ordinary movement. */
  falseEvents: number;
  falsePerMinute: number;
  /** What those events were. */
  falseTypes: string[];
}

/** People react to a prompt after a moment, so an event may come this much later than its label. */
const EARLY_MS = 400;
const LATE_MS = 2300;
const QUIET = ['still', 'free'];
/** These end or accompany something else, so they are never false on their own. */
const IGNORED = ['duckEnd', 'playerFound'];

/** Runs the current gesture code over a recording and compares it with what the player was asked to do. */
export function evaluate(recording: Recording): Report {
  const tracker = new PlayerTracker();
  tracker.setProfile(recording.profile);
  const events: (PlayerEvent & { used?: boolean })[] = [];
  tracker.onEvent((event) => events.push(event));
  const running: { t: number; value: number }[] = [];
  for (const frame of recording.frames) {
    tracker.process(frame);
    running.push({ t: frame.t, value: tracker.state.runIntensity });
  }

  const scores = new Map<string, GestureScore>();
  let quietMs = 0;
  const falseTypes: string[] = [];
  for (const label of recording.labels) {
    if (QUIET.includes(label.gesture)) {
      const until = label.until ?? label.t;
      quietMs += until - label.t;
      const wrong = events.filter((e) => e.t >= label.t && e.t < until && !IGNORED.includes(e.type));
      falseTypes.push(...wrong.map((e) => e.type));
      continue;
    }
    const score = scores.get(label.gesture) ?? { gesture: label.gesture, asked: 0, found: 0 };
    scores.set(label.gesture, score);
    score.asked++;
    if (label.gesture === 'run') {
      const until = label.until ?? label.t + 5000;
      // The first moments do not count, because the player has to start first.
      const values = running.filter((r) => r.t > label.t + 1500 && r.t < until - 300);
      const good = values.filter((r) => r.value > 0.2).length;
      if (values.length > 0 && good / values.length > 0.7) score.found++;
      continue;
    }
    const match = events.find(
      (e) => !e.used && e.type === label.gesture && e.t >= label.t - EARLY_MS && e.t <= label.t + LATE_MS,
    );
    if (match) {
      match.used = true;
      score.found++;
    }
  }
  return {
    note: recording.note,
    seconds: Math.round((recording.frames.at(-1)?.t ?? 0) / 1000),
    gestures: [...scores.values()],
    falseEvents: falseTypes.length,
    falsePerMinute: quietMs > 0 ? (falseTypes.length * 60_000) / quietMs : 0,
    falseTypes,
  };
}
