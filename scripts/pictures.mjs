// Takes the pictures for the README from the running app: npm run pictures
import { chromium } from '@playwright/test';
import { preview } from 'vite';

const OUT = 'docs/images';
const PORT = 4321;
const server = await preview({ preview: { port: PORT, strictPort: true }, logLevel: 'error' });
const browser = await chromium.launch({
  channel: process.platform === 'win32' ? 'msedge' : undefined,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
});

/** Opens every example in a fresh browser with the given theme. */
async function start(colorScheme) {
  const page = await browser.newPage({
    viewport: { width: 1400, height: 850 }, deviceScaleFactor: 1.5, colorScheme, reducedMotion: 'reduce',
  });
  await page.goto(`http://localhost:${PORT}`);
  const home = page.getByRole('button', { name: 'All designs' });
  for (const name of ['robot', 'bearing-bracket']) {
    await page.locator('input[type=file]').first().setInputFiles(`examples/${name}.tshape.json`);
    await page.getByTestId('viewport').waitFor();
    await home.click();
    // The editor has a file field too, which must be gone before the next file is opened.
    await page.getByRole('button', { name: 'New design' }).first().waitFor();
  }
  await page.getByRole('img', { name: 'Preview of Robot' }).waitFor();
  await page.getByRole('img', { name: 'Preview of Bearing bracket' }).waitFor();
  return page;
}

const settle = (page) => page.waitForTimeout(1500);

async function pictures(theme) {
  const page = await start(theme);
  const shot = async (name, clip) => {
    await settle(page);
    await page.screenshot({ path: `${OUT}/${name}-${theme}.png`, clip });
  };
  await shot('start', { x: 0, y: 0, width: 1400, height: 450 });

  await page.getByRole('button', { name: 'Open Robot' }).click();
  await settle(page);
  await page.getByRole('button', { name: 'Fit' }).click();
  await shot('basic');

  await page.getByRole('button', { name: 'All designs' }).click();
  await page.getByRole('button', { name: 'Open Bearing bracket' }).click();
  await page.getByRole('radio', { name: 'Advanced' }).click();
  await settle(page);
  await page.getByRole('button', { name: 'Fit' }).click();
  await page.getByTestId('feature-list').getByRole('button', { name: 'Bracket' }).click();
  await shot('advanced');
  await page.close();
}

try {
  await Promise.all(['light', 'dark'].map(pictures));
} finally {
  await browser.close();
  await server.close();
}
