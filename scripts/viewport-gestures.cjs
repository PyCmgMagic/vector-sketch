const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const { drawing, editor, shape } = require('./browser/helpers.cjs');

const output = path.resolve('test-results/viewport-gestures');
let url = process.argv[2] || process.env.VECTORDRAFT_URL;
const fixture = () => drawing('视口手势验收', [shape('source', 100, 100, 120, 80), shape('target', 360, 100, 120, 80)]);
const near = (actual, expected, label) => assert(Math.abs(actual - expected) < 0.05, `${label}: ${actual} vs ${expected}`);
const frame = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const viewport = ui => ui.canvas.locator(':scope > g[transform]').evaluate(node => {
  const matrix = node.transform.baseVal.consolidate().matrix;
  return { zoom: matrix.a, panX: matrix.e, panY: matrix.f };
});
const worldAt = (point, view) => ({ x: (point.x - view.panX) / view.zoom, y: (point.y - view.panY) / view.zoom });
function sameViewport(actual, expected) {
  for (const key of ['zoom', 'panX', 'panY']) near(actual[key], expected[key], key);
}

async function desktop(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await context.newPage(); page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const ui = editor(page, output);
  try {
    await page.goto(url); await ui.canvas.waitFor(); await ui.load(fixture());
    const original = await ui.save(); await ui.clearNotices();
    const minimap = page.getByRole('button', { name: '展开小地图' });
    const mapArtwork = page.locator('svg[aria-label^="小地图"] > g > rect');
    assert.equal(await mapArtwork.count(), 0);
    await minimap.click();
    assert.equal(await mapArtwork.count(), 2);
    await page.getByRole('button', { name: '收起小地图' }).click();
    assert.equal(await mapArtwork.count(), 0);

    const point = { x: 630, y: 420 };
    const box = await ui.canvas.boundingBox();
    await page.mouse.move(box.x + point.x, box.y + point.y);
    const before = await viewport(ui);
    await page.mouse.wheel(36, 84); await frame(page);
    const panned = await viewport(ui);
    near(panned.zoom, before.zoom, 'Plain wheel keeps zoom');
    near(panned.panX, before.panX - 36, 'Horizontal trackpad pan');
    near(panned.panY, before.panY - 84, 'Vertical trackpad pan');
    await page.keyboard.down('Shift'); await page.mouse.wheel(0, 60); await page.keyboard.up('Shift'); await frame(page);
    const shifted = await viewport(ui);
    near(shifted.panX, panned.panX - 60, 'Shift wheel pans horizontally'); near(shifted.panY, panned.panY, 'Shift keeps Y');
    const focusWorld = worldAt(point, shifted);
    await page.keyboard.down('Control'); await page.mouse.wheel(0, -120); await page.keyboard.up('Control'); await frame(page);
    const zoomed = await viewport(ui);
    assert(zoomed.zoom > shifted.zoom);
    near(focusWorld.x * zoomed.zoom + zoomed.panX, point.x, 'Ctrl wheel focal X');
    near(focusWorld.y * zoomed.zoom + zoomed.panY, point.y, 'Ctrl wheel focal Y');
    await ui.canvas.dispatchEvent('wheel', { deltaX: 2, deltaY: 3, deltaMode: 1 }); await frame(page);
    const lines = await viewport(ui);
    near(lines.panX, zoomed.panX - 32, 'Line-mode X'); near(lines.panY, zoomed.panY - 48, 'Line-mode Y');
    await ui.showLayers();
    const layer = await page.getByRole('complementary', { name: '图层大纲' }).boundingBox();
    await page.mouse.move(layer.x + layer.width / 2, layer.y + 150); await page.mouse.wheel(0, 150); await frame(page);
    sameViewport(await viewport(ui), lines);
    const resetCenter = { x: box.width / 2, y: box.height / 2 };
    const resetWorld = worldAt(resetCenter, lines);
    // Dispatch both normal DOM entry points in one task, before the next frame.
    // This deliberately exposes a queued wheel overwriting a later button action.
    await page.evaluate(() => {
      document.querySelector('[aria-label="矢量绘图画布"]').dispatchEvent(new WheelEvent('wheel', {
        deltaY: -120, ctrlKey: true, clientX: 630, clientY: 420, bubbles: true, cancelable: true,
      }));
      document.querySelector('button[aria-label="重置为 100%"]')?.click();
    });
    await frame(page);
    const reset = await viewport(ui);
    near(reset.zoom, 1, 'Explicit reset wins over a queued wheel');
    near(reset.panX, resetCenter.x - resetWorld.x, 'Queued wheel cannot overwrite reset X');
    near(reset.panY, resetCenter.y - resetWorld.y, 'Queued wheel cannot overwrite reset Y');
    await ui.focusCanvas(); await page.keyboard.press('Control+0');
    const node = await ui.node('source').boundingBox();
    await page.mouse.move(node.x + node.width / 2, node.y + node.height / 2); await page.mouse.down();
    await page.mouse.move(node.x + node.width / 2 + 24, node.y + node.height / 2 + 24, { steps: 4 });
    const dragging = await viewport(ui);
    await page.mouse.wheel(0, 80); await frame(page); sameViewport(await viewport(ui), dragging);
    await page.keyboard.press('Escape'); await page.mouse.up();
    assert.deepEqual((await ui.save()).elements, original.elements, 'Navigation and canceled drag leave the document untouched');
    await ui.focusCanvas(); await page.keyboard.press('Control+z');
    assert.equal(await ui.canvas.locator('g[data-element-id][aria-label]').count(), 0, 'Wheel does not add an undo entry');
    await page.keyboard.press('Control+Shift+z');
    assert.equal(await ui.canvas.locator('g[data-element-id][aria-label]').count(), 2);
    assert.deepEqual(errors, []);
    console.log('PASS wheel双轴平移、Shift横移、Ctrl焦点缩放、line单位、侧栏独立滚动、显式重置抢占排队帧、对象拖动期间忽略、无文档/history污染');
  } catch (error) {
    await page.screenshot({ path: path.join(output, 'desktop-failure.png'), fullPage: true }).catch(() => {}); throw error;
  } finally { await context.close(); }
}

async function touch(browser) {
  const context = await browser.newContext({ viewport: { width: 900, height: 800 }, hasTouch: true, isMobile: true, acceptDownloads: true });
  const page = await context.newPage(); page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const ui = editor(page, output);
  const cdp = await context.newCDPSession(page);
  const point = (id, x, y) => ({ id, x, y, radiusX: 2, radiusY: 2, force: 1 });
  async function send(type, touchPoints) { await cdp.send('Input.dispatchTouchEvent', { type, touchPoints }); await frame(page); }
  const count = () => ui.canvas.locator('g[data-element-id][aria-label]').count();
  try {
    await page.goto(url); await ui.canvas.waitFor(); await ui.load(fixture());
    const original = await ui.save(); await ui.clearNotices();
    const first = point(1, 250, 350), second = point(2, 450, 350);
    const initial = await viewport(ui);
    const anchorWorld = worldAt({ x: 350, y: 350 }, initial);
    await send('touchStart', [first]); await send('touchStart', [first, second]);
    await send('touchMove', [point(1, 230, 380), point(2, 530, 380)]);
    const pinched = await viewport(ui);
    near(pinched.zoom, initial.zoom * 1.5, 'Native touch distance ratio');
    near(anchorWorld.x * pinched.zoom + pinched.panX, 380, 'Pinch midpoint X');
    near(anchorWorld.y * pinched.zoom + pinched.panY, 380, 'Pinch midpoint Y');
    // No RAF is queued now. A keyboard reset must still invalidate the held
    // pinch anchor instead of jumping back to its old scale on the next move.
    await page.keyboard.press('Control+1'); await frame(page);
    const resetDuringPinch = await viewport(ui);
    near(resetDuringPinch.zoom, 1, 'Reset during an ongoing pinch');
    await send('touchMove', [point(1, 225, 385), point(2, 535, 385)]);
    sameViewport(await viewport(ui), resetDuringPinch);
    await send('touchEnd', [point(1, 225, 385)]);
    await send('touchMove', [point(1, 280, 430)]);
    sameViewport(await viewport(ui), resetDuringPinch);
    await send('touchEnd', []);
    assert.equal(await count(), 2);

    // A second finger takes ownership from a live object drag and rolls it back.
    await ui.focusCanvas(); await page.keyboard.press('Control+0');
    const node = await ui.node('source').boundingBox();
    const x = node.x + node.width / 2, y = node.y + node.height / 2;
    await send('touchStart', [point(1, x, y)]);
    await send('touchMove', [point(1, x + 30, y + 20)]);
    await send('touchStart', [point(1, x + 30, y + 20), point(2, x + 150, y + 20)]);
    await send('touchMove', [point(1, x + 20, y + 35), point(2, x + 180, y + 35)]);
    await send('touchEnd', []);
    assert.deepEqual((await ui.save()).elements, original.elements, 'Pinch cancels the in-flight object transaction');

    // A third contact freezes navigation until the whole sequence is released.
    await ui.focusCanvas(); await page.keyboard.press('Control+0');
    await send('touchStart', [first]); await send('touchStart', [first, second]);
    await send('touchMove', [point(1, 235, 350), point(2, 465, 350)]);
    const beforeThird = await viewport(ui);
    await send('touchStart', [point(1, 235, 350), point(2, 465, 350), point(3, 580, 500)]);
    await send('touchMove', [point(1, 200, 380), point(2, 500, 380), point(3, 610, 520)]);
    sameViewport(await viewport(ui), beforeThird);
    await send('touchEnd', [point(1, 200, 380), point(2, 500, 380)]);
    await send('touchMove', [point(1, 180, 400), point(2, 520, 400)]);
    sameViewport(await viewport(ui), beforeThird); await send('touchEnd', []);

    // The first finger must not insert text before a two-finger navigation intent.
    await ui.action('文本');
    await send('touchStart', [first]); await send('touchStart', [first, second]);
    await send('touchMove', [point(1, 230, 350), point(2, 470, 350)]); await send('touchEnd', []);
    assert.equal(await count(), 2);
    assert.equal(await page.locator('[data-inline-editor]').count(), 0);

    await ui.action('矩形');
    await send('touchStart', [first]); await send('touchMove', [point(1, 280, 370)]);
    await send('touchStart', [point(1, 280, 370), second]);
    await send('touchMove', [point(1, 260, 385), point(2, 480, 385)]);
    await send('touchCancel', []);
    assert.equal(await count(), 2, 'Native pointercancel removes the unfinished shape');
    assert.equal(await ui.canvas.getAttribute('data-mode'), 'idle');
    // Compatibility taps must work immediately after pinch/cancel.
    await ui.button('选择').tap(); assert.equal(await ui.button('选择').getAttribute('aria-pressed'), 'true');
    await ui.button('矩形').tap();
    await send('touchStart', [point(1, 360, 550)]);
    await send('touchMove', [point(1, 450, 610)]); await send('touchEnd', []);
    assert.equal(await count(), 3, 'The next single-touch gesture draws normally');
    await ui.focusCanvas(); await page.keyboard.press('Control+z');
    assert.equal(await count(), 2, 'Touch drawing remains one undo step');
    assert.deepEqual((await ui.save()).elements, original.elements);
    assert.deepEqual(errors, []);
    console.log('PASS 真实CDP双指缩放/中点平移、落帧后显式重置抢占pinch、抬一指/第三指抑制、拖动回滚、文本/绘图切入、pointercancel、下一次触屏操作与单步撤销');
  } catch (error) {
    await page.screenshot({ path: path.join(output, 'touch-failure.png'), fullPage: true }).catch(() => {}); throw error;
  } finally { await context.close(); }
}

(async () => {
  await fs.mkdir(output, { recursive: true });
  let server;
  if (!url) {
    const { preview } = await import('vite');
    server = await preview({ preview: { host: '127.0.0.1', port: 5197, strictPort: false } });
    url = `http://127.0.0.1:${server.httpServer.address().port}`;
  }
  const browser = await chromium.launch();
  try { await desktop(browser); await touch(browser); }
  finally {
    await browser.close();
    if (server) await new Promise(resolve => server.httpServer.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
