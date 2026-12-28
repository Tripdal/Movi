import { expect, test, type Page } from '@playwright/test';
import { drawLess, watch } from './watch';

async function start(page: Page, save: object): Promise<void> {
  await drawLess(page);
  await page.addInitScript((data) => {
    if (localStorage.getItem('movi.run')) return;
    localStorage.setItem('movi.run', JSON.stringify({ version: 1, data }));
    localStorage.setItem('movi.settings', JSON.stringify({ version: 1, data: { quality: 'low', difficulty: 'small' } }));
  }, save);
  await page.setViewportSize({ width: 480, height: 270 });
  await page.goto('./?sim');
  await page.click('[data-id="game-run-along"]');
  await expect(page.locator('.game[data-phase="playing"]')).toBeVisible({ timeout: 90_000 });
}

/** Runs all the time and does what the sign says. */
async function play(page: Page, done: () => Promise<boolean>): Promise<void> {
  const held = new Set<string>();
  const hold = async (key: string, on: boolean) => {
    if (on === held.has(key)) return;
    if (on) held.add(key);
    else held.delete(key);
    await (on ? page.keyboard.down(key) : page.keyboard.up(key));
  };
  let jumped = false;
  while (!(await done())) {
    const { warn, left } = await page.evaluate(() => {
      const { hidden, dataset, style } = document.querySelector<HTMLElement>('.dash .warning')!;
      return { warn: hidden ? '' : dataset['icon']!, left: Number(style.getPropertyValue('--left')) };
    });
    await hold('KeyR', warn !== 'jump' && warn !== 'duckStart');
    await hold('ArrowLeft', warn === 'dodgeLeft');
    await hold('ArrowRight', warn === 'dodgeRight');
    await hold('ArrowDown', warn === 'duckStart');
    if (warn === 'jump' && left < 0.25 && !jumped) await page.keyboard.press('Space', { delay: 60 });
    jumped = warn === 'jump' && (jumped || left < 0.25);
    await page.waitForTimeout(60);
  }
}
const coins = (page: Page) => page.locator('.dash .purse b').textContent().then(Number);

test.setTimeout(300_000);

test('Dash & Bonk: running picks up coins and passes the first hurdles', async ({ page }) => {
  const check = watch(page);
  await start(page, { runs: 1 });
  await play(page, async () => (await coins(page)) >= 5);
  await expect(page.locator('.dash .way')).toBeVisible();
  check();
});

test('Dash & Bonk: the finish brings stars and another run', async ({ page }) => {
  const check = watch(page);
  await start(page, { runs: 2, at: 9999 });
  await play(page, () => page.locator('.dash .praise').isVisible());
  await page.click('.dash [data-id="again"]', { timeout: 90_000 });
  await expect(page.locator('.dash .panel')).toBeHidden({ timeout: 20_000 });
  expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('movi.run')!) as { data: object }).data)).toMatchObject({ runs: 3, at: 0 });
  check();
});
