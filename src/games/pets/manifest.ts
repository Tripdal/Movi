import type { GameManifest } from '../../engine/game';
import cs from './i18n/cs.json';
import en from './i18n/en.json';
import poster from './poster.webp';

export const manifest: GameManifest = {
  id: 'pets',
  order: 1.5,
  ages: [4, 13],
  texts: { en, cs },
  poster,
  colour: '#8a5636',
  tracking: { hands: false },
  load: () => import('./game'),
};
