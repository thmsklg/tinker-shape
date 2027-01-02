import { expect, test, type Page } from '@playwright/test';
import { addShape, click, dialog, features, field, startSketch } from './advanced';
import { NEW, nextFrame } from './app';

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

const tool = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/${name}.png` });
const sizes = async (page: Page, ...expected: string[]) => {
  for (const [i, name] of ['Width', 'Depth', 'Height'].entries()) await expect(field(page, name)).toHaveValue(expected[i]);
};

/** Clicks the middle of the view, from above, where a new shape is. */
async function clickMiddle(page: Page, [x, y] = [0, 0]) {
  await nextFrame(page);
  const box = (await page.getByTestId('viewport').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2 + x, box.y + box.height / 2 + y, { steps: 3 });
  // A shape comes from the worker a moment after it is in the list; only then it has faces.
  await expect(async () => {
    await page.mouse.move(box.x + box.width / 2 + x + 1, box.y + box.height / 2 + y);
    await page.mouse.move(box.x + box.width / 2 + x, box.y + box.height / 2 + y);
    await expect(page.locator('[data-testid=viewport] canvas').first()).toHaveCSS('cursor', 'pointer', { timeout: 200 });
  }).toPass();
  await page.mouse.down();
  await page.mouse.up();
}

async function addBox(page: Page) {
  await addShape(page, 'Box');
  await expect(field(page, 'Width')).toHaveValue('20');
  // Until it is drawn, a click would go through to the planes behind it.
  await expect(page.getByTestId('viewport')).toHaveAttribute('aria-busy', 'false');
}

test('turn a sketch around a line', async ({ page }) => {
  await page.getByTestId('default-geometry').getByRole('button', { name: 'Front', exact: true }).click();
  await startSketch(page);
  await page.keyboard.press('g');
  await click(page, [10, 0], [20, 6]);
  await page.keyboard.press('Shift+W');
  await expect(page.getByTestId('revolve-settings')).toBeVisible();
  await sizes(page, '40', '6', '40');
  await field(page, 'Revolve angle').fill('180');
  await field(page, 'Revolve angle').press('Enter');
  await expect(features(page)).toContainText('180°');
  await expect(page.locator('.ts-problem')).toHaveCount(0);
  await shot(page, 'revolve');
});

test('lead a sketch along another, and go from one to the next', async ({ page }) => {
  await startSketch(page);
  await page.keyboard.press('c');
  await click(page, [0, 0], [4, 0]);
  await tool(page, 'Done').click();
  await page.getByTestId('default-geometry').getByRole('button', { name: 'Front', exact: true }).click();
  await startSketch(page);
  await click(page, [0, 0], [0, 30], [25, 30]);
  await tool(page, 'Done').click();
  await tool(page, /^Sweep: /).click();
  await expect(page.getByTestId('sweep-settings')).toBeVisible();
  await expect(field(page, 'Width')).toHaveValue('29');
  await expect(field(page, 'Height')).toHaveValue('34');
  await shot(page, 'sweep');
});

test('draw on a face, cut from it, and change the part below', async ({ page }) => {
  await addBox(page);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+S');
  await expect(page.getByRole('status')).toContainText('flat face');
  await page.keyboard.press('Shift+5');
  await clickMiddle(page);
  await expect(page.getByTestId('sketch-settings')).toBeVisible();
  await page.keyboard.press('c');
  await click(page, [0, 0], [5, 0]);
  await page.keyboard.press('Shift+E');
  await expect(page.getByTestId('extrude-settings')).toBeVisible();
  await expect(field(page, 'Z')).toHaveCount(2);
  await expect(field(page, 'Z').first()).toHaveValue('30');

  // Made higher, the box takes what was drawn on it along.
  await features(page).getByRole('button', { name: 'Box' }).click();
  await field(page, 'Height').fill('40');
  await field(page, 'Height').press('Enter');
  await features(page).getByRole('button', { name: 'Extrude' }).click();
  await expect(field(page, 'Z').first()).toHaveValue('40');
  await page.getByRole('radio', { name: 'Remove' }).click();
  await expect(features(page)).toContainText('Difference');
  await expect(page.locator('.ts-problem')).toHaveCount(0);
  await shot(page, 'on-face');
});

test('hollow a part out and tilt its sides', async ({ page }) => {
  await addBox(page);
  await page.keyboard.press('Shift+5');
  await tool(page, /^Shell: /).click();
  await clickMiddle(page);
  await expect(dialog(page)).toContainText('Open at 1 face');
  await shot(page, 'shell-picking');
  await tool(page, 'Hollow out').click();
  await expect(features(page)).toContainText('2 mm');
  await field(page, 'Wall thickness').fill('30');
  await field(page, 'Wall thickness').press('Enter');
  await expect(dialog(page)).toContainText('Not applied: there is no room for walls of 30 mm');
  await field(page, 'Wall thickness').fill('3');
  await field(page, 'Wall thickness').press('Enter');
  await expect(page.locator('.ts-problem')).toHaveCount(0);

  // The bottom keeps its size, seen from a corner three sides can be picked.
  await page.keyboard.press('Shift+6');
  await tool(page, /^Draft: /).click();
  await clickMiddle(page);
  await expect(dialog(page)).toContainText('Now click the faces to tilt');
  await page.keyboard.press('Shift+1');
  await clickMiddle(page);
  await expect(dialog(page)).toContainText('1 face to tilt');
  await tool(page, 'Tilt').click();
  await expect(features(page)).toContainText('5°');
  await page.keyboard.press('Shift+7');
  await expect(page.locator('.ts-problem')).toHaveCount(0);
  await shot(page, 'shell-draft');
});

test('repeat a part in rows and around an axis', async ({ page }) => {
  await addBox(page);
  await tool(page, /^Pattern: /).click();
  await page.getByRole('menuitem', { name: 'Linear pattern' }).click();
  await sizes(page, '70', '20', '20');
  await field(page, 'First count').fill('4');
  await field(page, 'First count').press('Enter');
  await expect(field(page, 'Width')).toHaveValue('95');
  await page.getByRole('switch', { name: 'Also in a second direction' }).click();
  await sizes(page, '95', '45', '20');
  await expect(features(page)).toContainText('Linear pattern');
  await shot(page, 'pattern');
  await page.keyboard.press('Control+z');
  await expect(field(page, 'Depth')).toHaveValue('20');
});

test('use edges of a part in a sketch, which then follow it', async ({ page }) => {
  await addBox(page);
  await page.keyboard.press('Escape');
  await startSketch(page);
  await page.keyboard.press('u');
  // Seen from above, the upper edges of the box are nearer and so look further out.
  await expect(async () => {
    await click(page, [0, 0]);
    await click(page, [11.4, 0]);
    await expect(page.getByTestId('sketch-settings')).not.toContainText('Choose a tool', { timeout: 300 });
  }).toPass();
  await click(page, [0, 11.4], [-11.4, 0], [0, -11.4]);
  await expect(page.getByTestId('sketch-settings')).toContainText('Every size and place is settled');
  await shot(page, 'used-edges');
  await page.keyboard.press('Shift+E');
  await expect(page.getByTestId('extrude-settings')).toBeVisible();
  await sizes(page, '20', '20', '20');
  await features(page).getByRole('button', { name: 'Box' }).click();
  await field(page, 'Width').fill('50');
  await field(page, 'Width').press('Enter');
  await features(page).getByRole('button', { name: 'Extrude' }).click();
  await sizes(page, '50', '20', '20');
  await expect(page.locator('.ts-problem')).toHaveCount(0);
});

test('edges clicked faster than they can be worked out all stay in the sketch', async ({ page }) => {
  // Every question to the geometry worker takes as long as it would on a slow computer.
  await page.addInitScript(() => {
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (...message: unknown[]) {
      setTimeout(() => Reflect.apply(post, this, message), 250);
    };
  });
  await page.reload();
  await addBox(page);
  await page.keyboard.press('Escape');
  await startSketch(page);
  await page.keyboard.press('u');
  // The edges of the part are only there once the pointer has been on it, and its shape has arrived.
  await expect(page.getByTestId('viewport')).toHaveAttribute('aria-busy', 'false');
  await click(page, [0, 0], [11.4, 0], [0, 11.4], [-11.4, 0], [0, -11.4]);
  await expect(page.getByTestId('sketch-settings')).not.toContainText(/Choose a tool|no closed outline/);
  await page.keyboard.press('Shift+E');
  await sizes(page, '20', '20', '20');
});

/** Clicks the top of the shape in the middle, seen from above, once the worker has delivered its faces. */
async function clickFace(page: Page) {
  const box = (await page.getByTestId('viewport').boundingBox())!;
  await expect(async () => {
    await nextFrame(page);
    await page.mouse.move(box.x + box.width / 2 + 14, box.y + box.height / 2 + 15);
    await page.mouse.click(box.x + box.width / 2 + 15, box.y + box.height / 2 + 15);
    await expect(page.getByRole('status')).toHaveText(/^1 face selected/, { timeout: 200 });
  }).toPass();
}

/** The colour of the view at this distance from its middle. */
async function colourAt(page: Page, [x, y]: [number, number]): Promise<number[]> {
  const box = (await page.getByTestId('viewport').boundingBox())!;
  const clip = { x: box.x + box.width / 2 + x, y: box.y + box.height / 2 + y, width: 1, height: 1 };
  const picture = (await page.screenshot({ clip })).toString('base64');
  return page.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const context = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')!;
    context.drawImage(image, 0, 0);
    return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  }, picture);
}

test('click faces to select them, and use them in the tools', async ({ page }) => {
  const status = page.getByRole('status');
  await addBox(page);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+5');
  const box = (await page.getByTestId('viewport').boundingBox())!;
  const at = async (x: number, y: number) => {
    await nextFrame(page);
    await page.mouse.move(box.x + box.width / 2 + x, box.y + box.height / 2 + y, { steps: 3 });
  };
  await clickFace(page);
  // Yellow, without any knobs in the way.
  const [red, , blue] = await colourAt(page, [30, 30]);
  expect(red).toBeGreaterThan(blue + 60);
  await expect(page.locator('.ts-knob:visible')).toHaveCount(0);

  // From a corner, a second face of the same part joins it, and leaves again.
  await page.keyboard.press('Shift+7');
  await at(25, 25);
  await page.keyboard.down('Control');
  await page.mouse.click(box.x + box.width / 2 + 25, box.y + box.height / 2 + 25);
  await expect(status).toHaveText(/^2 faces selected/);
  await shot(page, 'faces-dark');
  await page.mouse.click(box.x + box.width / 2 + 25, box.y + box.height / 2 + 25);
  await page.keyboard.up('Control');
  await expect(status).toHaveText(/^1 face selected/);

  // Shell starts with the face that is selected.
  await tool(page, /^Shell: /).click();
  await expect(dialog(page)).toContainText('Open at 1 face');
  await page.keyboard.press('Escape');

  // A double click takes the whole part, which still has its knobs.
  await page.mouse.dblclick(box.x + box.width / 2 + 25, box.y + box.height / 2 + 25);
  await expect(status).not.toHaveText(/selected/);
  await expect(page.locator('.ts-knob:visible').first()).toBeVisible();

  // A sketch goes straight onto the selected face.
  await page.keyboard.press('Escape');
  await page.mouse.click(box.x + box.width / 2 + 25, box.y + box.height / 2 + 25);
  await expect(status).toHaveText(/^1 face selected/);
  await page.keyboard.press('Shift+S');
  await expect(page.getByTestId('sketch-settings')).toBeVisible();
});

test('drag a part by one of its faces', async ({ page }) => {
  await addBox(page);
  await page.keyboard.press('Shift+5');
  await clickFace(page);
  const box = (await page.getByTestId('viewport').boundingBox())!;
  const from = [box.x + box.width / 2 + 15, box.y + box.height / 2 + 15] as const;
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(from[0] + 60, from[1], { steps: 4 });
  await page.mouse.up();
  await expect(page.getByRole('status')).not.toHaveText(/selected/);
  await expect(page.locator('.ts-knob:visible').first()).toBeVisible();
  await page.keyboard.press('Control+z');
  await expect(features(page)).toContainText('Box');
});

test('the selection has a colour of its own, which is kept', async ({ page }) => {
  await addBox(page);
  await page.keyboard.press('Shift+5');
  await clickFace(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Selection Blue' }).click();
  await shot(page, 'selection-colour');
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  const isBlue = async () => {
    const [red, , blue] = await colourAt(page, [30, 30]);
    return blue > red + 60;
  };
  await expect.poll(isBlue).toBe(true);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Selection in any colour').fill('#ff0000');
  await page.getByRole('button', { name: 'Blue', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  // The accent is blue now, and the selection is not.
  await expect.poll(isBlue).toBe(false);
  await page.reload();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByLabel('Selection in any colour')).toHaveValue('#ff0000');
});
