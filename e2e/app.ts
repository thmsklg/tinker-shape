import type { Download, Page } from '@playwright/test';

/** Buttons that more than one test file uses. */
export const NEW = { name: 'New design' };
export const HOME = { name: 'All designs' };

/** Handles in the 3D view move with the next frame, so wait for it before using their position. */
export const nextFrame = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );

export async function exportAs(page: Page, format: string): Promise<Download> {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByRole('menuitem', { name: format }).click();
  return download;
}
