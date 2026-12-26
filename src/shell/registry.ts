import { addTexts } from '../engine/i18n';
import type { GameManifest } from '../engine/game';

/** Every folder in `src/games` with a manifest is a game. Nothing here changes when one is added. */
const found = import.meta.glob<GameManifest>('../games/*/manifest.ts', { eager: true, import: 'manifest' });

export const games: GameManifest[] = Object.values(found).sort((a, b) => a.order - b.order);

for (const game of games) addTexts(game.id, game.texts);
