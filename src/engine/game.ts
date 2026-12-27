import type { PlayerInput } from '../tracking/api';
import type { AudioEngine } from './audio';
import type { Language, Texts } from './i18n';
import type { QualitySettings } from './quality';

export type Difficulty = 'small' | 'medium' | 'big';

/** Each game exports one of these from `src/games/<folder>/manifest.ts`. The shell finds it by itself. */
export interface GameManifest {
  id: string;
  /** Position on the home screen. */
  order: number;
  ages: [from: number, to: number];
  /** Texts of the game, including `title` and `blurb`. */
  texts: Record<Language, Texts>;
  /** Address of the picture for the home screen, 4 : 3.7, taken from the game itself. */
  poster: string;
  /** Colour behind the poster and while loading. */
  colour: string;
  /** What the game needs besides body tracking. */
  tracking: { hands: boolean };
  /** Missing while the game is only announced. */
  load?: () => Promise<{ createGame: CreateGame }>;
}

export interface GameContext {
  /** Where the game may put its canvas and its own interface. */
  container: HTMLElement;
  input: PlayerInput;
  audio: AudioEngine;
  difficulty: Difficulty;
  /** Calmer effects: less movement, no flashes. */
  calm: boolean;
  /** Hints may be spoken. */
  voice: boolean;
  quality: QualitySettings;
}

export interface Game {
  /** Called once per drawn frame while the game is running. `dt` in seconds. */
  update(dt: number): void;
  /** Called while paused, so the world does not freeze completely. */
  idle?(dt: number): void;
  resize(width: number, height: number): void;
  setQuality(quality: QualitySettings): void;
  dispose(): void;
}

export type CreateGame = (context: GameContext) => Promise<Game> | Game;
