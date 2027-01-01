import { expect, test } from '@playwright/test';
import { NEW } from './app';
import { click, dialog, features, field, startSketch, status, VIEW_HEIGHT } from './advanced';

const errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  await page.getByRole('button', NEW).click();
  await page.getByRole('radio', { name: 'Advanced' }).click();
});

test.afterEach(() => expect(errors).toEqual([]));

test('draw a plate with a hole, size it, and extrude it', async ({ page }) => {
  await startSketch(page);
  await page.keyboard.press('g');
  await click(page, [5, -20], [45, 10]);
  await page.keyboard.press('c');
  await click(page, [25, -5], [31, -5]);
  await expect(dialog(page)).toContainText('still open');

  // D, a line, and a click beside it: the value can be typed straight away.
  await page.keyboard.press('d');
  await click(page, [35, -20], [35, -35]);
  const value = page.locator('.ts-value input');
  await expect(value).toHaveValue('40');
  await value.fill('50');
  await page.screenshot({ path: 'test-results/sketch.png' });
  await value.press('Enter');
  await expect(page.getByRole('button', { name: 'Length 50' })).toBeVisible();

  await page.keyboard.press('Shift+E');
  await expect(page.getByTestId('extrude-settings')).toBeVisible();
  await expect(field(page, 'Width')).toHaveValue('50');
  // It grew to the right: the side the line starts from, at 5, has not moved.
  await expect(field(page, 'X').first()).toHaveValue('30');
  await expect(field(page, 'Depth')).toHaveValue('30');
  await field(page, 'Extrude depth').fill('8');
  await field(page, 'Extrude depth').press('Enter');
  await expect(field(page, 'Height')).toHaveValue('8');
  await expect(features(page)).toContainText('Extrude8 mm');
  await expect(page.getByTestId('save-state')).toHaveAccessibleName('Saved');
  await page.screenshot({ path: 'test-results/extruded.png' });

  // Changing the sketch afterwards changes the part, also after a reload.
  await page.reload();
  await features(page).getByRole('button', { name: 'Sketch', exact: true }).click();
  await page.getByRole('button', { name: 'Length 50' }).click();
  await value.fill('60');
  await value.press('Enter');
  await dialog(page).getByRole('button', { name: 'Done' }).click();
  await page.getByTestId('parts').getByRole('button', { name: 'Extrude' }).click();
  await expect(field(page, 'Width')).toHaveValue('60');

  // Basic has the part, but nothing about how it was drawn.
  await page.getByRole('radio', { name: 'Basic' }).click();
  await expect(features(page).getByRole('button', { name: 'Sketch' })).toHaveCount(0);
  await expect(page.getByTestId('object-count')).toHaveText('1 object');
});

test('draw lines by keyboard and mouse, with constraints', async ({ page }) => {
  await startSketch(page);
  await click(page, [0, 0], [30, 2], [25, 20]);
  await expect(dialog(page)).toContainText('no closed outline');
  await click(page, [0, 0]);
  await expect(dialog(page)).not.toContainText('Cannot be extruded');

  await page.keyboard.press('Escape');
  await click(page, [15, 1]);
  await page.keyboard.press('h');
  await expect(page.getByTestId('rules')).toContainText('Horizontal');

  // A constraint that does not fit says what it needs, and one that repeats another is refused.
  await page.keyboard.press('t');
  await expect(status(page)).toContainText('Pick a line and a circle');
  await click(page, [15, 0]);
  await page.keyboard.press('h');
  await expect(status(page)).toContainText('settled by the other');

  await page.keyboard.press('Control+z');
  await expect(page.getByTestId('rules')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/triangle.png' });
});

test('drag a corner, and drop a loose end on another point', async ({ page }) => {
  const drag = async (from: [number, number], to: [number, number]) => {
    const box = (await page.getByTestId('viewport').boundingBox())!;
    const scale = box.height / VIEW_HEIGHT;
    const at = ([x, y]: [number, number]) => [box.x + box.width / 2 + x * scale, box.y + box.height / 2 - y * scale] as const;
    await page.mouse.move(...at(from), { steps: 3 });
    await page.mouse.down();
    await page.mouse.move(...at(to), { steps: 6 });
    await page.mouse.up();
  };
  await startSketch(page);
  await click(page, [5, 0], [35, 0], [35, 20], [8, 25]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toContainText('no closed outline');
  await drag([8, 25], [5, 0]);
  await expect(dialog(page)).not.toContainText('Cannot be extruded');

  await drag([35, 20], [45, 30]);
  await page.keyboard.press('Shift+E');
  // Its base stayed level and its side upright, so both grew with the corner.
  await expect(field(page, 'Width')).toHaveValue('40');
  await expect(field(page, 'Depth')).toHaveValue('30');
});

test('cut a sketch out of a box, and back', async ({ page }) => {
  await page.locator('.ts-tool-row').getByRole('button', { name: 'Box', exact: true }).click();
  await field(page, 'Height').fill('10');
  await field(page, 'Height').press('Enter');
  await startSketch(page);
  await page.keyboard.press('r');
  await click(page, [0, 0], [5, 4]);
  await page.keyboard.press('Shift+E');
  await page.getByRole('radio', { name: 'Remove' }).click();
  await expect(features(page)).toContainText('Difference');
  await expect(page.getByTestId('object-count')).toHaveText('1 object');
  await page.screenshot({ path: 'test-results/cut.png' });

  await page.getByRole('radio', { name: 'New' }).click();
  await expect(features(page)).not.toContainText('Difference');
  await expect(page.getByTestId('object-count')).toHaveText('2 objects');

  // The sketch cannot go while something is made from it.
  await dialog(page).getByRole('button', { name: 'Edit the sketch' }).click();
  await dialog(page).getByRole('button', { name: 'Delete this sketch' }).click();
  await expect(status(page)).toContainText('Delete that first');
});

test('round a corner, trim, and draw an outline once more around it', async ({ page }) => {
  await startSketch(page);
  await page.keyboard.press('g');
  await click(page, [-20, -10], [20, 10]);
  await page.keyboard.press('Shift+F');
  await click(page, [20, 10]);
  const value = page.locator('.ts-value input');
  await expect(value).toHaveValue('5');
  await value.fill('6');
  await value.press('Enter');
  await expect(page.getByRole('button', { name: 'Radius R6' })).toBeVisible();

  await page.keyboard.press('o');
  await click(page, [0, -10], [0, -15]);
  await expect(value).toHaveValue('5');
  await value.press('Escape');
  await expect(page.getByRole('button', { name: 'Offset 5' })).toBeVisible();
  await page.screenshot({ path: 'test-results/sketch-offset.png' });

  // A line across both outlines, and then only the piece between them taken away.
  await page.keyboard.press('l');
  await click(page, [-35, 0], [35, 0]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('m');
  await click(page, [22, 0]);
  await click(page, [-22, 0]);
  await click(page, [30, 0]);
  await click(page, [-30, 0]);
  await page.screenshot({ path: 'test-results/sketch-trim.png' });
  // What is left of it ends at the inner outline, and goes as a whole.
  await click(page, [0, 0]);
  await expect(dialog(page)).not.toContainText('Cannot be extruded');
  await page.keyboard.press('Shift+E');
  await expect(page.getByTestId('extrude-settings')).toBeVisible();
  await expect(field(page, 'Width')).toHaveValue('50');
});
