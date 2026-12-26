import type { Difficulty } from '../engine/game';
import { preferredLanguage, type Language } from '../engine/i18n';
import type { QualityLevel } from '../engine/quality';
import { browserStorage, createStore } from '../engine/storage';
import type { ModelName } from '../tracking/types';

export interface Settings {
  language: Language;
  difficulty: Difficulty;
  quality: QualityLevel | 'auto';
  volume: number;
  calm: boolean;
  voice: boolean;
  cameraId: string;
  model: ModelName | 'auto';
}

export const settings = createStore<Settings>({
  key: 'movi.settings',
  version: 1,
  storage: browserStorage(),
  defaults: {
    language: preferredLanguage(navigator.languages),
    difficulty: 'medium',
    quality: 'auto',
    volume: 0.7,
    calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
    voice: true,
    cameraId: '',
    model: 'auto',
  },
});
