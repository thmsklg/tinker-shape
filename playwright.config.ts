import { defineConfig, devices } from '@playwright/test';

const DATA_DIR = 'node_modules/.cache/e2e-data';
const LOGIN_DATA_DIR = 'node_modules/.cache/e2e-login-data';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  // CI draws every 3D view on the processor, where more at once only make each other slower.
  workers: process.env.CI ? 2 : 4,
  timeout: 60_000,
  // The geometry kernels load on first use, which takes a busy computer more than the usual 5 seconds.
  expect: { timeout: 15_000 },
  use: {
    ...devices['Desktop Chrome'],
    // Windows always has Edge, so nothing has to be downloaded there.
    channel: process.platform === 'win32' ? 'msedge' : undefined,
    viewport: { width: 1400, height: 850 },
    // Software WebGL, so the viewport also works on machines without a GPU.
    launchOptions: { args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] },
  },
  projects: [
    // Storage in the browser, as with `npm run dev`.
    { name: 'browser', testIgnore: ['server.spec.ts', 'login.spec.ts'], use: { baseURL: 'http://localhost:4317' } },
    // Storage in files, as in the Docker image.
    { name: 'server', testMatch: 'server.spec.ts', use: { baseURL: 'http://localhost:4319' } },
    // The same with a password.
    { name: 'login', testMatch: 'login.spec.ts', use: { baseURL: 'http://localhost:4320' } },
  ],
  webServer: [
    {
      command: 'npm run dev -- --port 4317 --strictPort --bypass-lock',
      url: 'http://localhost:4317',
      reuseExistingServer: false,
    },
    {
      command: `node -e "fs.rmSync('${DATA_DIR}', { recursive: true, force: true })" && npm run build && node docker/server.mjs`,
      // A version, so that there can be a newer one.
      env: { PORT: '4319', DATA_DIR, VERSION: '2027.0101.3' },
      url: 'http://localhost:4319/api/health',
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      // Uses the app that the server above has built.
      command: `node -e "fs.rmSync('${LOGIN_DATA_DIR}', { recursive: true, force: true })" && node docker/server.mjs`,
      env: { PORT: '4320', DATA_DIR: LOGIN_DATA_DIR, PASSWORD: 'only for tests' },
      url: 'http://localhost:4320/api/health',
      reuseExistingServer: false,
    },
  ],
});
