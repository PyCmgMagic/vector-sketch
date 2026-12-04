const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const { shape, drawing, editor } = require('./browser/helpers.cjs');
const url = process.argv[2] || 'http://127.0.0.1:5173';
const output = path.resolve('test-results/precision-gestures');
const close = (actual, expected, message, tolerance = 0.02) =>
  assert(Math.abs(actual - expected) <= tolerance, `${message}: ${actual} != ${expected}`);

async function geometry(ui, id = 'a') {
  return ui.node(id).evaluate(node => {
    const rect = node.querySelector('rect');
    return Object.fromEntries(['x', 'y', 'width', 'height'].map(key => [key, Number(rect.getAttribute(key))]));
  });
}
async function ready(page, ui, fixture) {
  await ui.load(fixture);
  await ui.node('a').click();
  const panel = page.getByRole('complementary', { name: '属性检视器' });
  if (await panel.isVisible()) await ui.action('属性面板');
  await ui.focusCanvas(); await page.keyboard.press('Control+1');
  await ui.action('适应画布');
  await ui.focusCanvas(); await page.keyboard.press('Control+1');
  await ui.clearNotices();
}
async function pressNode(page, ui) {
  const box = await ui.node('a').boundingBox();
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(point.x, point.y); await page.mouse.down();
  return point;
}

const paint = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));

async function verifyInterruptedDrag(browser, kind) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const ui = editor(page, output);
  try {
    await page.goto(url); await ui.canvas.waitFor();
    await ready(page, ui, drawing('中断拖拽-' + kind, [shape('a', 101.25, 103.75, 160, 80)]));
    const baseline = await ui.save(); await ui.clearNotices();
    const pointer = ui.canvas.evaluate(node => new Promise(resolve =>
      node.addEventListener('pointerdown', event => resolve(event.pointerId), { once: true })));
    const p = await pressNode(page, ui); const pointerId = await pointer;
    await page.mouse.move(p.x + 27.5, p.y + 18.25); await paint(page);
    assert.notEqual((await geometry(ui)).x, baseline.elements[0].x, kind + ' starts with a real edit');
    if (kind === 'pointercancel') await ui.canvas.dispatchEvent('pointercancel', { pointerId, pointerType: 'mouse', bubbles: true });
    else if (kind === 'lostcapture') await ui.canvas.evaluate((node, id) => node.releasePointerCapture(id), pointerId);
    else await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    // A platform loss may deliver lostpointercapture at the next input boundary.
    await page.mouse.move(p.x + 71.5, p.y + 33.25); await page.mouse.up(); await paint(page);
    assert.equal(await ui.canvas.getAttribute('data-mode'), 'idle');
    const canceled = await ui.save();
    assert.deepEqual(canceled.elements, baseline.elements, kind + ' rolls back and ignores late movement/release');
    await ui.focusCanvas(); await page.keyboard.press('Control+z');
    assert.equal(await ui.node('a').count(), 0, kind + ' leaves no extra undo entry');
    await page.keyboard.press('Control+Shift+z');
    assert.deepEqual(await geometry(ui), { x: 101.25, y: 103.75, width: 160, height: 80 });
  } finally { await page.close(); }
}

async function verifyShiftSelection(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const ui = editor(page, output);
  try {
    await page.goto(url); await ui.canvas.waitFor();
    await ready(page, ui, drawing('多选约束拖拽', [shape('a', 101.25, 103.75, 160, 80), shape('b', 401.25, 203.75, 160, 80)]));
    await ui.node('b').click({ modifiers: ['Shift'] });
    assert.equal(await ui.canvas.locator('[data-selection-transform]').count(), 1, 'Shift click creates a multi-selection');
    const a = await geometry(ui), b = await geometry(ui, 'b');
    await page.keyboard.down('Shift');
    const p = await pressNode(page, ui);
    await page.mouse.move(p.x + 42.25, p.y + 11.5); await paint(page);
    close((await geometry(ui)).x, a.x + 42.25, 'Selected first object follows constrained drag');
    close((await geometry(ui, 'b')).x, b.x + 42.25, 'Shift does not deselect the pressed member');
    close((await geometry(ui)).y, a.y, 'First member keeps its original y');
    close((await geometry(ui, 'b')).y, b.y, 'Second member keeps its original y');
    const liveA = await geometry(ui), liveB = await geometry(ui, 'b');
    await page.mouse.up(); await page.keyboard.up('Shift'); await paint(page);
    assert.equal(await ui.canvas.locator('[data-selection-transform]').count(), 1, 'Release keeps the multi-selection');
    assert.deepEqual(await geometry(ui), liveA); assert.deepEqual(await geometry(ui, 'b'), liveB);
    assert(!Number.isInteger(liveA.x), 'Fixture exercises an actual fractional committed position');
    const saved = await ui.save(); close(saved.elements[0].x, liveA.x, 'Fractional drag persists in project files');
    await ui.focusCanvas(); await page.keyboard.press('Control+z');
    assert.deepEqual(await geometry(ui), a); assert.deepEqual(await geometry(ui, 'b'), b);
  } finally { await page.close(); }
}

async function verifyStickySnap(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const ui = editor(page, output);
  try {
    await page.goto(url); await ui.canvas.waitFor();
    const fixture = drawing('相邻参考线', [shape('a', 80, 100, 20, 20), shape('left', 99, 160, 0, 20), shape('right', 101, 200, 0, 20)]);
    await ready(page, ui, { ...fixture, canvas: { ...fixture.canvas, snapEnabled: true } });
    for (let step = 0; step < 10 && !(await ui.button('放大').isDisabled()); step++) await ui.button('放大').click();
    assert.equal(await ui.button('重置为 100%').innerText(), '500%');
    const p = await pressNode(page, ui);
    for (const x of [99.99, 100.01, 99.95, 100.1]) {
      await page.mouse.move(p.x + (x - 80) * 5, p.y); await paint(page);
      close((await geometry(ui)).x, 99, '500% neighboring guides retain the first snap');
    }
    await page.mouse.move(p.x + (101.01 - 80) * 5, p.y); await paint(page);
    close((await geometry(ui)).x, 101, 'Moving past 10 screen px releases the old guide');
    await page.mouse.up(); await paint(page);
    close((await geometry(ui)).x, 101, 'Release preserves the final snapped result');
  } finally { await page.close(); }
}

async function verifyGroupedChildShiftSelection(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const ui = editor(page, output);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(url); await ui.canvas.waitFor();
    await ready(page, ui, drawing('组内单选恢复整组选区', [shape('a', 101.25, 103.75, 160, 80), shape('b', 401.25, 203.75, 160, 80)]));
    await ui.focusCanvas(); await page.keyboard.press('Control+a'); await page.keyboard.press('Control+g');
    await ui.showLayers();
    const layers = page.getByRole('complementary', { name: '图层大纲', exact: true });
    const expand = layers.getByRole('button', { name: /^展开 / });
    if (await expand.count()) await expand.first().click();
    const layerA = layers.getByRole('button', { name: 'a（矩形）', exact: true });
    const layerB = layers.getByRole('button', { name: 'b（矩形）', exact: true });
    await layerA.click();
    assert.equal(await layerA.getAttribute('aria-pressed'), 'true');
    assert.equal(await layerB.getAttribute('aria-pressed'), 'false', 'Layer child selection bypasses its group');
    assert.equal(await ui.canvas.locator('[data-selection-transform]').count(), 0);
    const a = await geometry(ui), b = await geometry(ui, 'b');
    await ui.node('a').click({ modifiers: ['Shift'] });
    assert.equal(await layerA.getAttribute('aria-pressed'), 'true');
    assert.equal(await layerB.getAttribute('aria-pressed'), 'true', 'Shift clicking the already selected child expands to its group');
    assert.equal(await ui.canvas.locator('[data-selection-transform]').count(), 1);
    await page.keyboard.down('Shift');
    const p = await pressNode(page, ui);
    await page.mouse.move(p.x + 28.25, p.y + 11); await paint(page);
    close((await geometry(ui)).x, a.x + 28.25, 'Grouped child A moves');
    close((await geometry(ui, 'b')).x, b.x + 28.25, 'Grouped child B moves by the same amount');
    close((await geometry(ui)).y, a.y, 'Group axis lock preserves A y');
    close((await geometry(ui, 'b')).y, b.y, 'Group axis lock preserves B y');
    await page.mouse.up(); await page.keyboard.up('Shift'); await paint(page);
    assert.equal(await layerA.getAttribute('aria-pressed'), 'true');
    assert.equal(await layerB.getAttribute('aria-pressed'), 'true');
    await ui.focusCanvas(); await page.keyboard.press('Control+z');
    assert.deepEqual(await geometry(ui), a); assert.deepEqual(await geometry(ui, 'b'), b);
    assert.equal(await layers.getByRole('button', { name: /^选择分组 / }).count(), 1, 'Undo preserves the previously created group');
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}

(async () => {
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const ui = editor(page, output);
  try {
    await page.goto(url); await ui.canvas.waitFor();
    const fixture = drawing('精准拖拽', [shape('a', 101.25, 103.75, 160, 80), shape('b', 501.25, 303.75, 160, 80)]);
    await ready(page, ui, fixture);
    const before = await geometry(ui);
    let p = await pressNode(page, ui);
    await page.mouse.move(p.x + 2, p.y + 1); await page.mouse.up();
    assert.deepEqual(await geometry(ui), before, 'Small pointer jitter does not edit geometry');
    await ui.focusCanvas(); await page.keyboard.press('Control+z');
    assert.equal(await ui.node('a').count(), 0, 'Click adds no undo step after importing');
    await page.keyboard.press('Control+Shift+z'); await ui.node('a').click();

    p = await pressNode(page, ui);
    await page.mouse.move(p.x + 40, p.y + 12);
    close((await geometry(ui)).y, before.y + 12, 'Free drag');
    await page.keyboard.down('Shift');
    close((await geometry(ui)).y, before.y, 'Stationary Shift immediately constrains the drag');
    await page.mouse.move(p.x + 40, p.y + 70);
    close((await geometry(ui)).y, before.y, 'Locked axis does not oscillate at diagonals');
    await page.keyboard.up('Shift');
    close((await geometry(ui)).y, before.y + 70, 'Stationary release restores free movement');
    await page.keyboard.press('Control+a');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Control+1');
    const live = await geometry(ui);
    await page.mouse.up();
    assert.deepEqual(await geometry(ui), live, 'Release preserves subpixel position');
    assert.deepEqual(await geometry(ui, 'b'), { x: 501.25, y: 303.75, width: 160, height: 80 }, 'Hotkeys cannot change the active drag selection');
    await ui.focusCanvas(); await page.keyboard.press('Control+z');
    assert.deepEqual(await geometry(ui), before, 'A complete drag undoes in one step');
    await page.keyboard.press('Control+Shift+z');
    assert.deepEqual(await geometry(ui), live);

    p = await pressNode(page, ui);
    await page.mouse.move(p.x + 31, p.y + 23);
    await page.keyboard.press('Escape'); await page.mouse.up();
    assert.deepEqual(await geometry(ui), live, 'Escape rolls back captured movement');

    await ready(page, ui, drawing('吸附与约束', fixture.elements, {
      canvas: { ...fixture.canvas, snapEnabled: true, gridEnabled: true, gridSize: 20 },
    }));
    await page.keyboard.down('Shift');
    p = await pressNode(page, ui);
    await page.mouse.move(p.x + 41, p.y + 12);
    close((await geometry(ui)).y, before.y, 'Grid snapping cannot move the constrained axis');
    close((await geometry(ui)).x, 140, 'Free axis snaps to grid');
    await page.keyboard.down('Alt');
    close((await geometry(ui)).x, before.x + 41, 'Stationary Alt releases snapping');
    await page.keyboard.up('Alt');
    close((await geometry(ui)).x, 140, 'Releasing Alt restores snapping');
    await page.mouse.up(); await page.keyboard.up('Shift');
    const saved = await ui.save();
    close(saved.elements[0].y, before.y, 'Subpixel origin survives save');
    assert.deepEqual(errors, []);
    console.log('PASS 精准拖拽：屏幕阈值、稳定轴锁、即时修饰键、吸附约束、松手精度、单步撤销与取消');
    for (const kind of ['pointercancel', 'lostcapture', 'blur']) await verifyInterruptedDrag(browser, kind);
    console.log('PASS 平台中断：pointercancel/失捕获/失焦完整回滚，迟到事件无修改，无额外撤销步');
    await verifyShiftSelection(browser);
    console.log('PASS Shift 多选拖拽保留选区、相对布局与浮点精度，文件持久化和单步撤销一致');
    await verifyGroupedChildShiftSelection(browser);
    console.log('PASS 图层组内单选后 Shift 点击已选子元素恢复整组选区，约束拖拽同步移动两成员');
    await verifyStickySnap(browser);
    console.log('PASS 500% 相邻参考线保持吸附，微小指针抖动不跳线，越过释放阈值可换目标');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
