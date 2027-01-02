import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { addShape } from './advanced';
import { exportAs, HOME, NEW, nextFrame } from './app';

const errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  await page.getByRole('button', NEW).click();
  await expect(count(page)).toHaveText('0 objects');
});

test.afterEach(() => expect(errors).toEqual([]));

const count = (page: Page) => page.getByTestId('object-count');
const inspector = (page: Page) => page.getByTestId('inspector');
const field = (page: Page, label: string, nth = 0) =>
  inspector(page).getByRole('textbox', { name: label, exact: true }).nth(nth);
const advanced = (page: Page) => page.getByRole('radio', { name: 'Advanced' }).click();
const features = (page: Page) => page.getByTestId('feature-list');
const shape = (page: Page, name: string) =>
  page.locator('.ts-shapes, .ts-tool-row').getByRole('button', { name, exact: true });

async function setField(page: Page, label: string, value: number, nth = 0) {
  await field(page, label, nth).fill(String(value));
  await field(page, label, nth).press('Enter');
}

/** Drags between two points, given from the middle of the view, where the handles of a new shape are. */
function gizmoDrag(page: Page) {
  return async (from: [number, number], to: [number, number]) => {
    const box = (await page.getByTestId('viewport').boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await nextFrame(page);
    await page.mouse.move(x + from[0], y + from[1], { steps: 2 });
    await page.mouse.down();
    await page.mouse.move(x + to[0], y + to[1], { steps: 8 });
    await page.mouse.up();
  };
}

async function exportSTL(page: Page): Promise<number> {
  return (await readFile(await (await exportAs(page, 'STL')).path())).readUInt32LE(80);
}

test('build a plate with a hole, undo, export and reload', async ({ page }) => {
  await shape(page, 'Box').click();
  await setField(page, 'Width', 40);
  await setField(page, 'Depth', 40);
  await setField(page, 'Height', 8);
  await setField(page, 'Z', 4);

  await shape(page, 'Cylinder').click();
  await expect(count(page)).toHaveText('2 objects');
  await setField(page, 'X', 0);
  await inspector(page).getByRole('radio', { name: 'Hole' }).click();
  await page.screenshot({ path: 'test-results/before-group.png' });

  await page.keyboard.press('Control+a');
  await page.getByRole('button', { name: /^Group:/ }).click();
  await expect(count(page)).toHaveText('1 object');
  await expect(field(page, 'Width')).toHaveValue('40');
  await page.screenshot({ path: 'test-results/grouped.png' });

  // A box has 12 triangles; a box with a round hole has far more.
  expect(await exportSTL(page)).toBeGreaterThan(100);

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(count(page)).toHaveText('2 objects');
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(count(page)).toHaveText('1 object');

  await expect(page.getByTestId('save-state')).toHaveAccessibleName('Saved');
  await page.reload();
  await expect(count(page)).toHaveText('1 object');
});

test('drag a shape in, move it with the mouse, and use text and import', async ({ page }) => {
  const viewport = page.getByTestId('viewport');
  const box = (await viewport.boundingBox())!;
  const centre = { x: box.width / 2, y: box.height / 2 };

  await shape(page, 'Box').dragTo(viewport, { targetPosition: centre });
  await expect(count(page)).toHaveText('1 object');
  const startX = await field(page, 'X').inputValue();
  // Autosave takes longer than the first mesh, so the shape is on screen after this.
  await expect(page.getByTestId('save-state')).toHaveAccessibleName('Saved');

  // The box stands on the drop point. Grab the lower part of its body.
  const grab = { x: box.x + centre.x - 25, y: box.y + centre.y - 20 };
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  await page.mouse.move(grab.x + 120, grab.y, { steps: 8 });
  await page.mouse.up();
  await expect(field(page, 'X')).not.toHaveValue(startX);
  await expect(field(page, 'Z')).toHaveValue('10');

  await shape(page, 'Text').click();
  await field(page, 'Text').fill('Hallo');
  await field(page, 'Text').press('Enter');
  await shape(page, 'Sphere').click();
  await shape(page, 'Cone').click();
  await expect(count(page)).toHaveText('4 objects');
  await page.screenshot({ path: 'test-results/shapes.png' });

  const file = await (await exportAs(page, '3MF')).path();
  await page.getByTestId('file-input').setInputFiles({
    name: 'again.3mf',
    mimeType: 'model/3mf',
    buffer: await readFile(file),
  });
  // Only the selected cone was exported, so one object comes back.
  await expect(count(page)).toHaveText('5 objects');
  await expect(page.getByRole('status')).toHaveText('Imported 1 object(s)');
});

test('ruler and switching designs', async ({ page }) => {
  await shape(page, 'Box').click();
  await page.getByRole('button', { name: 'Top' }).click();
  await page.keyboard.press('m');
  const box = (await page.getByTestId('viewport').boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.3);
  await expect(page.getByTestId('viewport')).toContainText('mm');
  await page.screenshot({ path: 'test-results/ruler.png' });
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Home', exact: true }).click();
  await page.getByRole('button', HOME).click();
  await page.getByRole('button', NEW).click();
  await expect(count(page)).toHaveText('0 objects');
  await page.goBack();
  await page.getByRole('listitem').filter({ hasText: '1 object' }).getByRole('button', { name: /^Open/ }).click();
  await expect(count(page)).toHaveText('1 object');
});

test('rotate with the gizmo, then align', async ({ page }) => {
  await shape(page, 'Box').click();
  await page.getByRole('button', { name: 'Top', exact: true }).click();
  const drag = gizmoDrag(page);

  await page.getByRole('button', { name: 'Rotate' }).click();
  await drag([48, 48], [-48, 48]);
  // Z is the third rotation field, after the position fields.
  await expect(field(page, 'Z', 1)).not.toHaveValue('0');

  await shape(page, 'Sphere').click();
  await page.keyboard.press('Control+a');
  await inspector(page).getByRole('button', { name: 'Align X center' }).click();
  await page.locator('aside').last().getByRole('heading', { name: '2 shapes' }).waitFor();
  await page.screenshot({ path: 'test-results/aligned.png' });
});

test('resize with the knobs and place on the ground', async ({ page }) => {
  await shape(page, 'Box').click();
  await expect(page.getByTestId('save-state')).toHaveAccessibleName('Saved');

  const drag = async (knob: string, dx: number, dy: number) => {
    await nextFrame(page);
    const at = (await page.getByTestId(`knob-${knob}`).boundingBox())!;
    const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 8 });
    await page.screenshot({ path: 'test-results/knobs.png' });
    await page.mouse.up();
  };
  const value = async (label: string) => Number(await field(page, label).inputValue());

  // Right-hand edge: only the width changes, and the left side stays at -10.
  await drag('1,0,-1', 60, 20);
  const width = await value('Width');
  expect(width).toBeGreaterThan(20);
  await expect(field(page, 'Depth')).toHaveValue('20');
  await expect(field(page, 'Height')).toHaveValue('20');
  expect((await value('X')) - width / 2).toBeCloseTo(-10);

  // A corner changes width and depth together.
  await drag('1,-1,-1', 40, 40);
  expect(await value('Depth')).not.toBe(20);
  await expect(field(page, 'Height')).toHaveValue('20');

  // The top knob changes the height and keeps the underside on the ground.
  await drag('0,0,1', 0, -60);
  const height = await value('Height');
  expect(height).toBeGreaterThan(20);
  expect((await value('Z')) - height / 2).toBeCloseTo(0);

  // Shift scales all three sides by the same factor.
  const before = [await value('Width'), await value('Depth'), height];
  await page.keyboard.down('Shift');
  await drag('0,0,1', 0, -30);
  await page.keyboard.up('Shift');
  const factor = (await value('Height')) / height;
  expect(factor).toBeGreaterThan(1);
  expect((await value('Width')) / before[0]).toBeCloseTo(factor, 3);
  expect((await value('Depth')) / before[1]).toBeCloseTo(factor, 3);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(field(page, 'Height')).toHaveValue(String(height));

  await setField(page, 'Z', 55);
  await page.getByRole('button', { name: 'Place on ground' }).click();
  await expect(field(page, 'Z')).toHaveValue(String(height / 2));

  // A tilted box rests on its lowest edge.
  await setField(page, 'X', 45, 1);
  await setField(page, 'Z', 80);
  await page.keyboard.press('Escape');
  await page.getByTestId('object-count').click();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('d');
  await expect(field(page, 'Z')).not.toHaveValue('80');
  const depth = await value('Depth');
  expect(await value('Z')).toBeCloseTo(((depth + height) / 2) * Math.SQRT1_2, 3);
  await page.screenshot({ path: 'test-results/tilted.png' });
});

test('mirror mode flips the selection with an arrow per axis', async ({ page }) => {
  await shape(page, 'Box').click();
  await setField(page, 'X', 30, 1);
  await page.getByRole('button', { name: /^Mirror \(/ }).click();
  await expect(page.getByRole('button', { name: /^Mirror [XYZ]$/ })).toHaveCount(3);
  await expect(page.getByTestId('save-state')).toHaveAccessibleName('Saved');
  await page.screenshot({ path: 'test-results/mirror.png' });

  // Mirroring a box tilted about X in Y or Z reverses the tilt.
  await page.getByRole('button', { name: 'Mirror Y' }).click();
  await expect(field(page, 'X', 1)).toHaveValue('-30');
  await page.getByRole('button', { name: 'Mirror Z' }).click();
  await expect(field(page, 'X', 1)).toHaveValue('30');

  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Mirror Y' })).toBeHidden();
});

test('align mode lines shapes up on every axis', async ({ page }) => {
  await shape(page, 'Box').click();
  await setField(page, 'Width', 40);
  await shape(page, 'Sphere').click();
  await setField(page, 'Y', 30);
  await setField(page, 'Z', 40);
  await page.getByRole('button', { name: /^Align \(/ }).click();
  const dot = (name: string) => page.getByRole('button', { name, exact: true });
  await expect(dot('Align left')).toBeHidden();
  await page.keyboard.press('Control+a');
  await expect(page.getByTestId('viewport').getByRole('button', { name: /^Align / })).toHaveCount(9);
  await page.screenshot({ path: 'test-results/align-mode.png' });

  await dot('Align left').click();
  await dot('Align back').click();
  await dot('Align bottom').click();
  await page.screenshot({ path: 'test-results/align-done.png' });

  // Both now start at the same X and Z and end at the same Y.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  const stored = () =>
    page.evaluate(
      () =>
        new Promise<{ position: number[]; size: number[] }[]>((resolve) => {
          indexedDB.open('tinker-shape').onsuccess = (e) => {
            const db = (e.target as IDBOpenDBRequest).result;
            db.transaction('projects').objectStore('projects').getAll().onsuccess = (r) =>
              resolve((r.target as IDBRequest).result[0].doc.features);
          };
        }),
    );
  await expect(page.getByTestId('save-state')).toHaveAccessibleName('Saved');
  const edge = async (axis: number, side: number) =>
    (await stored()).map((n) => n.position[axis] + (side * n.size[axis]) / 2);
  for (const [axis, side] of [[0, -1], [1, 1], [2, -1]]) {
    const [a, b] = await edge(axis, side);
    expect(a).toBeCloseTo(b, 3);
  }
});

test('the start page previews, renames and deletes designs', async ({ page }) => {
  await shape(page, 'Box').click();
  await shape(page, 'Sphere').click();
  // Leave at once: the change still waiting for autosave must not be lost.
  await page.getByRole('button', HOME).click();
  const card = page.getByRole('listitem');
  await expect(card).toContainText('2 objects');
  await expect(card.getByRole('img', { name: /^Preview of/ })).toBeVisible();

  await card.getByRole('button', { name: /^Rename/ }).click();
  await card.getByRole('textbox', { name: 'Name' }).fill('Robot');
  await card.getByRole('textbox', { name: 'Name' }).press('Enter');
  await expect(card.getByRole('heading')).toHaveText('Robot');

  // A saved file can be opened again, as another design.
  const download = page.waitForEvent('download');
  await card.getByRole('button', { name: 'Save Robot as a file' }).click();
  const shared = await download;
  expect(shared.suggestedFilename()).toBe('Robot.knubbel.json');
  const json = JSON.parse(await readFile(await shared.path(), 'utf8'));
  expect([json.format, json.name, json.features.length]).toEqual(['knubbel', 'Robot', 2]);

  await page.getByRole('button', NEW).click();
  await expect(count(page)).toHaveText('0 objects');
  await page.getByRole('button', HOME).click();
  await expect(card).toHaveCount(2);
  await page.reload();
  await expect(card.getByRole('img', { name: 'Preview of Robot' })).toBeVisible();
  await page.screenshot({ path: 'test-results/start-page.png' });

  // Cancelling keeps the design; confirming removes it for good.
  const remove = page.getByRole('button', { name: 'Delete Untitled design' });
  const dialog = page.getByRole('dialog');
  await remove.click();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(card).toHaveCount(2);
  await remove.click();
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(card).toHaveCount(1);
  await page.reload();
  await expect(card).toHaveCount(1);

  // Merely looking at a design, even twice in a row, does not change when it was last edited.
  const edited = await card.locator('.ts-about .hint').textContent();
  await page.waitForTimeout(1100);
  for (let visit = 0; visit < 2; visit++) {
    await page.getByRole('button', { name: 'Open Robot' }).click();
    await expect(count(page)).toHaveText('2 objects');
    await expect(page.getByLabel('Design name')).toHaveValue('Robot');
    await page.waitForTimeout(700);
    await page.getByRole('button', HOME).click();
    await expect(card.locator('.ts-about .hint')).toHaveText(edited!);
  }
});

test('clicking a size label lets you type the value', async ({ page }) => {
  await shape(page, 'Box').click();
  await expect(page.getByTestId('save-state')).toHaveAccessibleName('Saved');
  const label = (name: string) => page.getByTestId(`dimension-${name}`);
  const typed = (name: string) => page.getByTestId('viewport').getByRole('textbox', { name });

  // Width grows about the centre.
  await label('width').click();
  await typed('Width').fill('30');
  await typed('Width').press('Enter');
  await expect(field(page, 'Width')).toHaveValue('30');
  await expect(field(page, 'X')).toHaveValue('0');

  // Escape changes nothing.
  await label('depth').click();
  await typed('Depth').fill('99');
  await typed('Depth').press('Escape');
  await expect(typed('Depth')).toBeHidden();
  await expect(field(page, 'Depth')).toHaveValue('20');

  // Clicking elsewhere applies; a comma works, and the underside stays on the ground.
  await label('height').click();
  await typed('Height').fill('35,5');
  await page.screenshot({ path: 'test-results/typing.png' });
  await page.getByTestId('object-count').click();
  await expect(field(page, 'Height')).toHaveValue('35.5');
  await expect(field(page, 'Z')).toHaveValue('17.75');

  // Knobs are for dragging only.
  await page.getByTestId('knob-0,0,1').dblclick();
  await expect(typed('Height')).toBeHidden();
});

test('a selected shape shows its sizes', async ({ page }) => {
  await shape(page, 'Box').click();
  await setField(page, 'Width', 30);
  await setField(page, 'Height', 12.5);
  await expect(page.getByTestId('dimension-width')).toHaveText('30 mm');
  await expect(page.getByTestId('dimension-depth')).toHaveText('20 mm');
  await expect(page.getByTestId('dimension-height')).toHaveText('12.5 mm');
  await expect(page.getByTestId('save-state')).toHaveAccessibleName('Saved');
  await page.screenshot({ path: 'test-results/dimensions.png' });

  // From straight above, the height has no visible edge to sit on.
  await page.getByRole('button', { name: 'Top', exact: true }).click();
  await expect(page.getByTestId('dimension-height')).toBeHidden();
  await page.keyboard.press('Escape');
  await page.locator('body').press('Escape');
  await expect(page.getByTestId('dimension-width')).toBeHidden();
});

test('rings and edges are set with sliders or typed numbers', async ({ page }) => {
  await advanced(page);
  await addShape(page, 'Ring');
  const slider = (name: string) => inspector(page).getByRole('slider', { name: `${name} slider` });
  const type = async (name: string, value: string) => {
    await field(page, name).fill(value);
    await field(page, name).press('Enter');
  };

  await type('Radius', '25');
  await expect(field(page, 'Width')).toHaveValue('50');
  await type('Wall', '8');
  await expect(slider('Wall')).toHaveValue('8');

  // Truly round until it is given flat sides.
  await expect(field(page, 'Sides')).toBeHidden();
  await inspector(page).getByRole('switch', { name: 'Truly round' }).click();
  await slider('Sides').fill('8');
  await expect(field(page, 'Sides')).toHaveValue('8');

  await type('All edges', '1,5');
  await expect(slider('All edges')).toHaveValue('1.5');
  await expect(features(page)).toContainText('Fillet 11.5 mm');
  await inspector(page).getByRole('radio', { name: 'Chamfer' }).click();
  await expect(features(page)).toContainText('Chamfer 11.5 mm');
  await type('All edges', '0');
  await expect(features(page)).not.toContainText('edges');
  await expect(page.getByRole('status')).toHaveText('');
});

test('threads, nuts and gears keep their sizes together', async ({ page }) => {
  const choose = async (label: string, option: string | RegExp) => {
    await inspector(page).getByLabel(label, { exact: true }).click();
    await page.getByRole('option', { name: option }).click();
  };
  const type = async (name: string, value: string) => {
    await field(page, name).fill(value);
    await field(page, name).press('Enter');
  };
  await shape(page, 'Nut').click();
  await choose('Thread size', /^M6 /);
  await expect(field(page, 'Diameter')).toHaveValue('6');
  await expect(field(page, 'Height')).toHaveValue('5.2');
  // It still stands on the ground.
  await expect(field(page, 'Z')).toHaveValue('2.6');

  await shape(page, 'Thread').click();
  await choose('Thread size', /^M6 /);
  await expect(field(page, 'Width')).toHaveValue('6');
  await type('Height', '400');
  await type('Pitch', '0.5');
  await expect(inspector(page).getByText('100 turns')).toBeVisible();

  await shape(page, 'Gear').click();
  await expect(field(page, 'Module')).toHaveValue('2');
  await type('Teeth', '30');
  await expect(field(page, 'Width')).toHaveValue('64');
  await expect(field(page, 'Module')).toHaveValue('2');
});

test('picked edges stay rounded when a part of the group changes', async ({ page }) => {
  await advanced(page);
  await addShape(page, 'Box');
  await setField(page, 'Width', 60);
  await setField(page, 'Depth', 40);
  await addShape(page, 'Cylinder');
  await setField(page, 'X', 0);
  await inspector(page).getByRole('radio', { name: 'Hole' }).click();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+g');
  await expect(count(page)).toHaveText('1 object');
  await expect(page.getByTestId('save-state')).toHaveAccessibleName('Saved');

  // From above, the near edge of the top runs along the lower knobs.
  await page.getByTitle('View from the top', { exact: true }).click();
  await nextFrame(page);
  const [left, right] = await Promise.all(
    ['-1,-1,-1', '1,-1,-1'].map((knob) => page.getByTestId(`knob-${knob}`).boundingBox()),
  );
  const y = left!.y + left!.height / 2;
  const quarter = left!.x + (right!.x - left!.x) / 4;
  await page.keyboard.press('Shift+F');
  await page.mouse.click(quarter, y + 3);
  await expect(page.getByTestId('edge-picking')).toContainText('1 edge picked');
  await page.getByRole('button', { name: 'Round', exact: true }).click();
  await expect(page.getByTestId('edge-feature')).toContainText('1 edge');
  await setField(page, 'Edge size', 3);
  await expect(features(page)).toContainText('Fillet 13 mm');

  // The box is still there to be changed, and the group and its edge follow.
  await features(page).getByRole('button', { name: 'Box' }).click();
  await setField(page, 'Width', 90);
  await features(page).getByRole('button', { name: 'Group' }).click();
  await expect(field(page, 'Width')).toHaveValue('90');
  await expect(features(page).locator('.ts-problem')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/edges.png' });

  // STEP keeps the true surfaces: six flat faces, the hole and the rounded edge.
  const step = await readFile(await (await exportAs(page, 'STEP')).path(), 'utf8');
  expect(step.match(/ADVANCED_FACE/g)).toHaveLength(8);
  expect(step).toContain('CYLINDRICAL_SURFACE');

  // An edge that is gone is reported and left out; it comes back with the edge.
  await features(page).getByRole('button', { name: 'Fillet 1' }).click();
  await setField(page, 'Edge size', 9.9);
  await features(page).getByRole('button', { name: 'Box' }).click();
  await setField(page, 'Height', 5);
  await expect(features(page).locator('.ts-problem')).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(features(page).locator('.ts-problem')).toHaveCount(0);
});

test('the look is chosen in the settings and kept', async ({ page }) => {
  await page.getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: 'Light' }).click();
  await dialog.getByRole('button', { name: 'Violet', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('Basic leaves out the CAD tools, and switching keeps the design', async ({ page }) => {
  await shape(page, 'Box').click();
  const pick = page.getByRole('button', { name: 'Fillet (Shift+F)' });
  await expect(features(page)).toBeHidden();
  await expect(pick).toBeHidden();
  await setField(page, 'All edges', 3);

  await advanced(page);
  await expect(features(page)).toContainText('Fillet 13 mm');
  await pick.click();
  await expect(page.getByTestId('edge-picking')).toBeVisible();

  await page.getByRole('radio', { name: 'Basic' }).click();
  await expect(features(page)).toBeHidden();
  await expect(page.getByTestId('edge-picking')).toBeHidden();
  await expect(field(page, 'All edges')).toHaveValue('3');
  await page.keyboard.press('Shift+F');
  await expect(page.getByRole('status')).toHaveText('');
});

test('Basic shows arrows and rings only when they are switched on', async ({ page }) => {
  const drag = gizmoDrag(page);
  await shape(page, 'Box').click();
  await page.getByRole('button', { name: 'Top', exact: true }).click();
  const move = page.getByRole('button', { name: /^Move/ });
  await expect(move).toHaveAttribute('aria-pressed', 'false');

  // Without rings this only turns the view.
  await drag([48, 48], [-48, 48]);
  await expect(field(page, 'Z', 1)).toHaveValue('0');
  await move.click();
  await expect(move).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('t');
  await expect(move).toHaveAttribute('aria-pressed', 'false');
});

test('a ring turns in steps, by single degrees further out, and by a typed angle', async ({ page }) => {
  const drag = gizmoDrag(page);
  await shape(page, 'Box').click();
  await page.keyboard.press('r');
  await page.getByRole('button', { name: 'Top', exact: true }).click();
  const angle = page.getByTestId('angle-z');
  await expect(angle).toHaveText('Z 0°');

  // From the right of the ring a good quarter turn, then on the same way but pulled outwards.
  await drag([75, 0], [-15, -74]);
  await expect(field(page, 'Z', 1)).toHaveValue('105');
  await drag([75, 0], [103, -20]);
  await expect(field(page, 'Z', 1)).toHaveValue('116');
  await expect(angle).toHaveText('Z 116°');
  // A click that wobbles changes nothing.
  await drag([75, 0], [75, -2]);
  await expect(field(page, 'Z', 1)).toHaveValue('116');

  await angle.click();
  await page.getByRole('textbox', { name: 'Angle Z' }).fill('12.5');
  await page.keyboard.press('Enter');
  await expect(field(page, 'Z', 1)).toHaveValue('12.5');
  await page.keyboard.press('Control+z');
  await expect(field(page, 'Z', 1)).toHaveValue('116');
});

for (const key of ['Control', 'Shift']) test(`${key} and clicks or a drag from empty space select several shapes`, async ({ page }) => {
  for (const x of [-60, 0, 60]) {
    await shape(page, 'Box').click();
    await setField(page, 'X', x);
  }
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Top', exact: true }).click();
  await expect(page.getByTestId('viewport')).toBeVisible();
  const drag = gizmoDrag(page);

  // Without the key it turns the view and selects nothing.
  await drag([-60, 120], [-50, 125]);
  await expect(inspector(page)).not.toContainText('shapes');
  await page.getByRole('button', { name: 'Top', exact: true }).click();

  await page.keyboard.down(key);
  await drag([-60, 120], [400, 0]);
  await expect(page.locator('aside').last().getByRole('heading', { name: '2 shapes' })).toBeVisible();
  await expect(page.locator('.ui-marquee')).toHaveCount(0);
  // It adds to what is selected.
  await drag([60, 120], [-400, 0]);
  await expect(page.locator('aside').last().getByRole('heading', { name: '3 shapes' })).toBeVisible();
  // A click takes one out and puts it back, in the view and in the list.
  const view = (await page.getByTestId('viewport').boundingBox())!;
  const middle = [view.x + view.width / 2, view.y + view.height / 2] as const;
  for (const count of [2, 3]) {
    await page.mouse.click(...middle);
    await expect(page.locator('aside').last().getByRole('heading', { name: `${count} shapes` })).toBeVisible();
  }
  await page.keyboard.up(key);

  await page.getByRole('radio', { name: 'Advanced' }).click();
  const parts = page.getByTestId('parts').getByRole('button', { name: /^Box/ });
  await parts.nth(0).click();
  await expect(parts.nth(1)).toHaveAttribute('aria-pressed', 'false');
  await parts.nth(1).click({ modifiers: [key as 'Control' | 'Shift'] });
  for (const n of [0, 1]) await expect(parts.nth(n)).toHaveAttribute('aria-pressed', 'true');
});

test('Advanced moves and turns a part with a transform that can be changed later', async ({ page }) => {
  const drag = gizmoDrag(page);
  await shape(page, 'Box').click();
  await setField(page, 'X', 10);
  await page.keyboard.press('Escape');
  await advanced(page);
  const transform = page.getByRole('button', { name: /^Transform/ });
  await transform.first().click();
  await expect(page.getByRole('status')).toContainText('Select one part first');

  await page.getByTestId('parts').getByRole('button', { name: 'Box' }).click();
  await page.keyboard.press('t');
  await expect(page.getByTestId('transform-feature')).toBeVisible();
  await setField(page, 'Move X', 25);
  await page.keyboard.press('ArrowRight');
  await expect(field(page, 'Move X')).toHaveValue('26');
  await expect(features(page)).toContainText('26 mm');

  await page.keyboard.press('Shift+5');
  await page.getByRole('radio', { name: 'Rings' }).click();
  await drag([48, 48], [-48, 48]);
  await expect(field(page, 'Turn Z')).not.toHaveValue('0');
  await page.screenshot({ path: 'test-results/transform.png' });
  await inspector(page).getByRole('button', { name: 'Done' }).click();

  // Changing where the part was made moves it along; Basic shows where it stands.
  await page.getByRole('radio', { name: 'Basic' }).click();
  await page.keyboard.press('Control+a');
  await expect(field(page, 'X')).toHaveValue('36');
  await advanced(page);
  await features(page).getByRole('button', { name: 'Transform' }).click();
  await page.keyboard.press('Delete');
  await expect(features(page)).not.toContainText('Transform');
  await page.getByTestId('parts').getByRole('button', { name: 'Box' }).click();
  await expect(field(page, 'X')).toHaveValue('10');
});

test('Advanced lists planes, features and parts, and opens each in a dialog', async ({ page }) => {
  await advanced(page);
  await expect(inspector(page)).toBeHidden();

  // A shape added while the front plane is chosen stands out of that plane, towards the viewer.
  await features(page).getByRole('button', { name: 'Front', exact: true }).click();
  await addShape(page, 'Cylinder');
  await expect(field(page, 'Y')).toHaveValue('-10');
  await expect(field(page, 'Name')).toHaveValue('Cylinder');
  await expect(page.getByTestId('parts')).toContainText('Cylinder');

  await setField(page, 'All edges', 2);
  await features(page).getByRole('button', { name: 'Fillet 1' }).click();
  await expect(page.getByTestId('edge-feature')).toContainText('All edges of Cylinder');
  await page.screenshot({ path: 'test-results/advanced.png' });

  // Delete removes the open feature, not the part it belongs to.
  await page.keyboard.press('Delete');
  await expect(features(page)).not.toContainText('Fillet 1');
  await expect(count(page)).toHaveText('1 object');

  await inspector(page).getByRole('button', { name: 'Done' }).click();
  await expect(inspector(page)).toBeHidden();
});

test('the view cube shows the side that is clicked', async ({ page }) => {
  await shape(page, 'Box').click();
  const depth = page.getByTestId('dimension-depth');
  const width = page.getByTestId('dimension-width');
  const button = (name: string) => page.getByRole('button', { name, exact: true });

  // Seen end-on, a size has no length to show.
  await button('Front').click();
  await expect(depth).toBeHidden();
  await expect(width).toBeVisible();
  await button('Home').click();
  await expect(depth).toBeVisible();
  await button('Right').click();
  await expect(width).toBeHidden();
  await expect(depth).toBeVisible();
});

test('cut puts a shape back where it was, and Esc or empty space deselects', async ({ page }) => {
  await shape(page, 'Box').click();
  await setField(page, 'X', 33);
  await page.keyboard.press('Control+x');
  await expect(count(page)).toHaveText('0 objects');
  await page.keyboard.press('Control+v');
  await expect(count(page)).toHaveText('1 object');
  await expect(field(page, 'X')).toHaveValue('33');
  await page.keyboard.press('Control+v');
  await expect(field(page, 'X')).toHaveValue('38');

  await page.keyboard.press('Escape');
  await expect(field(page, 'X')).toHaveCount(0);
  await page.keyboard.press('Control+a');
  await expect(inspector(page)).toContainText('2 shapes');
  await page.getByTestId('viewport').click({ position: { x: 12, y: 12 } });
  await expect(inspector(page)).not.toContainText('2 shapes');
});

test('the arrow keys nudge a shape, and turn the view when nothing is selected', async ({ page }) => {
  const cube = page.locator('.ts-cube');
  const facing = () => cube.getAttribute('style');
  await shape(page, 'Box').click();
  await setField(page, 'X', 0);
  await page.keyboard.press('Shift+1');
  await nextFrame(page);
  const front = await facing();

  await page.keyboard.press('ArrowRight');
  await expect(field(page, 'X')).toHaveValue('1');
  await nextFrame(page);
  expect(await facing()).toBe(front);

  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+ArrowRight');
  await nextFrame(page);
  const side = await facing();
  expect(side).not.toBe(front);
  await page.keyboard.press('Shift+3');
  await nextFrame(page);
  expect(await facing()).toBe(side);
});

test('Ctrl+B puts the left panel away and brings it back, also after a reload', async ({ page }) => {
  const panel = page.getByRole('complementary', { name: 'Shapes' });
  await expect(panel).toBeVisible();
  await page.keyboard.press('Control+b');
  await expect(panel).toBeHidden();
  await page.reload();
  await expect(count(page)).toHaveText('0 objects');
  await expect(panel).toBeHidden();
  await page.getByRole('button', { name: 'Shapes (Ctrl+B)' }).click();
  await expect(panel).toBeVisible();
});

test('the list of shortcuts opens with ?, and Shift+N renames the selected part', async ({ page }) => {
  await page.keyboard.press('?');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Keyboard shortcuts');
  await expect(dialog).not.toContainText('Fillet');
  await page.keyboard.press('Escape');

  await shape(page, 'Box').click();
  await advanced(page);
  await page.keyboard.press('?');
  await expect(dialog).toContainText('Fillet');
  await page.keyboard.press('Escape');

  await page.keyboard.press('Shift+N');
  await page.keyboard.type('Lid');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('parts')).toContainText('Lid');
});
