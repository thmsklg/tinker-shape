import { expect, test, type Page } from '@playwright/test';
import { click, features, field, startSketch } from './advanced';
import { HOME, NEW, nextFrame } from './app';

const row = (page: Page, name: RegExp) => page.getByRole('menuitemcheckbox', { name });
const openMenu = (page: Page) => page.getByRole('button', { name: 'View', exact: true }).click();

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', NEW).click();
});

test('the view menu changes how shapes are drawn, never the design, and is kept', async ({ page }) => {
  await page.getByRole('button', { name: 'Box', exact: true }).click();
  await expect(page.getByTestId('object-count')).toHaveText('1 object');
  const view = page.getByTestId('viewport');
  await nextFrame(page);
  const before = await view.screenshot();

  await openMenu(page);
  await expect(row(page, /^Shaded with edges/)).toBeChecked();
  for (const name of [/^X-ray/, /^Lines only/, /^Shaded$/]) {
    await row(page, name).click();
    await expect(row(page, name)).toBeChecked();
    await expect(row(page, /^Shaded with edges/)).not.toBeChecked();
  }
  await row(page, /^Lines only/).click();
  await row(page, /^Perspective/).click();
  await page.keyboard.press('Escape');
  await nextFrame(page);
  expect((await view.screenshot()).equals(before)).toBe(false);

  await page.getByRole('button', HOME).click();
  await page.reload();
  await page.getByRole('button', NEW).click();
  await openMenu(page);
  await expect(row(page, /^Lines only/)).toBeChecked();
  await expect(row(page, /^Perspective/)).not.toBeChecked();
  await page.keyboard.press('Escape');

  // The keys do the same, and the other press goes back.
  await page.keyboard.press('Shift+X');
  await page.keyboard.press('Shift+P');
  await openMenu(page);
  await expect(row(page, /^X-ray/)).toBeChecked();
  await expect(row(page, /^Perspective/)).toBeChecked();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+X');
  await openMenu(page);
  await expect(row(page, /^Shaded with edges/)).toBeChecked();
});

test('draw and extrude a sketch without perspective', async ({ page }) => {
  await page.keyboard.press('Shift+P');
  await page.getByRole('radio', { name: 'Advanced' }).click();
  await startSketch(page);
  await page.keyboard.press('g');
  await click(page, [-20, -10], [20, 10]);
  await page.keyboard.press('Shift+E');
  await expect(features(page)).toContainText('Extrude 1');
  await expect(field(page, 'Width')).toHaveValue('40');
  await expect(field(page, 'Depth')).toHaveValue('20');
});
