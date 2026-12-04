const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const { shape, drawing, editor, style } = require('./browser/helpers.cjs');
const url = process.argv[2] || 'http://127.0.0.1:5173';
const output = path.resolve('test-results/transform-gestures');
const near = (actual, expected, message, tolerance = 1e-7) =>
  assert(Math.abs(actual - expected) <= tolerance, `${message}: ${actual} != ${expected}`);
const nearPoint = (actual, expected, message) =>
  assert(Math.hypot(actual.x - expected.x, actual.y - expected.y) < 0.05, `${message}: ${JSON.stringify(actual)} != ${JSON.stringify(expected)}`);
const paint = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));

async function geometry(ui, id = 'a') {
  return ui.node(id).evaluate(node => {
    const rect = node.querySelector('rect');
    const bounds = Object.fromEntries(['x', 'y', 'width', 'height'].map(key => [key, Number(rect.getAttribute(key))]));
    return { ...bounds, rotation: Number(node.getAttribute('transform')?.match(/rotate\(([-\d.e+]+)/)?.[1] ?? 0) };
  });
}

async function rectPoint(locator, fractionX, fractionY) {
  return locator.evaluate((rect, [fx, fy]) => {
    const x = Number(rect.getAttribute('x')) + Number(rect.getAttribute('width')) * fx;
    const y = Number(rect.getAttribute('y')) + Number(rect.getAttribute('height')) * fy;
    const point = new DOMPoint(x, y).matrixTransform(rect.getScreenCTM());
    return { x: point.x, y: point.y };
  }, [fractionX, fractionY]);
}
const shapePoint = (ui, x, y, id = 'a') => rectPoint(ui.node(id).locator('rect').first(), x, y);
const selectionRect = ui => ui.canvas.locator('[data-selection-transform] > rect').first();
async function handlePoint(ui, name) {
  return ui.canvas.locator(`[data-handle="${name}"]`).evaluate(node => {
    const point = new DOMPoint(0, 0).matrixTransform(node.getScreenCTM());
    return { x: point.x, y: point.y };
  });
}
async function pressHandle(page, ui, name) {
  const point = await handlePoint(ui, name);
  await page.mouse.move(point.x, point.y); await page.mouse.down();
  return point;
}
async function keyboard(page, ui, key) {
  await ui.focusCanvas(); await page.keyboard.press(key); await paint(page);
}
async function prepare(page, ui, fixture, zoom = 1) {
  await ui.load(fixture); await ui.node('a').click();
  if (await page.getByRole('complementary', { name: '属性检视器' }).isVisible()) await ui.action('属性面板');
  await ui.action('适应画布'); await keyboard(page, ui, 'Control+1');
  if (zoom === 5) {
    for (let step = 0; step < 10 && !(await ui.button('放大').isDisabled()); step++) await ui.button('放大').click();
    assert.equal(await ui.button('重置为 100%').innerText(), '500%');
  }
  await ui.clearNotices();
}

async function verifyResize(page, ui) {
  const original = { ...shape('a', 101.25, 103.75, 100, 33.3333), rotation: 37 };
  await prepare(page, ui, drawing('高倍率精确缩放', [original]), 5);
  const baseline = await geometry(ui);
  let p = await pressHandle(page, ui, 'se');
  await page.mouse.move(p.x + 2, p.y + 1); await page.mouse.up(); await paint(page);
  assert.deepEqual(await geometry(ui), baseline, 'A resize grip tolerates less than 3 screen px of jitter');
  await keyboard(page, ui, 'Control+z');
  assert.equal(await ui.node('a').count(), 0, 'Grip jitter does not add an undo entry');
  await keyboard(page, ui, 'Control+Shift+z'); await ui.node('a').click();

  const fixed = await shapePoint(ui, 0, 0);
  await page.keyboard.down('Shift'); p = await pressHandle(page, ui, 'se');
  await page.mouse.move(p.x + 37, p.y + 16); await paint(page);
  const live = await geometry(ui);
  assert(live.width > baseline.width);
  near(live.width / live.height, baseline.width / baseline.height, 'Shift preserves the exact fractional aspect ratio');
  nearPoint(await shapePoint(ui, 0, 0), fixed, 'Opposite rotated corner stays fixed during resizing');
  assert.equal(await ui.canvas.locator('[data-transform-hud="size"]').count(), 1);
  await page.screenshot({ path: path.join(output, 'fractional-resize-500.png') });
  await page.mouse.up(); await page.keyboard.up('Shift'); await paint(page);
  assert.deepEqual(await geometry(ui), live, 'Release preserves every live geometry value');
  nearPoint(await shapePoint(ui, 0, 0), fixed, 'Release does not move the fixed corner');
  assert.equal(await ui.canvas.locator('[data-transform-hud="size"]').count(), 0);
  const saved = await ui.save();
  for (const field of ['x', 'y', 'width', 'height', 'rotation']) near(saved.elements[0][field], live[field], 'File preserves ' + field);
  await ui.clearNotices(); await keyboard(page, ui, 'Control+z');
  assert.deepEqual(await geometry(ui), baseline, 'A complete constrained resize undoes in one step');

  const center = await shapePoint(ui, 0.5, 0.5);
  p = await pressHandle(page, ui, 'se');
  await page.mouse.move(p.x + 58, p.y + 24); await paint(page);
  const cornerBased = await geometry(ui);
  await page.keyboard.down('Alt'); await paint(page);
  const centerBased = await geometry(ui);
  assert.notDeepEqual(centerBased, cornerBased, 'Stationary Alt changes the resize pivot immediately');
  nearPoint(await shapePoint(ui, 0.5, 0.5), center, 'Alt keeps the original center fixed');
  assert.equal(await ui.canvas.locator('[data-transform-center]').count(), 1);
  await page.keyboard.down('Shift'); await paint(page);
  const proportional = await geometry(ui);
  near(proportional.width / proportional.height, baseline.width / baseline.height, 'Stationary Shift enables exact aspect lock');
  nearPoint(await shapePoint(ui, 0.5, 0.5), center, 'Shift and Alt preserve the same center');
  await page.keyboard.up('Shift'); await paint(page);
  assert.deepEqual(await geometry(ui), centerBased, 'Releasing Shift restores the unsnapped dimensions immediately');
  await page.keyboard.up('Alt'); await paint(page);
  assert.deepEqual(await geometry(ui), cornerBased, 'Releasing Alt restores the opposite-corner pivot immediately');
  await page.keyboard.down('Alt'); await page.keyboard.press('Escape');
  await page.mouse.up(); await page.keyboard.up('Alt'); await paint(page);
  assert.deepEqual(await geometry(ui), baseline, 'Escape rolls back center-based resizing');
  await keyboard(page, ui, 'Control+Shift+z');
  assert.deepEqual(await geometry(ui), live, 'Canceled resizing preserves the previous redo entry');
}

async function verifyGroupCenter(page, ui) {
  const a = shape('a', 100.25, 160.5, 100, 60), b = shape('b', 320.25, 160.5, 100, 60);
  const edge = { ...shape('edge', 200.25, 190.5, 120, 0), type: 'arrow', style: { ...style, fill: 'none' },
    startPoint: { x: 200.25, y: 190.5 }, endPoint: { x: 320.25, y: 190.5 },
    startBinding: { elementId: 'a', side: 'right' }, endBinding: { elementId: 'b', side: 'left' },
    startHead: 'none', endHead: 'arrow', routeMode: 'straight' };
  await prepare(page, ui, drawing('组合中心缩放', [a, b, edge]));
  await keyboard(page, ui, 'Control+a'); await keyboard(page, ui, 'Control+g');
  const baseline = await ui.save(); await ui.clearNotices();
  const center = await rectPoint(selectionRect(ui), 0.5, 0.5);
  await page.keyboard.down('Alt'); const p = await pressHandle(page, ui, 'se');
  await page.mouse.move(p.x + 64, p.y + 16); await paint(page);
  const liveA = await geometry(ui), liveB = await geometry(ui, 'b');
  nearPoint(await rectPoint(selectionRect(ui), 0.5, 0.5), center, 'Group Alt scaling holds the selection center');
  near(liveA.width / a.width, liveA.height / a.height, 'Group member aspect ratio');
  near(liveB.width / b.width, liveA.width / a.width, 'Group uses one scale for every member');
  assert.equal(await ui.canvas.locator('[data-transform-center]').count(), 1);
  await page.mouse.up(); await page.keyboard.up('Alt'); await paint(page);
  assert.deepEqual(await geometry(ui), liveA); assert.deepEqual(await geometry(ui, 'b'), liveB);
  nearPoint(await rectPoint(selectionRect(ui), 0.5, 0.5), center, 'Group center stays fixed on release');
  const result = await ui.save();
  const wire = result.elements.find(element => element.id === 'edge');
  assert.deepEqual(wire.startBinding, edge.startBinding); assert.deepEqual(wire.endBinding, edge.endBinding);
  near(wire.startPoint.x, liveA.x + liveA.width, 'Source port follows resized member');
  near(wire.startPoint.y, liveA.y + liveA.height / 2, 'Source port y');
  near(wire.endPoint.x, liveB.x, 'Target port follows resized member');
  await keyboard(page, ui, 'Control+z');
  const undone = await ui.save(); assert.deepEqual(undone.elements, baseline.elements, 'Group center transform undoes as one operation');
}

async function verifyRotation(page, ui) {
  await prepare(page, ui, drawing('连续旋转', [{ ...shape('a', 120.25, 180.75, 100, 40), rotation: 359 }]), 5);
  const baseline = await geometry(ui), center = await shapePoint(ui, 0.5, 0.5);
  let p = await pressHandle(page, ui, 'rotate');
  let radius = Math.hypot(p.x - center.x, p.y - center.y);
  const moveAngle = async degrees => {
    const radians = degrees * Math.PI / 180;
    await page.mouse.move(center.x + Math.sin(radians) * radius, center.y - Math.cos(radians) * radius); await paint(page);
    const grip = await handlePoint(ui, 'rotate');
    near(Math.hypot(grip.x - center.x, grip.y - center.y), radius, 'Rotation grip keeps its starting radius', 0.05);
  };
  const angle = async () => parseFloat(await ui.canvas.locator('[data-transform-hud="rotation"] text').textContent());
  assert.equal(await ui.canvas.evaluate(node => getComputedStyle(node).cursor), 'grabbing', 'Captured rotation shows the grabbing cursor');
  near(await angle(), 359, 'Initial continuous angle', 0.11);
  await moveAngle(361); near(await angle(), 361, 'HUD crosses zero without wrapping', 0.11);
  await page.screenshot({ path: path.join(output, 'continuous-rotation-361.png') });
  await moveAngle(359); near(await angle(), 359, 'Reversing across zero preserves the continuous angle', 0.11);
  const beforeDeadZone = await geometry(ui);
  await page.mouse.move(center.x + 3, center.y); await paint(page);
  assert.deepEqual(await geometry(ui), beforeDeadZone, 'A pointer inside the 4px center dead zone cannot reset rotation');
  near(await angle(), 359, 'Dead zone keeps the HUD angle', 0.11);
  await moveAngle(368.3); near(await angle(), 368.3, 'Leaving the center keeps the prior angle baseline', 0.11);
  const free = await geometry(ui);
  await page.keyboard.down('Shift'); await paint(page);
  near(await angle(), 375, 'Stationary Shift projects to a 15 degree step', 0.11);
  await page.keyboard.up('Shift'); await paint(page);
  near(await angle(), 368.3, 'Stationary Shift release restores free rotation', 0.11);
  assert.deepEqual(await geometry(ui), free);
  await page.keyboard.press('Escape'); await page.mouse.up(); await paint(page);
  assert.deepEqual(await geometry(ui), baseline, 'Escape rolls the entire rotation back');
  assert.equal(await ui.canvas.locator('[data-transform-hud="rotation"]').count(), 0);

  p = await pressHandle(page, ui, 'rotate'); radius = Math.hypot(p.x - center.x, p.y - center.y);
  await moveAngle(365); const live = await geometry(ui);
  await page.mouse.up(); await paint(page);
  assert.deepEqual(await geometry(ui), live, 'Rotation release does not round away the preview');
  assert.notEqual(await ui.canvas.evaluate(node => getComputedStyle(node).cursor), 'grabbing', 'Cursor exits the captured state');
  const saved = await ui.save(); near(saved.elements[0].rotation, live.rotation, 'File preserves rotation');
  await keyboard(page, ui, 'Control+z'); assert.deepEqual(await geometry(ui), baseline, 'Rotation undoes once');
  await keyboard(page, ui, 'Control+Shift+z'); assert.deepEqual(await geometry(ui), live);
}

(async () => {
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const [name, verify] of [['resize', verifyResize], ['group-center', verifyGroupCenter], ['rotation', verifyRotation]]) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      const ui = editor(page, output);
      try {
        await page.goto(url); await ui.canvas.waitFor(); await verify(page, ui); assert.deepEqual(errors, []);
        console.log('PASS 精确变换 ' + name);
      } catch (error) {
        await page.screenshot({ path: path.join(output, name + '-failure.png'), fullPage: true }).catch(() => {});
        throw error;
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
