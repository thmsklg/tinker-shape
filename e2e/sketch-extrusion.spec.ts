import { expect, test, type Page } from '@playwright/test';
import { click } from './advanced';
import { NEW } from './app';

const errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  await page.getByRole('button', NEW).click();
});

test.afterEach(() => expect(errors).toEqual([]));

const count = (page: Page) => page.getByTestId('object-count');
const editor = (page: Page) => page.getByTestId('shape-sketch');

async function dropOnBox(page: Page) {
  await page.getByRole('button', { name: 'Box', exact: true }).click();
  await expect(page.getByTestId('viewport')).toHaveAttribute('aria-busy', 'false');
  await page.getByRole('button', { name: 'Sketch extrusion' }).dragTo(page.getByTestId('viewport'));
  await expect(editor(page)).toBeVisible();
}

const triangle: [number, number][] = [[-5, -5], [5, -5], [0, 5], [-5, -5]];

test('draw an outline on a shape and make a shape of it', async ({ page }) => {
  await dropOnBox(page);
  await expect(editor(page).getByRole('button', { name: 'Create' })).toBeDisabled();
  await click(page, ...triangle);
  await page.screenshot({ path: 'test-results/shape-sketch.png' });
  await editor(page).getByRole('button', { name: 'Create' }).click();
  await expect(editor(page)).toBeHidden();
  await expect(count(page)).toHaveText('2 objects');
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Sketch extrusion 1');
  await expect(page.getByRole('textbox', { name: 'Height', exact: true })).toHaveValue('20');
  await expect(page.getByTestId('viewport')).toHaveAttribute('aria-busy', 'false');
  await page.screenshot({ path: 'test-results/shape-sketch-made.png' });
});

test('cancel leaves only the shape that was drawn on', async ({ page }) => {
  await dropOnBox(page);
  await click(page, ...triangle);
  await editor(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(editor(page)).toBeHidden();
  await expect(count(page)).toHaveText('1 object');
});

test('undoing the start of the drawing closes the editor', async ({ page }) => {
  await dropOnBox(page);
  await page.keyboard.press('Control+z');
  await expect(editor(page)).toBeHidden();
  await expect(page.getByRole('button', { name: 'Ruler (M)' }).or(page.getByRole('button', { name: /^Ruler/ }))).toBeVisible();
});
