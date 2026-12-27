import { el } from '../engine/dom';
import type { DrawingStrategy } from '../tracking/drawing/airDrawing';
import type { Point } from '../tracking/drawing/recogniser';
import type { PlayerTracker } from '../tracking/playerTracker';

const STRATEGIES: [DrawingStrategy, string][] = [
  ['auto', 'A movement'],
  ['grip', 'B closed hand'],
  ['light', 'C light on'],
];
const SETS: [string, string[]][] = [
  ['first five', ['circle', 'zigzag', 'triangle', 'spiral', 'vee']],
  ['second five', ['caret', 'snake', 'eight', 'square', 'heart']],
];
const SIZE = 180;

/** Part of the debug overlay: draw in the air, compare the three ways to begin and end a line, count the results. */
export function createDrawingPanel(tracker: () => PlayerTracker | null) {
  const canvas = el('canvas', { class: 'drawing-view' });
  canvas.width = canvas.height = SIZE;
  const context = canvas.getContext('2d')!;
  const result = el('strong', { text: 'Nothing drawn yet' });
  const scores = el('pre');
  const counts = el('p', { class: 'status' });
  const tally = { right: 0, wrong: 0 };
  let set = SETS[0]![1];
  let trying = false;
  let last: { line: Point[]; shape: string | null; until: number } | null = null;

  const strategies = STRATEGIES.map(([id, name]) => el('button', { text: name, onclick: () => choose(id) }));
  const sets = SETS.map(([name, shapes]) => el('button', { text: name, onclick: () => ((set = shapes), apply()) }));
  const tryIt = el('button', { text: 'Try drawing', onclick: () => ((trying = !trying), apply()) });
  const judge = (right: boolean) => {
    tally[right ? 'right' : 'wrong']++;
    counts.textContent = `${tally.right} right, ${tally.wrong} wrong`;
  };
  const element = el('details', { class: 'drawing' },
    el('summary', { text: 'Drawing in the air' }),
    el('div', { class: 'tools' }, tryIt, ...strategies),
    el('div', { class: 'tools' }, ...sets),
    el('div', { class: 'drawing-row' }, canvas, el('div', {}, result, scores)),
    el('div', { class: 'tools' }, el('button', { text: 'That was right', onclick: () => judge(true) }), el('button', { text: 'That was wrong', onclick: () => judge(false) })),
    counts,
  );

  function choose(strategy: DrawingStrategy): void {
    const t = tracker();
    if (t) t.drawing.strategy = strategy;
    apply();
  }

  function apply(): void {
    const t = tracker();
    tryIt.classList.toggle('on', trying);
    if (!t) return;
    if (trying) Object.assign(t.drawing, { enabled: true, shapes: set });
    strategies.forEach((b, i) => b.classList.toggle('on', STRATEGIES[i]![0] === t.drawing.strategy));
    sets.forEach((b, i) => b.classList.toggle('on', SETS[i]![1] === set));
  }

  function path(line: readonly Point[], colour: string): void {
    if (line.length < 2) return;
    context.strokeStyle = colour;
    context.lineWidth = 4;
    context.lineJoin = context.lineCap = 'round';
    context.beginPath();
    line.forEach((p, i) => context[i === 0 ? 'moveTo' : 'lineTo'](SIZE / 2 + p.x * SIZE * 0.4, SIZE * 0.42 - p.y * SIZE * 0.4));
    context.stroke();
  }

  return {
    element,
    /** Call for every `drawn` event. */
    drawn(shape: string | null, confidence: number, line: Point[]): void {
      last = { line, shape, until: performance.now() + 2500 };
      result.textContent = `${shape ?? 'no match'}  ${(confidence * 100).toFixed(0)} %`;
      const found = tracker()?.drawing.last?.scores ?? [];
      scores.textContent = found.map((s) => `${s.shape.padEnd(9)} ${s.score.toFixed(2)}`).join('\n');
    },
    update(): void {
      if (!element.open) return;
      const t = tracker();
      if (trying && t && !t.drawing.enabled) apply();
      context.fillStyle = '#0c1b28';
      context.fillRect(0, 0, SIZE, SIZE);
      if (!t) return;
      if (last && performance.now() < last.until) path(last.line, last.shape ? '#62d79a' : '#f4633f');
      path(t.drawing.line, '#ffbe3d');
      for (const side of ['left', 'right'] as const) {
        const hand = t.state.hands[side];
        if (!hand.visible) continue;
        context.fillStyle = side === t.drawing.hand ? '#fff' : '#6f8aa0';
        context.beginPath();
        context.arc(SIZE / 2 + hand.x * SIZE * 0.4, SIZE * 0.42 - hand.y * SIZE * 0.4, 5, 0, 7);
        context.fill();
      }
    },
  };
}
