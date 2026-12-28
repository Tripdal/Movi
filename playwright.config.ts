import { defineConfig } from '@playwright/test';

const port = 4173;
/** Set to test a deployed page instead of the local build. */
const deployed = process.env.MOVI_URL;

export default defineConfig({
  testDir: 'e2e',
  timeout: 150_000,
  fullyParallel: true,
  workers: 2,
  reporter: 'list',
  use: {
    baseURL: deployed ?? `http://localhost:${port}/Movi/`,
    viewport: { width: 960, height: 540 },
    locale: 'en-GB',
    launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  // The build is served under a folder, exactly like on GitHub Pages.
  webServer: deployed
    ? undefined
    : { command: `npx vite preview --base /Movi/ --port ${port} --strictPort`, url: `http://localhost:${port}/Movi/`, reuseExistingServer: true },
});
