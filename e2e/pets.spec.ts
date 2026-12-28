import { expect, test, type Page } from '@playwright/test';
import { drawLess, watch } from './watch';

async function start(page: Page, save: object): Promise<void> {
  await drawLess(page);
  await page.addInitScript((data) => {
    if (localStorage.getItem('movi.pets')) return;
    localStorage.setItem('movi.pets', JSON.stringify({ version: 1, data }));
    localStorage.setItem('movi.settings', JSON.stringify({ version: 1, data: { quality: 'low', difficulty: 'small' } }));
  }, save);
  await page.setViewportSize({ width: 480, height: 270 });
  await page.goto('./?sim');
  await page.click('[data-id="game-pets"]');
  await expect(page.locator('.game[data-phase="playing"]')).toBeVisible({ timeout: 90_000 });
}

const MOVES = ['Space', 'ArrowDown', 'KeyU', 'ArrowLeft', 'ArrowRight'];

/** The hand goes where the pet wants it, strokes, throws the ball and shows moves to copy. */
async function play(page: Page, done: () => Promise<boolean>): Promise<void> {
  for (let i = 0; !(await done()); i++) {
    const { wants, aim, holds } = await page.evaluate(() => {
      const { dataset } = document.querySelector<HTMLElement>('.garden')!;
      return { wants: dataset['wants'] ?? '', aim: dataset['aim'] ?? '', holds: document.querySelector('.garden .hint')!.textContent };
    });
    if (aim) {
      const [x, y] = aim.split(',').map(Number) as [number, number];
      const rub = /stroke|sleep|bath/.test(wants) ? Math.sin(i) * 0.035 : 0;
      await page.mouse.move((x + rub) * 480, Math.min(0.94, y) * 270);
    }
    if (/Throw/.test(holds) && i % 8 === 0) await page.keyboard.press('KeyX', { delay: 100 });
    if (wants === 'copy' && i % 16 === 0) await page.keyboard.press(MOVES[(i / 16) % 5]!, { delay: 500 });
    await page.waitForTimeout(80);
  }
}
const hearts = (page: Page) => page.locator('.garden .hearts .done').count();

test.setTimeout(300_000);

test('Tumbletails: the chosen friend is happy to be stroked', async ({ page }) => {
  const check = watch(page);
  await start(page, {});
  await expect(page.locator('.garden .friend')).toHaveCount(6);
  await page.click('.garden [data-id="kitten"]');
  await play(page, async () => (await hearts(page)) >= 1);
  check();
});

test('Tumbletails: a whole visit ends in bed with a new hat', async ({ page }) => {
  const check = watch(page);
  await start(page, { visits: { puppy: 1 }, hats: {} });
  await page.click('.garden [data-id="puppy"]');
  await play(page, () => page.locator('.garden [data-id="more"]').isVisible());
  expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('movi.pets')!) as { data: { visits: object } }).data.visits)).toMatchObject({ puppy: 2 });
  await page.click('.garden [data-id="more"]');
  await expect(page.locator('.garden .friend')).toHaveCount(6);
  check();
});
