import { expect, test, type Page } from '@playwright/test';
import { drawLess, watch } from './watch';

/** Opens the game and chooses a place and a speed. */
async function start(page: Page, save: object, level = 'meadow', speed = 'medium'): Promise<void> {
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
  await choose(page, level, speed);
}
async function choose(page: Page, level: string, speed: string): Promise<void> {
  await page.click(`[data-id="level-${level}"]`);
  await page.click(`[data-id="speed-${speed}"]`);
  await expect(page.locator('.dash-menu')).toBeHidden({ timeout: 90_000 });
}
const saved = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem('movi.run')!) as { data: object }).data);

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
    if (warn === 'swing' && left < 0.25) await page.keyboard.press('KeyX', { delay: 60 });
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

test('Dash & Bonk: the finish brings stars, another run and another place', async ({ page }) => {
  const check = watch(page);
  await start(page, { runs: 2, at: 9999, level: 'meadow', speed: 'medium' });
  await play(page, () => page.locator('.dash .praise').isVisible());
  await page.click('.dash [data-id="levels"]', { timeout: 90_000 });
  await expect(page.locator('.dash .panel')).toBeHidden({ timeout: 20_000 });
  await expect(page.locator('[data-id="level-meadow"] .on').first()).toBeVisible();
  await choose(page, 'moon', 'fast');
  expect(await saved(page)).toMatchObject({ runs: 3, at: 0, level: 'moon', speed: 'fast' });
  check();
});

test('Dash & Bonk: back from the speeds to the places, and a surprise', async ({ page }) => {
  const check = watch(page);
  await start(page, { runs: 1 }, 'beach', 'slow');
  await page.reload();
  await page.click('[data-id="game-run-along"]');
  await page.click('[data-id="level-candy"]', { timeout: 90_000 });
  await page.click('[data-id="speed-back"]');
  await page.click('[data-id="level-surprise"]');
  await page.click('[data-id="speed-fast"]');
  await expect(page.locator('.dash-menu')).toBeHidden({ timeout: 90_000 });
  expect(await saved(page)).toMatchObject({ speed: 'fast' });
  check();
});

const PLACES = ['beach', 'snow', 'candy', 'night', 'mine', 'canyon', 'roofs', 'sky', 'lava', 'moon'];
for (const level of PLACES) {
  test(`Dash & Bonk: the place "${level}" opens and can be run`, async ({ page }) => {
    const check = watch(page);
    await start(page, { runs: 1 }, level, 'fast');
    await play(page, async () => Number(await page.locator('.dash .way').evaluate((e) => (e as HTMLElement).style.getPropertyValue('--done'))) > 0.02);
    check();
  });
}

test('Dash & Bonk: a place that cannot be downloaded leads back to the choice', async ({ page }) => {
  await page.route('**/land-moon*.glb', (route) => route.abort());
  await start(page, { runs: 1 }, 'beach', 'slow');
  await page.reload();
  await page.click('[data-id="game-run-along"]');
  await page.click('[data-id="level-moon"]', { timeout: 90_000 });
  await page.click('[data-id="speed-slow"]');
  await expect(page.locator('[data-id="level-moon"]')).toBeVisible({ timeout: 40_000 });
  await choose(page, 'beach', 'slow');
});
