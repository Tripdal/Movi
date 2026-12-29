import type { PlayerEventType } from '../tracking/api';

const svg = (body: string, extra = '') =>
  `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra}>${body}</svg>`;

const head = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="6.5" fill="currentColor" stroke="none"/>`;
/** Movement marks are thinner and lighter than the body. */
const motion = (d: string) => `<path d="${d}" stroke-width="4" opacity=".55"/>`;

/** One little figure per gesture. They have to be understood without reading. */
export const GESTURE_ICONS = {
  still: svg(`${head(32, 11)}<path d="M32 23v16M32 25l-8 13M32 25l8 13M32 39l-5 17M32 39l5 17"/>`),
  free: svg(
    `${head(32, 12)}<path d="M32 24v15M32 26l-12-7M32 26l11 9M32 39l-9 15M32 39l10 5 6-5"/>${motion('M9 30c3 3 3 7 0 10M55 14c-3 3-3 6 0 9')}`,
  ),
  jump: svg(
    `${head(32, 10)}<path d="M32 21v13M32 23l-13-8M32 23l13-8M32 34l-10 6 2 9M32 34l10 6-2 9"/>${motion('M18 59h8M38 59h8')}`,
  ),
  duckStart: svg(
    `${head(29, 29)}<path d="M29 39l3 10M30 41l-11 5M30 41l12 3M32 49l-11 2 1 8M32 49l10-1 1 11"/>${motion('M32 5v12M26 11l6 6 6-6')}`,
  ),
  run: svg(
    `${head(38, 10)}<path d="M36 21l-5 16M36 22l-12 2-5 8M35 24l7 8 9-3M31 37l9 7-3 13M31 37l-7 9-11 1"/>${motion('M7 20h8M5 29h7')}`,
  ),
  dodgeLeft: svg(
    `${head(29, 14)}<path d="M33 25l5 15M33 26l-11 7M34 27l12 4M38 40l-9 17M38 40l9 17"/>${motion('M17 14H5M10 8l-6 6 6 6')}`,
  ),
  dodgeRight: svg(
    `${head(35, 14)}<path d="M31 25l-5 15M31 26l11 7M30 27l-12 4M26 40l9 17M26 40l-9 17"/>${motion('M47 14h12M54 8l6 6-6 6')}`,
  ),
  block: svg(
    `${head(24, 14)}<path d="M24 25v16M24 27l-9 11M24 27l15 3M24 41l-7 16M24 41l7 16"/><path d="M40 8v36" stroke-width="7"/>${motion('M58 20l-8 5M60 32H50M58 44l-8-5')}`,
  ),
  throw: svg(
    `${head(22, 14)}<path d="M23 25v16M23 27l-11 9M23 27l14-9M23 41l-8 16M23 41l9 15"/><path d="M44 20l16-5-9 13z" fill="currentColor" stroke-width="3"/>${motion('M40 30l6 4M37 37l5 5')}`,
  ),
  /** One arm points at a spark. */
  reach: svg(
    `${head(22, 18)}<path d="M23 29v14M23 31l-9 11M23 31L39 18M23 43l-7 16M23 43l7 16"/><path d="M51 2l2.600 6.400L60 11l-6.400 2.600L51 20l-2.600-6.400L42 11l6.400-2.600z" fill="currentColor" stroke-width="2"/>`,
  ),
  handsUp: svg(`${head(32, 21)}<path d="M32 33v11M32 34L18 9M32 34L46 9M32 44l-6 15M32 44l6 15"/>`),
  /** Both arms are wings. */
  wings: svg(`${head(32, 14)}<path d="M32 25v17M32 28L10 23M32 28l22-5M32 42l-6 16M32 42l6 16"/>${motion('M8 34c4 4 9 4 13 1M56 34c-4 4-9 4-13 1')}`),
  push: svg(
    `${head(21, 12)}<path d="M20 23l1 17M21 26h21M21 31l20 1M21 40l-8 17M21 40l8 17"/>${motion('M50 20c4 5 4 14 0 19M57 15c6 8 6 21 0 29')}`,
  ),
  swing: svg(
    `${head(24, 14)}<path d="M24 25v16M24 27l-10 10M24 27l17-6M24 41l-7 16M24 41l7 16"/>${motion('M36 5c14 3 22 17 17 33M48 34l5 5 6-4')}`,
  ),
} as const;

export type GestureIcon = keyof typeof GESTURE_ICONS;

export const iconFor = (type: PlayerEventType): string | null =>
  type in GESTURE_ICONS ? GESTURE_ICONS[type as GestureIcon] : null;

export const ICONS = {
  play: svg('<path d="M22 14l26 18-26 18z" fill="currentColor"/>'),
  pause: svg('<path d="M23 16v32M41 16v32" stroke-width="9"/>'),
  home: svg('<path d="M10 31L32 12l22 19M17 28v23h30V28"/>'),
  settings: svg('<path d="M10 18h26M50 18h4M10 32h6M30 32h24M10 46h22M46 46h8"/><circle cx="43" cy="18" r="6"/><circle cx="23" cy="32" r="6"/><circle cx="39" cy="46" r="6"/>'),
  camera: svg('<rect x="8" y="17" width="33" height="30" rx="7"/><path d="M41 29l15-9v24l-15-9"/>'),
  cameraOff: svg('<path d="M30 17h4a7 7 0 0 1 7 7v5l15-9v24l-9-5M39 45a7 7 0 0 1-5 2H15a7 7 0 0 1-7-7V24a7 7 0 0 1 4-6M10 8l44 48"/>'),
  cameraBusy: svg('<rect x="6" y="19" width="30" height="27" rx="6"/><path d="M36 30l10-6v17l-10-6"/><circle cx="50" cy="16" r="9" fill="currentColor" stroke="none"/>'),
  browser: svg('<rect x="8" y="12" width="48" height="40" rx="7"/><path d="M8 24h48M26 33l12 12M38 33L26 45"/>'),
  lock: svg('<rect x="14" y="28" width="36" height="26" rx="6"/><path d="M22 28v-7a10 10 0 0 1 20 0v7"/>'),
  oops: svg('<path d="M32 10l24 42H8z"/><path d="M32 26v12M32 45v.5"/>'),
  again: svg('<path d="M50 32a18 18 0 1 1-6-13.500M50 9v12H38"/>'),
  heart: svg('<path d="M32 53S9 40 9 24.500C9 16 15 11 21 11c5 0 9 3 11 7 2-4 6-7 11-7 6 0 12 5 12 13.500C55 40 32 53 32 53z"/>'),
  check: svg('<path d="M13 34l13 13 26-29" stroke-width="8"/>'),
  left: svg('<path d="M50 32H14M29 16L13 32l16 16" stroke-width="8"/>'),
  right: svg('<path d="M14 32h36M35 16l16 16-16 16" stroke-width="8"/>'),
  closer: svg('<path d="M32 8v30M18 26l14 14 14-14M12 54h40" stroke-width="7"/>'),
  back: svg('<path d="M32 56V26M18 38l14-14 14 14M12 10h40" stroke-width="7"/>'),
  person: GESTURE_ICONS.still,
  bulb: svg('<path d="M24 44c0-6-8-9-8-19a16 16 0 0 1 32 0c0 10-8 13-8 19zM26 54h12"/>'),
  sun: svg('<circle cx="32" cy="32" r="10"/><path d="M32 7v6M32 51v6M7 32h6M51 32h6M14 14l5 5M45 45l5 5M50 14l-5 5M19 45l-5 5"/>'),
  cup: svg('<path d="M14 18h32v20a14 14 0 0 1-14 14h-4a14 14 0 0 1-14-14zM46 24h5a6 6 0 0 1 0 14h-5M24 6v5M36 6v5"/>'),
  sweep: svg('<path d="M44 8L30 32M18 32h22l6 22H10zM22 44v10M32 44v10"/>'),
  lamp: svg('<path d="M20 8h24l8 22H12zM32 30v24M20 55h24M58 40l-6 4M58 52l-6-2"/>'),
  siblings: svg(`${head(20, 20)}${head(45, 28)}<path d="M20 32v13M20 34l-9 8M20 34l12 6M20 45l-5 12M20 45l5 12M45 39v9M45 41l-9 3M45 41l9 5M45 48l-4 9M45 48l4 9"/>`),
  soft: svg('<path d="M18 46L44 14c4-4 11 2 7 7L25 53zM14 42l14 14M20 50l-8 8"/><path d="M50 40c2-4 8-2 7 2-1 3-4 5-7 7-3-2-6-4-7-7-1-4 5-6 7-2z" fill="currentColor" stroke="none"/>'),
} as const;
