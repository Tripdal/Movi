import { expect, test } from '@playwright/test';
import { watch } from './watch';

// Chromium's built-in fake camera. It shows a test pattern without a person.
test.use({
  launchOptions: {
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ],
  },
});

test('detection runs in the worker, not on the main thread', async ({ page }) => {
  await page.goto('./?model=lite');
  await page.click('[data-id="game-playground"]');
  await page.click('[data-id="safety-ok"]');
  await page.click('[data-id="camera-on"]');
  await expect(page.locator('.setup')).toBeVisible({ timeout: 40_000 });
  await page.keyboard.press('KeyD');
  await expect(page.locator('.debug-panel .numbers')).toContainText(/model +lite, \w+, (worker|main)/);
  await expect(page.locator('.debug-panel .numbers')).toContainText('worker');
});

test('the camera keeps running when its preview leaves the page, and stops when the game is left', async ({ page }) => {
  const check = watch(page);
  await page.goto('./?model=lite');
  await page.click('[data-id="game-playground"]');
  await page.click('[data-id="safety-ok"]');
  await page.click('[data-id="camera-on"]');
  await expect(page.locator('.setup video')).toBeVisible({ timeout: 40_000 });
  const video = await page.locator('.setup video').elementHandle();
  // The setup screen is replaced by the game in the same way.
  const kept = await video!.evaluate(async (v: HTMLVideoElement) => {
    const parent = v.parentElement!;
    v.remove();
    await new Promise((r) => setTimeout(r, 300));
    const before = v.currentTime;
    await new Promise((r) => setTimeout(r, 700));
    const after = v.currentTime;
    parent.prepend(v);
    return { paused: v.paused, moved: after > before };
  });
  expect(kept).toEqual({ paused: false, moved: true });

  const track = await video!.evaluateHandle((v: HTMLVideoElement) => (v.srcObject as MediaStream).getTracks()[0]!);
  await page.click('[data-id="home"]');
  expect(await track.evaluate((t) => t.readyState)).toBe('ended');
  check();
});
