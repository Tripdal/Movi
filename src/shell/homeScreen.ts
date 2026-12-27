import { el, button } from '../engine/dom';
import type { GameManifest } from '../engine/game';
import { t } from '../engine/i18n';
import { ICONS } from '../engine/icons';
import { games } from './registry';
import { landscape } from './landscape';

interface HomeActions {
  play(game: GameManifest): void;
  settings(): void;
  credits(): void;
}

export function homeScreen(actions: HomeActions): HTMLElement {
  const card = (game: GameManifest) => {
    const ready = game.load !== undefined;
    const [from, to] = game.ages;
    const element = el(
      'button',
      {
        class: `poster${ready ? '' : ' soon'}`,
        onclick: () => actions.play(game),
        attrs: { type: 'button', 'data-id': `game-${game.id}`, style: `--poster: ${game.colour}` },
      },
      el('span', { class: 'art' }, el('img', { attrs: { src: game.poster, alt: '' } })),
      el(
        'span',
        { class: 'label' },
        el('strong', { text: t(`${game.id}.title`) }),
        el('span', { text: ready ? t('home.ages', { from, to }) : t('home.soon') }),
      ),
    );
    element.disabled = !ready;
    return element;
  };
  return el(
    'main',
    { class: 'screen home' },
    landscape(),
    el('header', {}, el('h1', { text: 'Movi' }), el('p', { text: t('app.tagline') })),
    el('div', { class: 'posters' }, ...games.map(card)),
    el(
      'nav',
      {},
      button(t('home.settings'), { icon: ICONS.settings, onclick: actions.settings, id: 'settings' }),
      button(t('home.credits'), { icon: ICONS.heart, onclick: actions.credits, id: 'credits' }),
    ),
  );
}
