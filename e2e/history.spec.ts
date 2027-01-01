import { expect, test, type Page } from '@playwright/test';
import { click, dialog, features, field, startSketch, status } from './advanced';
import { NEW } from './app';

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

/** Its name is followed by its main number, if it has one. */
const row = (page: Page, name: string) => features(page).getByRole('button', { name: new RegExp(`^${name}( \\d.*)?$`) });
const choose = async (page: Page, name: string, item: string) => {
  await row(page, name).click({ button: 'right' });
  await page.getByRole('menuitem', { name: item }).click();
};
const fill = async (page: Page, name: string, text: string) => {
  const input = page.getByRole('textbox', { name, exact: true });
  await input.fill(text);
  await input.press('Enter');
};
const steps = (page: Page) => features(page).locator('.ts-feature b').allTextContents();

test('roll a design back, change it there, and roll it forward', async ({ page }) => {
  await page.getByRole('button', { name: 'Box', exact: true }).click();
  await page.getByRole('button', { name: 'Cylinder', exact: true }).click();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+g');
  await expect(row(page, 'Group')).toBeVisible();

  await choose(page, 'Group', 'Roll back to before this');
  await expect(page.getByTestId('parts').getByRole('button')).toHaveCount(2);
  await row(page, 'Box').click();
  await fill(page, 'Width', '60');
  await page.screenshot({ path: 'test-results/rolled-back.png' });
  // The group needs the box, so that cannot go.
  await page.keyboard.press('Delete');
  await expect(status(page)).toContainText('Group needs it');

  // What is saved has all the steps.
  await expect(page.getByTestId('save-state')).toHaveAccessibleName('Saved');
  await page.reload();
  await row(page, 'Group').click();
  await expect.poll(async () => Number(await field(page, 'Width').inputValue())).toBeGreaterThanOrEqual(60);
});

test('drag steps and the bar in the list', async ({ page }) => {
  await page.getByRole('button', { name: 'Box', exact: true }).click();
  await page.getByRole('button', { name: 'Cone', exact: true }).click();
  await page.keyboard.press('Escape');
  await row(page, 'Cone').dragTo(row(page, 'Box'), { targetPosition: { x: 40, y: 3 } });
  await expect.poll(() => steps(page)).toEqual(['Top plane', 'Front plane', 'Right plane', 'Cone', 'Box']);
  const bar = page.getByRole('button', { name: 'Roll back bar' });
  await bar.dragTo(row(page, 'Box'), { targetPosition: { x: 40, y: 3 } });
  await expect(page.getByTestId('parts').getByRole('button')).toHaveCount(1);
  await bar.click();
  await expect(page.getByTestId('parts').getByRole('button')).toHaveCount(2);

  await startSketch(page);
  await page.keyboard.press('g');
  await click(page, [50, 0], [60, 10]);
  await page.keyboard.press('Shift+E');
  await expect(page.getByTestId('extrude-settings')).toBeVisible();
  await row(page, 'Extrude').click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Move up' })).toHaveClass(/off/);
});

test('sizes that follow a variable, also in a sketch', async ({ page }) => {
  await page.getByRole('button', { name: 'Variable table' }).click();
  await fill(page, 'New variable', 'w');
  await fill(page, 'Value of w', '30');
  await page.getByRole('button', { name: 'Box', exact: true }).click();
  await fill(page, 'Width', 'w * 2');
  await expect(field(page, 'Width')).toHaveValue('w * 2');
  await fill(page, 'Depth', 'nonsense');
  await expect(status(page)).toContainText('no variable called nonsense');
  await expect(field(page, 'Depth')).toHaveValue('20');
  await page.keyboard.press('Escape');

  await startSketch(page);
  await page.keyboard.press('g');
  await click(page, [40, 0], [60, 10]);
  await page.keyboard.press('d');
  await click(page, [50, 0], [50, -8]);
  const value = page.locator('.ts-value input');
  await value.fill('w');
  await value.press('Enter');
  await expect(page.getByRole('button', { name: 'Length 30' })).toBeVisible();
  await page.keyboard.press('Shift+E');
  await expect(page.getByTestId('extrude-settings')).toBeVisible();
  await fill(page, 'Extrude depth', 'w / 3');
  await expect(features(page)).toContainText('10 mm');

  await fill(page, 'Value of w', '45');
  await expect(features(page)).toContainText('15 mm');
  await expect(field(page, 'Width')).toHaveValue('45');
  await page.screenshot({ path: 'test-results/variables.png' });
  await page.getByRole('button', { name: 'Delete w' }).click();
  await expect(status(page)).toContainText('uses it');
  await page.getByRole('radio', { name: 'Basic' }).click();
  await page.keyboard.press('Control+z');
  await expect(dialog(page)).toBeVisible();
});
