// Starts the built Knubbel.exe without a visible window, makes a design, and checks that the app ends when its window
// is closed, also if the browser does not.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readdir, readFile, rename, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const EXE = 'dist-windows/Knubbel.exe';
const PORT = 9333;
const DATA_DIR = resolve('node_modules/.cache/windows-data');
const PATIENCE_MS = 60_000;
/** Longer than the app waits for a page to come back, and looks for a window. */
const RELOAD_MS = 6000;

/** Tries again until it works, for what takes a moment. */
async function eventually(attempt) {
  for (const end = Date.now() + PATIENCE_MS; ; ) {
    try {
      return await attempt();
    } catch (error) {
      if (Date.now() > end) throw error;
      await new Promise((next) => setTimeout(next, 200));
    }
  }
}

await rm(DATA_DIR, { recursive: true, force: true });
const app = spawn(EXE, {
  env: {
    ...process.env,
    DATA_DIR,
    BROWSER_OPTIONS: `--headless=new --remote-debugging-port=${PORT} --enable-unsafe-swiftshader --use-gl=angle --use-angle=swiftshader`,
  },
});
const ended = once(app, 'exit');
try {
  const browser = await eventually(() => chromium.connectOverCDP(`http://127.0.0.1:${PORT}`));
  const page = await eventually(async () => {
    const found = browser.contexts()[0].pages().find((page) => page.url().startsWith('http://127.0.0.1'));
    assert(found, 'The window did not open');
    return found;
  });
  page.setDefaultTimeout(PATIENCE_MS);
  // Only the Windows app tells about updates.
  const health = await page.evaluate(() => fetch('/api/health').then((answer) => answer.json()));
  assert.equal(health.windowsApp, true);
  await page.getByRole('button', { name: /New design/ }).first().click();
  await page.locator('.ts-shapes').getByRole('button', { name: 'Box' }).click();
  await page.getByLabel('Design name').fill('From the app');
  await page.getByLabel('Design name').press('Enter');
  const saved = await eventually(async () => {
    const folder = join(DATA_DIR, 'workspaces');
    const [file] = await readdir(folder);
    const design = JSON.parse(await readFile(join(folder, file), 'utf8'));
    assert.equal(design.name, 'From the app');
    return design;
  });
  assert.equal(saved.features.length, 1);
  assert.match(await readFile(join(DATA_DIR, 'licences.txt'), 'utf8'), /Node\.js/);

  // Loading the page again is not closing it.
  await page.reload();
  await page.getByLabel('Design name').waitFor();
  await new Promise((next) => setTimeout(next, RELOAD_MS));
  assert.equal(app.exitCode, null);

  // Without a window, this browser would go on for ever.
  await page.close();
  const late = new Promise((_, reject) => setTimeout(() => reject(new Error('The app is still running')), PATIENCE_MS).unref());
  assert.deepEqual(await Promise.race([ended, late]), [0, null]);
  // Free to be moved, or replaced by a newer version.
  await rename(EXE, `${EXE}.moved`);
  await rename(`${EXE}.moved`, EXE);
  console.log('Knubbel.exe works');
} catch (error) {
  spawn('taskkill', ['/pid', String(app.pid), '/t', '/f'], { windowsHide: true });
  throw error;
}
process.exit(0);
