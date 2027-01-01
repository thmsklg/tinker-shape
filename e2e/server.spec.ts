import { readdir, readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { HOME, NEW } from './app';

const DATA = 'node_modules/.cache/e2e-data';

test('the server keeps designs and settings in files', async ({ page, browser, baseURL }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  await page.getByRole('button', NEW).click();
  // Without a password, as in the Windows app, nothing of the login is there.
  await expect(page.getByTestId('object-count')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Logged in' })).toHaveCount(0);
  await page.locator('.ts-shapes').getByRole('button', { name: 'Box' }).click();
  await page.getByLabel('Design name').fill('On disk');
  await page.getByLabel('Snap grid').click();
  await page.getByRole('option', { name: '5 mm', exact: true }).click();
  await expect(page.getByTestId('save-state')).toHaveAccessibleName('Saved');

  const [file] = await readdir(`${DATA}/workspaces`);
  const saved = JSON.parse(await readFile(`${DATA}/workspaces/${file}`, 'utf8'));
  expect([saved.format, saved.name, saved.features.length]).toEqual(['tinker-shape', 'On disk', 1]);
  await expect
    .poll(async () => JSON.parse(await readFile(`${DATA}/settings.json`, 'utf8')).snap)
    .toBe(5);

  // A fresh browser with empty storage sees the same things.
  const other = await (await browser.newContext({ baseURL })).newPage();
  await other.goto('/');
  await expect(other.getByRole('img', { name: 'Preview of On disk' })).toBeVisible();
  await other.getByRole('button', { name: 'Open On disk' }).click();
  await expect(other.getByTestId('object-count')).toHaveText('1 object');
  await expect(other.getByLabel('Snap grid')).toHaveText('5 mm');

  await other.getByRole('button', HOME).click();
  await other.getByRole('button', { name: 'Delete On disk' }).click();
  await other.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(other.getByRole('listitem')).toHaveCount(0);
  expect(await readdir(`${DATA}/workspaces`)).toEqual([]);
  await other.context().close();
  expect(errors).toEqual([]);
});

test('the server refuses requests that could do harm', async ({ request }) => {
  const workspace = { format: 'tinker-shape', id: 'abc' };
  const put = (path: string, data: string, type = 'application/json') =>
    request.put(path, { data, headers: { 'Content-Type': type } });

  // A form on another website can only send types like this one.
  expect((await put('/api/workspaces/abc', JSON.stringify(workspace), 'text/plain')).status()).toBe(415);
  expect((await put('/api/workspaces/other', JSON.stringify(workspace))).status()).toBe(400);
  expect((await put('/api/workspaces/abc', '{')).status()).toBe(400);
  expect((await request.get('/api/workspaces/..%2Fsettings')).status()).toBe(404);
  expect((await request.get('/..%2Fpackage.json')).status()).toBe(404);
  expect((await request.get('/%E0%A4%A')).status()).toBe(400);
});

test.describe('a newer version', () => {
  const NEWER = '2027.0102.0';
  const PREVIEW = '2027.0103.0';
  let asked: string[];

  /** The server as TinkerShape.exe describes itself, and GitHub with two newer versions. */
  async function start(page: Page, about: object) {
    asked = [];
    await page.route('**/api/health', (route) => route.fulfill({ json: { app: 'tinker-shape', ...about } }));
    // The tests share one server, so the choice made here stays here.
    let settings = '{}';
    await page.route('**/api/settings', (route) => {
      if (route.request().method() === 'PUT') settings = route.request().postData()!;
      return route.fulfill({ contentType: 'application/json', body: settings });
    });
    await page.route('https://api.github.com/**', (route) => {
      const url = route.request().url();
      asked.push(url);
      const stable = { tag_name: `v${NEWER}` };
      return route.fulfill({ json: url.endsWith('/latest') ? stable : [{ tag_name: `v${PREVIEW}` }, stable] });
    });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Your designs' })).toBeVisible();
  }
  const choose = async (page: Page, name: string) => {
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('radio', { name, exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  };
  const notice = (page: Page) => page.getByText(/^TinkerShape .* is out/);

  test('is shown in the Windows app, until it is skipped', async ({ page }) => {
    await start(page, { windowsApp: true });
    await expect(notice(page)).toContainText(NEWER);
    await page.screenshot({ path: 'test-results/update.png' });
    const download = page.waitForRequest(`https://github.com/thmsklg/tinker-shape/releases/download/v${NEWER}/TinkerShape.exe`);
    await page.route('https://github.com/**', (route) => route.abort());
    await page.getByRole('button', { name: 'Download', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Download' }).click();
    await download;

    await page.goto('/');
    await page.getByRole('button', { name: 'Skip' }).click();
    await expect(notice(page)).toHaveCount(0);
    await choose(page, 'Preview');
    await expect(notice(page)).toContainText(PREVIEW);
  });

  test('is not asked for when the user does not want it', async ({ page }) => {
    await start(page, { windowsApp: true });
    await choose(page, 'Off');
    await expect(notice(page)).toHaveCount(0);
    asked = [];
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Your designs' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(asked).toEqual([]);
  });

  test('is never asked for by a server', async ({ page }) => {
    await start(page, {});
    await page.waitForLoadState('networkidle');
    expect(asked).toEqual([]);
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByText('Tell me about updates')).toHaveCount(0);
  });
});
