import type { Report } from './evaluate';

/** Plain text, so that it can be copied into a message. */
export function describe(report: Report): string {
  const rows = report.gestures.map((g) => `${g.gesture.padEnd(11)} ${g.found} of ${g.asked}`);
  const wrong = report.falseEvents > 0 ? ` (${report.falseTypes.join(', ')})` : '';
  return [
    `${report.note || 'recording'}, ${report.seconds} s`,
    ...rows,
    `false events ${report.falseEvents}${wrong}, ${report.falsePerMinute.toFixed(1)} per minute`,
  ].join('\n');
}
