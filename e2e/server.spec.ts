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
  async function open(page: Page, about: object) {
    asked = [];
    await page.route('**/api/health', (route) => route.fulfill({ json: { app: 'tinker-shape', ...about } }));
    // The tests share one server, so what is chosen and made here stays here.
    let settings = '{}';
    await page.route('**/api/settings', (route) => {
      if (route.request().method() === 'PUT') settings = route.request().postData()!;
      return route.fulfill({ contentType: 'application/json', body: settings });
    });
    const designs = new Map<string, string>();
    await page.route(/\/api\/workspaces(\/|$)/, (route) => {
      const id = new URL(route.request().url()).pathname.split('/')[3];
      if (route.request().method() === 'PUT') designs.set(id, route.request().postData()!);
      if (!id) return route.fulfill({ contentType: 'application/json', body: `[${[...designs.values()]}]` });
      const body = designs.get(id);
      return body ? route.fulfill({ contentType: 'application/json', body }) : route.fulfill({ status: 404 });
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
  const offer = (page: Page) => page.getByRole('dialog').filter({ hasText: 'is out' });
  const start = (page: Page) => expect(page.getByRole('heading', { name: 'Your designs' })).toBeVisible();

  test('is offered once after each start, until the user has had enough of it', async ({ page }) => {
    await page.context().route('https://github.com/**', (route) => route.fulfill({ body: '' }));
    await open(page, { windowsApp: true });
    await expect(offer(page)).toContainText(`TinkerShape ${NEWER} is out`);
    await page.screenshot({ path: 'test-results/update.png' });
    const notes = page.waitForEvent('popup');
    await offer(page).getByRole('button', { name: 'What is new' }).click();
    await (await notes).close();
    await offer(page).getByRole('button', { name: 'Not now' }).click();

    // Not again while the app is open, but the settings have it.
    await page.getByRole('button', { name: 'New design' }).click();
    await page.getByRole('button', { name: 'All designs' }).click();
    await start(page);
    await expect(offer(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.screenshot({ path: 'test-results/update-settings.png' });
    await page.getByRole('button', { name: `Get ${NEWER}` }).click();
    await offer(page).getByRole('button', { name: 'Not now' }).click();

    await page.goto('/');
    await page.route('https://github.com/**', (route) => route.abort());
    const download = page.waitForRequest(`https://github.com/thmsklg/tinker-shape/releases/download/v${NEWER}/TinkerShape.exe`);
    await offer(page).getByRole('button', { name: 'Download' }).click();
    await download;

    await page.goto('/');
    await offer(page).getByLabel('Do not ask again for this version').check();
    await offer(page).getByRole('button', { name: 'Not now' }).click();
    await page.goto('/');
    await start(page);
    await page.waitForLoadState('networkidle');
    await expect(offer(page)).toHaveCount(0);

    // The next one is offered again.
    await choose(page, 'Preview');
    await page.goto('/');
    await expect(offer(page)).toContainText(PREVIEW);
  });

  test('is not asked for when the user does not want it', async ({ page }) => {
    await open(page, { windowsApp: true });
    await offer(page).getByRole('button', { name: 'Not now' }).click();
    await choose(page, 'Off');
    asked = [];
    await page.reload();
    await start(page);
    await page.waitForLoadState('networkidle');
    expect(asked).toEqual([]);
    await expect(offer(page)).toHaveCount(0);
  });

  test('is never asked for by a server', async ({ page }) => {
    await open(page, {});
    await page.waitForLoadState('networkidle');
    expect(asked).toEqual([]);
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByText('Tell me about updates')).toHaveCount(0);
  });
});
