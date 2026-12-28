import { expect, test, type Page } from '@playwright/test';
import { drawLess, watch } from './watch';

const KEYS: Record<string, string> = { shield: '1', lightning: '2', fire: '3', meteor: '4', wind: '5' };
const DODGES: Record<string, string> = { duckStart: 'ArrowDown', dodgeLeft: 'ArrowLeft', dodgeRight: 'ArrowRight' };

/** Plays like a helpful child: draws what is asked for, dodges when warned and carries things with the hand. */
async function play(page: Page, done: () => Promise<boolean>): Promise<void> {
  let held: string | undefined;
  let next = 0;
  while (!(await done())) {
    const s = await page.evaluate(() => {
      const hud = document.querySelector<HTMLElement>('.emberwick')!;
      const { hidden, dataset } = hud.querySelector<HTMLElement>('.warning')!;
      const hint = hud.querySelector<HTMLElement>('.hint')!;
      return { wants: hud.dataset['wants'] ?? '', warn: hidden ? '' : dataset['icon']!, thing: hud.dataset['thing'], hint: hint.hidden ? '' : hint.textContent };
    });
    const dodge = DODGES[s.warn];
    if (dodge !== held) {
      if (held) await page.keyboard.up(held);
      if (dodge) await page.keyboard.down(dodge);
      held = dodge;
    }
    if (s.hint.includes('Wave')) await page.keyboard.press('KeyU', { delay: 900 });
    else if (/hand on|glowing/.test(s.hint) && s.thing) {
      const [x, y] = s.thing.split(';')[s.hint.includes('glowing') ? 1 : 0]!.split(',').map(Number);
      await page.mouse.move(x! * page.viewportSize()!.width, y! * page.viewportSize()!.height);
    } else if (KEYS[s.wants] && !dodge && Date.now() > next) {
      next = Date.now() + 3500;
      await page.keyboard.press(KEYS[s.wants]!);
    }
    await page.waitForTimeout(120);
  }
}

async function start(page: Page, save: object): Promise<void> {
  await drawLess(page);
  await page.addInitScript((data) => {
    localStorage.setItem('movi.mage', JSON.stringify({ version: 1, data }));
    localStorage.setItem('movi.settings', JSON.stringify({ version: 1, data: { quality: 'low', difficulty: 'small' } }));
  }, save);
  await page.setViewportSize({ width: 480, height: 270 });
  await page.goto('./?sim');
  await page.click('[data-id="game-mage"]');
  await expect(page.locator('.game[data-phase="playing"]')).toBeVisible({ timeout: 90_000 });
}
const saved = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem('movi.mage')!) as { data: { learned: boolean; built: string[]; pieces: number } }).data);

test.setTimeout(300_000);

test('Emberwick: the first visit teaches lifting, the shield and the first spell', async ({ page }) => {
  const check = watch(page);
  await start(page, {});
  await play(page, async () => (await saved(page)).learned);
  expect((await saved(page)).built).toHaveLength(1);
  check();
});

test('Emberwick: the last fight ends with stars and pieces for a house', async ({ page }) => {
  const check = watch(page);
  await start(page, { learned: true, stop: 4 });
  await page.click('[data-id="mage"]');
  await play(page, () => page.locator('.praise').isVisible());
  // Saved at once, so a child who leaves while the stars are counted keeps the reward.
  expect((await saved(page)).pieces).toBeGreaterThan(0);
  check();
});
