import './debugOverlay.css';
import { el } from '../engine/dom';
import { t } from '../engine/i18n';
import { GESTURE_ICONS, type GestureIcon } from '../engine/icons';
import { CameraPoseSource } from '../tracking/cameraSource';
import type { PlayerEvent } from '../tracking/playerInput';
import type { TrackingSession } from '../tracking/session';
import { LM, type PoseFrame } from '../tracking/types';
import { describe } from './describe';
import { createDrawingPanel } from './drawingPanel';
import { evaluate } from './evaluate';
import { GUIDED_TEST, guidedLabels } from './guidedTest';
import { parseRecording, Recorder, serialise, type Recording } from './recording';
import { SIMULATED_KEYS } from './simulatedBody';

export interface DebugHost {
  session(): TrackingSession | null;
  runner(): { fps: number; level: string; step: number } | null;
  replay(recording: Recording): void;
  /** A short sound with every prompt of the guided test. */
  prompt(): void;
}

const BONES: [number, number][] = [
  [LM.leftShoulder, LM.rightShoulder],
  [LM.leftHip, LM.rightHip],
  [LM.leftShoulder, LM.leftHip],
  [LM.rightShoulder, LM.rightHip],
  [LM.leftShoulder, LM.leftElbow],
  [LM.leftElbow, LM.leftWrist],
  [LM.rightShoulder, LM.rightElbow],
  [LM.rightElbow, LM.rightWrist],
  [LM.leftHip, LM.leftKnee],
  [LM.leftKnee, LM.leftAnkle],
  [LM.rightHip, LM.rightKnee],
  [LM.rightKnee, LM.rightAnkle],
];

const VALUES = ['laneX', 'leanX', 'crouch', 'lift', 'runIntensity'] as const;
/** While recording, these keys mark what the player is doing right now. */
const LABEL_KEYS: [string, GestureIcon][] = [
  ['1', 'jump'],
  ['2', 'duckStart'],
  ['3', 'dodgeLeft'],
  ['4', 'dodgeRight'],
  ['5', 'handsUp'],
  ['6', 'push'],
  ['7', 'swing'],
];

/** Tool for the tester. English only, because it is not part of the product. The prompts for children are translated. */
export function createDebugOverlay(host: DebugHost): { element: HTMLElement; toggle: () => void } {
  const canvas = el('canvas', { class: 'view' });
  canvas.width = 384;
  canvas.height = 216;
  const context = canvas.getContext('2d')!;
  const numbers = el('pre', { class: 'numbers' });
  const bars = new Map(
    VALUES.map((name) => {
      const fill = el('i');
      return [name, { fill, row: el('div', { class: 'bar' }, el('span', { text: name }), el('b', {}, fill)) }];
    }),
  );
  const log = el('ol', { class: 'log' });
  const status = el('p', { class: 'status' });
  const report = el('pre', { class: 'report', attrs: { hidden: '' } });
  const note = el('input', { attrs: { type: 'text', placeholder: 'Who? For example: age 7, legs hidden' } });
  const file = el('input', { attrs: { type: 'file', accept: '.json,application/json', hidden: '' } });
  const prompt = el('div', { class: 'guided-prompt', attrs: { hidden: '' } });
  const guided = el('button', { text: 'Guided test (75 s)', onclick: () => startGuided() });
  const free = el('button', { text: 'Record freely', onclick: () => (recorder ? finish() : startFree()) });
  const load = el('button', { text: 'Replay a file', onclick: () => file.click() });
  const keys = el('p', { class: 'keys' });

  let session: TrackingSession | null = null;
  const drawing = createDrawingPanel(() => session?.tracker ?? null);
  const panel = el(
    'aside',
    { class: 'debug-panel', attrs: { hidden: '' } },
    canvas,
    numbers,
    ...[...bars.values()].map((b) => b.row),
    log,
    drawing.element,
    el('div', { class: 'tools' }, note, guided, free, load, file),
    status,
    report,
    keys,
  );
  const element = el('div', { class: 'debug' }, panel, prompt);

  let frame: PoseFrame | null = null;
  let stops: (() => void)[] = [];
  let recorder: Recorder | null = null;
  let measuredAt = 0;
  let guidedStart = 0;
  let guidedStep = -1;

  /** The session changes when a game is left or a recording is opened. */
  function follow(next: TrackingSession | null): void {
    if (next === session) return;
    stops.forEach((stop) => stop());
    stops = [];
    if (recorder) cancel('Recording stopped, because the game was left.');
    session = next;
    frame = null;
    keys.textContent =
      next?.source.kind === 'simulated' ? SIMULATED_KEYS.map(([key, what]) => `${key} ${what}`).join('  ·  ') : '';
    if (!next) return;
    stops.push(
      next.onRawFrame((f) => {
        frame = f;
        recorder?.frame(f);
        measure(next);
      }),
      next.tracker.onEvent(addEvent),
    );
  }

  function measure({ source, fps }: TrackingSession): void {
    const now = performance.now();
    if (!recorder || !(source instanceof CameraPoseSource) || now - measuredAt < 1000) return;
    measuredAt = now;
    const runner = host.runner();
    recorder.measure(now, {
      camera: source.cameraFps,
      tracking: fps,
      detection: source.detectMs.percentile(50),
      picture: runner?.fps ?? 0,
      step: runner?.step ?? 0,
      everybody: source.everybody,
    });
  }

  function addEvent(event: PlayerEvent): void {
    if (event.type === 'drawn') drawing.drawn(event.shape, event.confidence, event.line);
    const what =
      event.type === 'swing' ? `swing ${event.hand} → ${event.direction}`
      : event.type === 'drawn' ? `drawn ${event.shape ?? 'nothing known'} ${(event.confidence * 100).toFixed(0)} %`
      : event.type;
    log.prepend(el('li', { text: `${(event.t / 1000).toFixed(1).padStart(7)}  ${what}` }));
    while (log.children.length > 9) log.lastChild?.remove();
  }

  function begin(): boolean {
    const profile = session?.tracker.getProfile();
    if (!profile) {
      status.textContent = 'Start a game first. Recording needs a calibrated player.';
      return false;
    }
    recorder = new Recorder(profile, note.value.trim());
    report.hidden = true;
    free.textContent = 'Stop and save';
    guided.disabled = true;
    return true;
  }

  function startFree(): void {
    if (begin()) {
      status.textContent = `Recording. Mark with the keys ${LABEL_KEYS.map(([k, g]) => `${k} ${g}`).join(', ')}`;
    }
  }

  function startGuided(): void {
    if (!begin()) return;
    guidedStart = performance.now() + 1500;
    guidedStep = -1;
    for (const { gesture, t: at, until } of guidedLabels(guidedStart)) recorder!.label(gesture, at, until);
    status.textContent = 'Guided test. Follow the big picture.';
  }

  function cancel(message: string): void {
    recorder = null;
    guidedStart = 0;
    prompt.hidden = true;
    free.textContent = 'Record freely';
    guided.disabled = false;
    status.textContent = message;
  }

  function finish(): void {
    const recording = recorder!.finish();
    cancel('Saved to your downloads. It holds body points only, no picture.');
    const name = `movi-${(recording.note || 'recording').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-')}.json`;
    const url = URL.createObjectURL(new Blob([serialise(recording)], { type: 'application/json' }));
    el('a', { attrs: { href: url, download: name } }).click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    if (recording.labels.length > 0) {
      report.textContent = describe(evaluate(recording));
      report.hidden = false;
    }
  }

  function updateGuided(): void {
    if (!recorder || guidedStart === 0) return;
    let left = (performance.now() - guidedStart) / 1000;
    if (left < 0) return;
    let index = 0;
    while (index < GUIDED_TEST.length && left >= GUIDED_TEST[index]!.seconds) left -= GUIDED_TEST[index++]!.seconds;
    if (index >= GUIDED_TEST.length) {
      finish();
      return;
    }
    const step = GUIDED_TEST[index]!;
    if (index !== guidedStep) {
      guidedStep = index;
      host.prompt();
      prompt.replaceChildren(
        el('span', { class: 'icon', html: GESTURE_ICONS[step.gesture as GestureIcon] }),
        el('strong', { text: t(`gesture.${step.gesture}`) }),
        el('b', {}, el('i')),
      );
      prompt.hidden = false;
    }
    prompt.querySelector('i')!.style.width = `${100 * (1 - left / step.seconds)}%`;
  }

  function draw(): void {
    const { width, height } = canvas;
    context.fillStyle = '#0c1b28';
    context.fillRect(0, 0, width, height);
    const video = session?.source instanceof CameraPoseSource ? session.source.video : null;
    if (video && video.videoWidth > 0) {
      context.save();
      context.scale(-1, 1);
      context.drawImage(video, -width, 0, width, height);
      context.restore();
    }
    if (!frame) return;
    const { aspect } = frame;
    // Everybody in the picture, unsmoothed, in grey.
    for (const pose of frame.poses) {
      skeleton(pose.map((p) => ({ x: (1 - p.x) * width, y: p.y * height, seen: p.visibility > 0.5 })), '#9fb3c1', 1.5);
    }
    const player = session?.tracker.debugPoints;
    if (player) {
      skeleton(player.map((p) => ({ x: (p.x / aspect) * width, y: p.y * height, seen: p.confidence > 0.5 })), '#ffbe3d', 3.5);
    }
  }

  function skeleton(points: { x: number; y: number; seen: boolean }[], colour: string, lineWidth: number): void {
    context.strokeStyle = context.fillStyle = colour;
    context.lineWidth = lineWidth;
    for (const [a, b] of BONES) {
      const [p, q] = [points[a]!, points[b]!];
      if (!p.seen || !q.seen) continue;
      context.beginPath();
      context.moveTo(p.x, p.y);
      context.lineTo(q.x, q.y);
      context.stroke();
    }
    const nose = points[LM.nose]!;
    if (nose.seen) {
      context.beginPath();
      context.arc(nose.x, nose.y, lineWidth * 1.8, 0, 7);
      context.fill();
    }
  }

  function update(): void {
    if (panel.hidden && !recorder) return;
    requestAnimationFrame(update);
    follow(host.session());
    updateGuided();
    if (panel.hidden) return;
    draw();
    drawing.update();
    const runner = host.runner();
    const lines: string[] = [];
    if (session) {
      const source = session.source;
      lines.push(
        `picture   ${runner ? `${runner.fps.toFixed(0)} fps, ${runner.level} quality (step ${runner.step} of 4)` : '-'}`,
        `tracking  ${session.fps.toFixed(0)} fps${source instanceof CameraPoseSource ? `, detection ${source.detectMs.percentile(50).toFixed(0)} ms, ${source.gate.dropped} dropped, busy ${(source.workload.share(performance.now()) * 100).toFixed(0)} %` : ` (${source.kind})`}`,
        `latency   ${session.latency.percentile(50).toFixed(0)} ms, worst ${session.latency.percentile(95).toFixed(0)} ms`,
      );
      const info = source instanceof CameraPoseSource ? source.info : null;
      if (info) {
        lines.push(
          `camera    ${info.width}×${info.height} at ${info.fps} fps, really ${(source as CameraPoseSource).cameraFps.toFixed(0)}`,
          `model     ${info.model}, ${info.delegate}, ${info.place}, ${(source as CameraPoseSource).everybody ? 'everybody' : 'player only'}`,
        );
      }
      const { state } = session.tracker;
      const { grips, light, blade } = frame?.extras ?? {};
      const props = [
        grips && `hands ${grips.left ?? '?'} / ${grips.right ?? '?'}`,
        light && `light ${light.side}`,
        blade && `sword ${blade.side}, hue ${blade.hue.toFixed(0)}, ${(blade.confidence * 100).toFixed(0)} %`,
      ].filter(Boolean);
      if (props.length > 0) lines.push(`found     ${props.join(', ')}`);
      lines.push(`steps/s   ${state.cadence.toFixed(1)}   hands up ${state.handsUp ? 'yes' : 'no'}   ${state.tracked ? 'tracked' : 'LOST'}`);
      for (const [name, { fill }] of bars) {
        const value = state[name];
        const signed = name === 'laneX' || name === 'leanX';
        fill.style.left = signed ? `${50 + Math.min(0, value) * 50}%` : '0';
        fill.style.width = `${Math.min(1, Math.abs(value)) * (signed ? 50 : 100)}%`;
      }
    } else {
      lines.push('No camera, recording or simulation is running.', 'Start a game.');
    }
    numbers.textContent = lines.join('\n');
  }

  file.addEventListener('change', () => {
    const chosen = file.files?.[0];
    file.value = '';
    if (!chosen) return;
    void chosen.text().then((text) => {
      try {
        const recording = parseRecording(text);
        report.textContent = describe(evaluate(recording));
        report.hidden = false;
        status.textContent = `Replaying ${chosen.name}`;
        host.replay(recording);
      } catch {
        status.textContent = `${chosen.name} is not a Movi recording.`;
      }
    });
  });
  window.addEventListener('keydown', (event) => {
    const gesture = LABEL_KEYS.find(([key]) => key === event.key)?.[1];
    if (!recorder || guidedStart > 0 || !gesture || event.target instanceof HTMLInputElement) return;
    recorder.label(gesture, performance.now());
    status.textContent = `Marked ${gesture}`;
  });

  return {
    element,
    toggle: () => {
      const wasIdle = panel.hidden && !recorder;
      panel.hidden = !panel.hidden;
      if (wasIdle) update();
    },
  };
}
