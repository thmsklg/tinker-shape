import { expect, type Page } from '@playwright/test';
import { nextFrame } from './app';

/** A new sketch is seen straight on, with this much of its plane from top to bottom (mm). */
export const VIEW_HEIGHT = 2 * 160 * Math.tan(Math.PI / 8);

export const dialog = (page: Page) => page.getByTestId('inspector');
export const features = (page: Page) => page.getByTestId('feature-list');
export const status = (page: Page) => page.getByRole('status');
export const field = (page: Page, name: string) => dialog(page).getByRole('textbox', { name, exact: true });

/** Clicks at places on the plane of the open sketch (mm). */
export async function click(page: Page, ...places: [number, number][]) {
  await nextFrame(page);
  const box = (await page.getByTestId('viewport').boundingBox())!;
  const scale = box.height / VIEW_HEIGHT;
  for (const [x, y] of places) {
    const at = [box.x + box.width / 2 + x * scale, box.y + box.height / 2 - y * scale] as const;
    await page.mouse.move(...at, { steps: 3 });
    await page.mouse.down();
    await page.mouse.up();
  }
}

export async function startSketch(page: Page) {
  await page.keyboard.press('Shift+S');
  // With parts in the way it first asks where; the same key again means the ground.
  const isAsking = (await status(page).textContent())?.includes('flat face');
  if (isAsking) await page.keyboard.press('Shift+S');
  await expect(page.getByTestId('sketch-settings')).toBeVisible();
}

/** Advanced keeps the ready-made shapes in a menu at the end of the toolbar. */
export async function addShape(page: Page, name: string) {
  await page.getByRole('button', { name: 'Shapes: add a ready-made one' }).click();
  await page.getByRole('menuitem', { name }).click();
}
