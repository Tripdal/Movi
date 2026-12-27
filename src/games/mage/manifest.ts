import type { GameManifest } from '../../engine/game';
import cs from './i18n/cs.json';
import en from './i18n/en.json';
import poster from './poster.svg?raw';

export const manifest: GameManifest = {
  id: 'mage',
  order: 1,
  ages: [4, 13],
  texts: { en, cs },
  poster,
  colour: '#1c3b5e',
  tracking: { hands: true },
  load: () => import('./game'),
};
