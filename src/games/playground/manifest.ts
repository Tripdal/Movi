import type { GameManifest } from '../../engine/game';
import cs from './i18n/cs.json';
import en from './i18n/en.json';
import poster from './poster.svg?raw';

export const manifest: GameManifest = {
  id: 'playground',
  order: 2,
  ages: [4, 13],
  texts: { en, cs },
  poster,
  colour: '#c98a2b',
  tracking: { hands: false },
  load: () => import('./game'),
};
