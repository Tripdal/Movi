import type { GameManifest } from '../../engine/game';
import cs from './i18n/cs.json';
import en from './i18n/en.json';
import poster from './poster.svg?raw';

export const manifest: GameManifest = {
  id: 'run-along',
  order: 3,
  ages: [4, 13],
  texts: { en, cs },
  poster,
  colour: '#3d9a57',
  tracking: { hands: false },
  load: () => import('./game'),
};
