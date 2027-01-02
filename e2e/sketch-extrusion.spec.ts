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

test('Enter makes the shape in Basic and in Advanced', async ({ page }) => {
  for (const [look, objects] of [['Basic', 2], ['Advanced', 4]] as const) {
    await page.getByRole('radio', { name: 'Basic' }).click();
    await dropOnBox(page);
    await page.getByRole('radio', { name: look }).click();
    await click(page, ...triangle);
    await expect(editor(page).getByRole('button', { name: 'Create' })).toBeEnabled();
    await page.keyboard.press('Enter');
    await expect(editor(page)).toBeHidden();
    await expect(count(page)).toHaveText(`${objects} objects`);
  }
});

test('an unfinished drawing is never saved, a finished one is', async ({ page }) => {
  const sketches = page.locator('.ts-feature', { hasText: 'Sketch 1' });
  const saved = () => expect(page.getByTestId('save-state')).toHaveAccessibleName('Saved');
  await dropOnBox(page);
  await click(page, ...triangle);
  await expect(editor(page).getByRole('button', { name: 'Create' })).toBeEnabled();
  await saved();
  await page.reload();
  await expect(count(page)).toHaveText('1 object');
  await page.getByRole('radio', { name: 'Advanced' }).click();
  await expect(page.locator('.ts-feature', { hasText: 'Box' }).first()).toBeVisible();
  await expect(sketches).toHaveCount(0);

  await page.getByRole('radio', { name: 'Basic' }).click();
  await page.getByRole('button', { name: 'Sketch extrusion' }).dragTo(page.getByTestId('viewport'));
  await expect(editor(page)).toBeVisible();
  await click(page, ...triangle);
  await editor(page).getByRole('button', { name: 'Create' }).click();
  await expect(count(page)).toHaveText('2 objects');
  await saved();
  await page.reload();
  await expect(count(page)).toHaveText('2 objects');
});

test('a drawing that is kept as a sketch in Advanced is saved', async ({ page }) => {
  await dropOnBox(page);
  await click(page, ...triangle);
  await page.getByRole('radio', { name: 'Advanced' }).click();
  await expect(page.getByTestId('save-state')).toHaveAccessibleName('Saved');
  // Opening it from the list makes it an ordinary sketch.
  await page.locator('.ts-feature', { hasText: 'Sketch 1' }).click();
  await expect(editor(page)).toBeHidden();
  await expect(page.getByTestId('save-state')).toHaveAccessibleName('Saved');
  await page.reload();
  await expect(page.locator('.ts-feature', { hasText: 'Sketch 1' })).toHaveCount(1);
});

test('Esc ends the line, then leaves, and Undo brings nothing hidden back', async ({ page }) => {
  await dropOnBox(page);
  await click(page, [-5, -5], [5, -5]);
  await page.keyboard.press('Escape');
  await expect(editor(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(editor(page)).toBeHidden();
  await expect(count(page)).toHaveText('1 object');
  await page.keyboard.press('Control+z');
  await expect(count(page)).toHaveText('0 objects');
  await page.keyboard.press('Control+y');
  await page.getByRole('radio', { name: 'Advanced' }).click();
  await expect(page.locator('.ts-feature', { hasText: 'Box' }).first()).toBeVisible();
  await expect(page.locator('.ts-feature', { hasText: 'Sketch 1' })).toHaveCount(0);
});

test('Esc closes the list of grid sizes without leaving the drawing', async ({ page }) => {
  await dropOnBox(page);
  await editor(page).getByRole('button', { name: /Grid of the sketch/ }).click();
  await page.keyboard.press('Escape');
  await expect(editor(page)).toBeVisible();
});

test('leaving for all designs in the middle of drawing keeps nothing of it', async ({ page }) => {
  await dropOnBox(page);
  await click(page, ...triangle);
  await page.getByRole('button', { name: 'All designs' }).click();
  await page.getByRole('button', { name: 'Open Untitled design' }).click();
  await expect(count(page)).toHaveText('1 object');
  await expect(editor(page)).toBeHidden();
  await page.getByRole('radio', { name: 'Advanced' }).click();
  await expect(page.locator('.ts-feature', { hasText: 'Box' }).first()).toBeVisible();
  await expect(page.locator('.ts-feature', { hasText: 'Sketch 1' })).toHaveCount(0);
});
