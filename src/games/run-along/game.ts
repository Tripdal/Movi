import type { CreateGame } from '../../engine/game';
import { HandCursor } from '../../engine/handCursor';
import { Kindness } from '../../engine/kindness';
import { Music } from '../../engine/music';
import { browserStorage, createStore } from '../../engine/storage';
import { createRace, type Race } from './race';
import { SPEEDS, type Speed } from './rules/course';
import { LEVELS, type LevelId } from './rules/levels';
import { finished, FRESH, left, resume, surprise, type Save } from './rules/memory';
import { Hud } from './view/hud';
import { Menu } from './view/menu';
import { SONGS, Sounds } from './view/sounds';

const text = Hud.text;

/** Choose a place, choose a speed, run. The land of the last run already stands behind the menu. */
export const createGame: CreateGame = async (context) => {
  const { container, input, audio } = context;
  const save = createStore<Save>({ key: 'movi.run', version: 1, storage: browserStorage(), defaults: FRESH });
  if (!(save.get().level in LEVELS)) save.set({ level: FRESH.level, at: 0 });
  if (!(save.get().speed in SPEEDS)) save.set({ speed: FRESH.speed, at: 0 });

  const sounds = new Sounds(audio);
  const music = new Music(audio, SONGS[save.get().level]);
  const hud = new Hud(container);
  const menu = new Menu(hud.element, text, () => sounds.sparkle());
  const cursor = new HandCursor(input, audio);
  hud.element.append(cursor.element);
  const kindness = new Kindness();
  let quality = context.quality;
  let size: [number, number] = [window.innerWidth, window.innerHeight];
  let asking = false;
  let gone = false;
  let race: Race | null = null;

  const build = (level: LevelId) => createRace({
    context, quality, level, hud, sounds, music, kindness, text,
    onFinish: (stars, coins) => save.set(finished(save.get(), level, stars, coins)),
    onEnd: () => {
      asking = true;
      hud.offer(
        { label: text('again'), go: () => leave(() => play(level, save.get().speed)) },
        { label: text('other'), go: () => leave(choosePlace) },
      );
    },
  });
  const leave = (then: () => void) => {
    if (!asking) return;
    asking = false;
    sounds.sparkle();
    hud.clearPanel();
    then();
  };

  function choosePlace(): void {
    race?.rest();
    music.drive = 0;
    menu.places(save.get(), (chosen) => chooseSpeed(chosen ?? surprise(save.get(), Math.random())));
  }
  const chooseSpeed = (level: LevelId) => menu.speeds(level, save.get().speed, (speed) => void play(level, speed), choosePlace);

  async function play(level: LevelId, speed: Speed): Promise<void> {
    if (race?.level !== level) {
      menu.loading(level);
      // One land at a time: two of them would need twice the memory of the graphics card.
      race?.dispose();
      race = null;
      const next = await build(level).catch((reason: unknown) => {
        console.warn('This place could not be loaded', reason);
        return null;
      });
      if (gone) return next?.dispose();
      if (!next) return choosePlace();
      next.setQuality(quality);
      next.resize(...size);
      // The first picture prepares all materials and takes long. The curtain is still down.
      next.idle(1 / 60);
      race = next;
    }
    menu.close();
    music.play(SONGS[level]);
    const { runs } = save.get();
    const from = resume(save.get(), level, speed);
    save.set({ level, speed, at: from });
    race.play({ speed, from, seed: runs + 1, first: runs === 0 });
  }

  race = await build(save.get().level);
  choosePlace();

  return {
    update(dt) {
      music.volume = 1;
      race?.update(dt);
      cursor.update(dt, menu.open || asking);
    },
    idle(dt) {
      music.volume = 0.35;
      race?.idle(dt);
    },
    resize(width, height) {
      size = [width, height];
      race?.resize(width, height);
    },
    setQuality(next) {
      quality = next;
      race?.setQuality(next);
    },
    dispose() {
      gone = true;
      if (race && race.at > 0) save.set(left(race.level, save.get().speed, race.at));
      race?.dispose();
      hud.dispose();
    },
  };
};
