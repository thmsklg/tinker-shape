import { readdir, readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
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
