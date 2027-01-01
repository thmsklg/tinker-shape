import { expect, test, type Page } from '@playwright/test';
import { NEW } from './app';

const login = (page: Page) => page.locator('.ts-login');

async function enter(page: Page, password: string) {
  await page.getByLabel('Password').fill(password);
  await page.keyboard.press('Enter');
}

test('a server with a password shows nothing without it, and loses nothing when the login runs out', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByLabel('Password')).toBeFocused();
  // The start page is behind it, where neither the pointer nor Tab gets to it.
  await expect(page.locator('#root')).toHaveJSProperty('inert', true);
  const isCovered = () => page.getByRole('button', NEW).evaluate((button) => {
    const { x, y } = button.getBoundingClientRect();
    return !!document.elementFromPoint(x + 2, y + 2)?.closest('.ts-login');
  });
  expect(await isCovered()).toBe(true);
  await enter(page, 'wrong');
  await expect(login(page)).toContainText('That is not the password.');
  await enter(page, 'only for tests');
  await expect(login(page)).toHaveCount(0);

  await page.getByRole('button', NEW).click();
  await page.locator('.ts-shapes').getByRole('button', { name: 'Box', exact: true }).click();
  await expect(page.getByTestId('save-state')).toHaveAccessibleName('Saved');

  // The login runs out while the design is open: the change waits for the password and is then saved.
  await page.context().clearCookies();
  await page.getByLabel('Design name').fill('Kept');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Password')).toBeFocused();
  // Keys must not reach the design behind, even with the field not in use.
  await page.mouse.click(5, 5);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await page.screenshot({ path: 'test-results/login.png' });
  await enter(page, 'only for tests');
  await expect(page.getByTestId('save-state')).toHaveAccessibleName('Saved');
  await expect(page.getByTestId('object-count')).toHaveText('1 object');
  await page.reload();
  await expect(page.getByLabel('Design name')).toHaveValue('Kept');

  await page.getByRole('button', { name: 'Logged in' }).click();
  await page.getByRole('menuitem', { name: 'Log out' }).click();
  await expect(page.getByLabel('Password')).toBeVisible();
  expect(errors).toEqual([]);
});
