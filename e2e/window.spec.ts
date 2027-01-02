import { expect, test, type Page } from '@playwright/test';
import { HOME, NEW } from './app';

const errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  await page.getByRole('button', NEW).click();
});

test.afterEach(() => expect(errors).toEqual([]));

const advanced = (page: Page) => page.getByRole('radio', { name: 'Advanced' }).click();
const saved = (page: Page) => expect(page.getByTestId('save-state')).toHaveAccessibleName('Saved');
const tool = (page: Page, name: string) => page.locator('.ts-toolbar').getByRole('button', { name, exact: true });
const names = (page: Page) =>
  page.locator('.ts-toolbar > .ts-tools').first().getByRole('button').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')!.split(/:| \(/)[0]));

test('the design name is a heading that is changed in place, and the title bar follows it', async ({ page }) => {
  const name = page.getByLabel('Design name');
  const first = await name.inputValue();
  await expect(page).toHaveTitle(`${first} – TinkerShape`);

  // A click sets the text cursor and selects nothing, so typing adds to the name.
  await name.click();
  await expect(name).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await page.keyboard.press('End');
  await page.keyboard.type(' two');
  await page.keyboard.press('Enter');
  await expect(page).toHaveTitle(`${first} two – TinkerShape`);

  await name.fill('Something else');
  await page.keyboard.press('Escape');
  await expect(name).toHaveValue(`${first} two`);
  await name.fill('  ');
  await page.keyboard.press('Enter');
  await expect(name).toHaveValue(`${first} two`);

  await page.getByRole('button', HOME).click();
  await expect(page).toHaveTitle('TinkerShape');
});

test('the app starts compact, and another style that was chosen stays', async ({ page }) => {
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-ui-size', 'compact');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Style' }).or(page.getByRole('dialog').getByRole('button', { name: 'Compact' })).first().click();
  await page.getByRole('option', { name: /Panels/ }).click();
  await expect(html).toHaveAttribute('data-ui-window', 'panels');
  await page.waitForTimeout(300);
  await page.reload();
  await expect(html).toHaveAttribute('data-ui-window', 'panels');
});

test('arrange the toolbar: drag, hide, bring back, and find it like that again', async ({ page }) => {
  await advanced(page);
  await expect.poll(() => names(page)).toEqual(['Sketch on a face or plane', 'Extrude', 'Revolve', 'Sweep', 'Loft']);
  await tool(page, 'Loft: go from one sketch to the next').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Hide Loft' }).click();
  await expect.poll(() => names(page)).toEqual(['Sketch on a face or plane', 'Extrude', 'Revolve', 'Sweep']);

  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Arrange the toolbar' }).click();
  await tool(page, 'Sweep').dragTo(tool(page, 'Extrude'), { targetPosition: { x: 3, y: 10 } });
  await expect.poll(() => names(page)).toEqual(['Sketch on a face or plane', 'Sweep', 'Extrude', 'Revolve']);
  const hidden = page.getByRole('group', { name: 'Hidden tools' });
  await tool(page, 'Revolve').dragTo(hidden);
  await expect(hidden.locator('.ts-loose')).toHaveCount(2);
  // A tool is arranged here, not used.
  await tool(page, 'Sweep').click();
  await page.getByRole('menuitem', { name: 'Move left' }).click();
  await expect.poll(() => names(page)).toEqual(['Sweep', 'Sketch on a face or plane', 'Extrude']);
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(hidden).toBeHidden();
  await saved(page);
  await page.reload();
  await expect.poll(() => names(page)).toEqual(['Sweep', 'Sketch on a face or plane', 'Extrude']);

  await tool(page, 'Shapes: add a ready-made one').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Arrange the toolbar' }).click();
  await hidden.getByRole('button', { name: 'Loft' }).click();
  await expect(page.locator('.ts-toolbar > .ts-tools').last().getByRole('button', { name: 'Loft' })).toBeVisible();
  await page.screenshot({ path: 'test-results/arranging.png' });
  await page.getByRole('button', { name: 'Reset' }).click();
  await page.keyboard.press('Escape');
  await expect.poll(() => names(page)).toHaveLength(5);
});

test('the variable table has types and descriptions, and is kept with the design', async ({ page }) => {
  await advanced(page);
  await page.getByRole('button', { name: 'Variable table' }).click();
  const fill = async (name: string, text: string) => {
    await page.getByRole('textbox', { name, exact: true }).fill(text);
    await page.keyboard.press('Enter');
  };
  await fill('New variable', 'tilt');
  await fill('Value of tilt', '90 / 4');
  await page.getByRole('button', { name: 'Type of tilt' }).click();
  await page.getByRole('option', { name: 'Angle' }).click();
  await expect(page.getByTestId('variables')).toContainText('= 22.5°');
  await fill('Description of tilt', 'How far the lid opens');
  await fill('New variable', 'tilt');
  await expect(page.getByRole('status')).toContainText('already');
  await saved(page);
  await page.reload();
  await expect(page.getByLabel('Description of tilt')).toHaveValue('How far the lid opens');
  await page.getByRole('radio', { name: 'Basic' }).click();
  await expect(page.getByTestId('variables')).toBeHidden();
});

test('the properties can be put away, and stay away', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', NEW).click();
  const panel = page.getByRole('complementary', { name: 'Properties' });
  await page.getByRole('button', { name: 'Properties', exact: true }).click();
  await expect(panel).toBeHidden();
  await page.reload();
  await expect(page.getByTestId('viewport')).toBeVisible();
  await expect(panel).toBeHidden();
  await page.getByRole('button', { name: 'Properties', exact: true }).click();
  await expect(panel).toBeVisible();
});
