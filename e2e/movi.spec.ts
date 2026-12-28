import { expect, test, type Page } from '@playwright/test';
import { drawLess, watch } from './watch';

const playing = (page: Page) => page.locator('.game[data-phase="playing"]');
const count = (page: Page, gesture: string) => page.locator(`[data-gesture="${gesture}"] b`);

async function hold(page: Page, key: string, ms: number): Promise<void> {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
}

// Test machines draw without a graphics card. A small and simple picture keeps the movements fluent.
test.use({ viewport: { width: 480, height: 270 } });
test.beforeEach(async ({ page }) => {
  await drawLess(page);
  await page.addInitScript(() => localStorage.getItem('movi.settings') ?? localStorage.setItem('movi.settings', JSON.stringify({ version: 1, data: { quality: 'low' } })));
});

test('the playground can be played with the keyboard from start to finish', async ({ page }) => {
  const check = watch(page);
  await page.goto('./?sim');
  await page.click('[data-id="game-playground"]');
  await expect(playing(page)).toBeVisible({ timeout: 90_000 });

  await hold(page, 'Space', 80);
  await expect(count(page, 'jump')).toHaveText('1');
  await page.waitForTimeout(900);
  await hold(page, 'ArrowDown', 700);
  await expect(count(page, 'duckStart')).toHaveText('1');
  await page.waitForTimeout(500);
  await hold(page, 'ArrowRight', 500);
  await expect(count(page, 'dodgeRight')).toHaveText('1');
  await page.waitForTimeout(900);
  await hold(page, 'KeyU', 700);
  await expect(count(page, 'handsUp')).toHaveText('1');
  await page.waitForTimeout(700);
  await hold(page, 'KeyF', 600);
  await expect(count(page, 'push')).toHaveText('1');
  await expect(count(page, 'jump')).toHaveText('1');

  await page.keyboard.press('Escape');
  await page.click('[data-id="home"]');
  await expect(page.locator('.home')).toBeVisible();
  check();
});

test('a player who leaves is called back, and the game goes on after a countdown', async ({ page }) => {
  const check = watch(page);
  await page.goto('./?sim');
  await page.click('[data-id="game-playground"]');
  await expect(playing(page)).toBeVisible({ timeout: 90_000 });
  await page.keyboard.down('KeyL');
  await expect(page.locator('.game[data-phase="lost"]')).toBeVisible();
  await page.keyboard.up('KeyL');
  await expect(page.locator('.game[data-phase="countdown"]')).toBeVisible();
  await expect(playing(page)).toBeVisible({ timeout: 90_000 });
  check();
});

test('a raised hand can press a button', async ({ page }) => {
  await page.goto('./?sim');
  await page.click('[data-id="game-playground"]');
  await expect(playing(page)).toBeVisible({ timeout: 90_000 });
  await page.keyboard.press('Escape');
  const resume = (await page.locator('[data-id="resume"]').boundingBox())!;
  await page.mouse.move(resume.x + resume.width / 2, resume.y + resume.height / 2);
  // Nobody clicks. The simulated hand follows the mouse and rests on the button.
  await expect(page.locator('.game[data-phase="countdown"]')).toBeVisible({ timeout: 10_000 });
});

test('holding a button takes about a second even when the picture is very slow', async ({ page }) => {
  await page.goto('./?sim');
  await page.click('[data-id="game-playground"]');
  await expect(playing(page)).toBeVisible({ timeout: 90_000 });
  await page.keyboard.press('Escape');
  const resume = (await page.locator('[data-id="resume"]').boundingBox())!;
  // Every picture now takes 400 ms, as on a computer that is far too slow for the game.
  await page.evaluate(() => {
    const original = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => original((t) => setTimeout(() => callback(t), 400));
  });
  await page.mouse.move(resume.x + resume.width / 2, resume.y + resume.height / 2);
  await expect(page.locator('.game[data-phase="countdown"]')).toBeVisible({ timeout: 10_000 });
});

test('calibration finds a player who stands still', async ({ page }) => {
  const check = watch(page);
  await page.goto('./?sim&setup');
  await page.click('[data-id="game-playground"]');
  await expect(page.locator('.setup')).toBeVisible();
  await expect(playing(page)).toBeVisible({ timeout: 90_000 });
  check();
});

test('parents read about privacy before the browser asks for the camera', async ({ page }) => {
  await page.goto('./');
  await page.click('[data-id="game-playground"]');
  await page.click('[data-id="safety-ok"]');
  await expect(page.getByText('It is never saved or sent anywhere')).toBeVisible();
});

const problems: [string, string][] = [
  ['NotAllowedError', 'refused'],
  ['NotFoundError', 'missing'],
  ['NotReadableError', 'busy'],
];
for (const [error, problem] of problems) {
  test(`camera problem "${problem}" is explained and can be retried`, async ({ page }) => {
    await page.addInitScript((name) => {
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('test', name));
    }, error);
    await page.goto('./');
    await page.click('[data-id="game-playground"]');
    await page.click('[data-id="safety-ok"]');
    await page.click('[data-id="camera-on"]');
    await expect(page.locator(`[data-problem="${problem}"]`)).toBeVisible();
    await page.click('[data-id="retry"]');
    await expect(page.locator(`[data-problem="${problem}"]`)).toBeVisible();
  });
}

test('settings are remembered and the language changes at once', async ({ page }) => {
  await page.goto('./');
  await page.click('[data-id="settings"]');
  await page.getByRole('radio', { name: 'Čeština' }).click();
  await expect(page.getByRole('heading', { name: 'Nastavení' })).toBeVisible();
  await page.reload();
  await expect(page.locator('[data-id="settings"]')).toHaveText('Nastavení');
});

for (const [width, height] of [[1920, 1080], [1024, 768], [1366, 768]] as const) {
  test(`every game card is completely in the picture at ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('./?sim');
    const cards = page.locator('[data-id^="game-"]');
    await expect(cards.first()).toBeVisible();
    for (const card of await cards.all()) await expect(card).toBeInViewport({ ratio: 1 });
  });
}
