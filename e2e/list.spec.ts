import { expect, test, type Page } from '@playwright/test';
import { addShape, click, features, startSketch } from './advanced';
import { NEW, nextFrame } from './app';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', NEW).click();
  await page.getByRole('radio', { name: 'Advanced' }).click();
});

const plane = (page: Page, name: string) => page.getByTestId('default-geometry').getByRole('button', { name, exact: true });
const names = (page: Page, list: string) => page.getByTestId(list).locator('.ts-feature b').allTextContents();

test('pick a plane in the view or in the list, and sketch on it without being asked', async ({ page }) => {
  await addShape(page, 'Box');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+1');
  await nextFrame(page);

  // Seen from the front, the left edge of the front plane is as far out as the plane is large.
  const box = (await page.getByTestId('viewport').boundingBox())!;
  const middle = [box.x + box.width / 2, box.y + box.height / 2];
  const front = plane(page, 'Front');
  let edge = 0;
  for (let x = 60; x < box.width / 2 && !edge; x += 4) {
    await page.mouse.move(middle[0] - x, middle[1] - 30);
    await nextFrame(page);
    if (await front.evaluate((row) => row.classList.contains('ts-hovered'))) edge = x;
  }
  expect(edge).toBeGreaterThan(0);
  await page.mouse.click(middle[0] - edge, middle[1] - 30);
  await expect(front).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(front).toHaveAttribute('aria-pressed', 'false');

  await front.click();
  await startSketch(page);
  await page.keyboard.press('g');
  await click(page, [20, 20], [40, 40]);
  await expect(features(page)).toContainText('Sketch 1');
});

test('narrow the list down by name or type', async ({ page }) => {
  await addShape(page, 'Box');
  await addShape(page, 'Cone');
  const filter = page.getByRole('textbox', { name: 'Filter by name or type' });
  await filter.fill('CON');
  await expect.poll(() => names(page, 'feature-list')).toEqual(['Cone']);
  await expect.poll(() => names(page, 'parts')).toEqual(['Cone']);
  await filter.fill('plane');
  await expect.poll(() => names(page, 'feature-list')).toEqual(['Top', 'Front', 'Right']);
  await filter.press('Escape');
  await expect.poll(() => names(page, 'parts')).toEqual(['Box', 'Cone']);
});

test('hide a part without changing the design', async ({ page }) => {
  await addShape(page, 'Box');
  const show = page.getByRole('button', { name: 'Show Box' });
  await page.keyboard.press('y');
  await expect(show).toBeVisible();
  // It cannot be selected with the rest, and is still in the design.
  await page.keyboard.press('Control+a');
  await expect(page.getByTestId('inspector')).toBeHidden();
  await expect(page.getByTestId('parts')).toContainText('Box');
  // Basic has no list to bring it back with, so it shows everything.
  await page.getByRole('radio', { name: 'Basic' }).click();
  await page.keyboard.press('Control+a');
  await expect(page.getByTestId('inspector')).toContainText('Width');
  await page.getByRole('radio', { name: 'Advanced' }).click();
  await show.click();
  await expect(show).toHaveCount(0);

  await page.keyboard.press('p');
  await expect(page.getByRole('button', { name: 'Show Front' })).toBeVisible();
  await page.keyboard.press('p');
  await expect(page.getByRole('button', { name: 'Show Front' })).toHaveCount(0);
});

test('the keys Onshape has: turn, look straight, hide sketches, isolate and Enter', async ({ page }) => {
  const side = () => page.locator('.ts-cube').getAttribute('style');
  await addShape(page, 'Box');
  await addShape(page, 'Cone');
  // The arrow keys turn the view, also with a part selected.
  const x = page.getByRole('textbox', { name: 'X', exact: true }).first();
  const place = await x.inputValue();
  const before = await side();
  await page.keyboard.press('ArrowRight');
  await expect.poll(side).not.toBe(before);
  await expect(x).toHaveValue(place);

  await page.keyboard.press('Shift+I');
  await expect(page.getByRole('button', { name: 'Show Box' })).toBeVisible();
  await page.keyboard.press('Shift+Y');
  await expect(page.getByRole('button', { name: 'Show Box' })).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('inspector')).toBeHidden();
  // Enter still presses what was reached with Tab.
  await page.getByTestId('parts').getByRole('button', { name: 'Box', exact: true }).focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Show Box' })).toBeVisible();
  await page.keyboard.press('Shift+Y');

  await plane(page, 'Right').click();
  await page.keyboard.press('n');
  await nextFrame(page);
  const right = await side();
  await page.keyboard.press('n');
  await expect.poll(side).not.toBe(right);

  await startSketch(page);
  await page.keyboard.press('g');
  await click(page, [20, 20], [40, 40]);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('sketch-settings')).toBeHidden();
  await page.keyboard.press('Shift+H');
  await expect(page.getByRole('button', { name: 'Show Sketch 1' })).toBeVisible();
  await page.keyboard.press('Shift+H');
  await expect(page.getByRole('button', { name: 'Show Sketch 1' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Roll back bar' }).focus();
  await page.keyboard.press('ArrowUp');
  await expect(features(page).locator('.ts-later')).toHaveCount(1);
  await page.keyboard.press('ArrowUp');
  await expect(features(page).locator('.ts-later')).toHaveCount(2);
});

test('the grid can be brought back in Advanced, and stays', async ({ page }) => {
  const view = page.getByTestId('viewport');
  const plain = await view.screenshot();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('switch', { name: 'Grid in Advanced' }).click();
  await page.getByRole('button', { name: 'Close' }).last().click();
  await nextFrame(page);
  expect((await view.screenshot()).equals(plain)).toBe(false);
  await page.waitForTimeout(300);
  await page.reload();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('switch', { name: 'Grid in Advanced' })).toBeChecked();
});
