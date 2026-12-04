const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const { shape, drawing, editor, label, style } = require('./browser/helpers.cjs');
const output = path.resolve('test-results/editor-efficiency');
const fixture = () => drawing('查找与编辑', [
  { ...shape('frame', 0, 0, 600, 400, '订单服务'), type: 'frame' },
  { ...shape('module-3', 80, 100, 160, 80, '支付校验'), frameId: 'frame', groupId: 'g' },
  { ...shape('other', 1300, 150, 180, 100, '支付结果'), groupId: 'g' },
  { ...shape('hidden', -1400, -800, 120, 70, '支付归档'), visible: false },
  { ...shape('locked', 100, 1500, 120, 70, '支付锁定'), locked: true },
  { ...shape('wire', 240, 140, 1060, 60), type: 'arrow', style: { ...style, fill: 'none' },
    startPoint: { x: 240, y: 140 }, endPoint: { x: 1300, y: 200 },
    startBinding: { elementId: 'module-3', side: 'right' }, endBinding: { elementId: 'other', side: 'left' },
    startHead: 'none', endHead: 'arrow', routeMode: 'orthogonal', label: label('HTTPS 协议') },
], { groups: { g: { id: 'g', name: '交易分组', collapsed: true } } });

(async () => {
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await context.newPage(); page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const ui = editor(page, output);
  try {
    await page.goto(process.argv[2] || 'http://127.0.0.1:5189'); await ui.canvas.waitFor();
    await ui.load(fixture()); const before = await ui.save();
    await ui.focusCanvas(); await page.keyboard.press('Control+f');
    const query = page.getByRole('searchbox', { name: '查找画布内容' });
    assert(await query.evaluate(el => el === document.activeElement));
    await query.fill('支付');
    const results = page.locator('[data-search-result]');
    assert.equal(await results.count(), 4);
    await query.press('Enter');
    assert.equal(await page.locator('[data-search-highlight]').getAttribute('data-search-highlight'), 'module-3');
    const visible = await ui.node('module-3').boundingBox(), canvas = await ui.canvas.boundingBox();
    assert(visible.x >= canvas.x && visible.x + visible.width <= canvas.x + canvas.width);
    await ui.button('下一个结果').click();
    assert.equal(await page.locator('[data-search-highlight]').getAttribute('data-search-highlight'), 'other');
    await ui.button('定位 hidden').click();
    assert.equal(await ui.node('hidden').count(), 0);
    assert.equal(await page.locator('[data-search-highlight]').getAttribute('data-search-highlight'), 'hidden');
    await ui.button('定位 locked').click();
    assert.equal(await ui.canvas.locator('[data-handle]').count(), 0);
    assert.deepEqual(await ui.save(), before, 'Search must not change the document');
    await ui.focusCanvas(); await page.keyboard.press('Control+z');
    await page.waitForFunction(() => document.querySelector('[aria-label="矢量绘图画布"]')?.querySelectorAll('g[data-element-id][aria-label]').length === 0);
    await page.keyboard.press('Control+Shift+z'); await ui.node('module-3').waitFor();
    await query.fill('https'); assert.equal(await results.count(), 1); await query.press('Enter');
    assert.equal(await page.locator('[data-search-highlight]').getAttribute('data-search-highlight'), 'wire');
    await query.fill('交易分组'); assert.equal(await results.count(), 2);
    await query.fill('不存在的文字'); assert.equal(await results.count(), 0); assert(await ui.button('下一个结果').isDisabled());
    await query.fill('支付');
    await query.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
    assert.equal(await page.locator('[data-search-highlight]').count(), 0);
    await ui.button('定位 module-3').click();
    await ui.clearNotices(); await page.screenshot({ path: path.join(output, 'search-desktop.png') });
    await query.focus(); await query.press('Escape');
    assert.equal(await page.locator('[data-search-highlight]').count(), 0);
    assert(await ui.canvas.evaluate(el => el === document.activeElement));
    await ui.action('切换到暗色主题'); await page.setViewportSize({ width: 390, height: 844 });
    // Let the media-query transition finish closing desktop panels before the
    // next user shortcut opens the mobile search panel.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await ui.focusCanvas(); await page.keyboard.press('Control+f');
    assert.equal(await query.inputValue(), '支付');
    await ui.button('定位 other').click();
    assert.equal(await page.getByRole('complementary', { name: '画布查找' }).count(), 0);
    await page.waitForFunction(() => {
      const canvas = document.querySelector('[aria-label="矢量绘图画布"]').getBoundingClientRect();
      const target = document.querySelector('g[data-element-id="other"][aria-label]').getBoundingClientRect();
      return target.x >= canvas.x && target.right <= canvas.right;
    });
    const mobileTarget = await ui.node('other').boundingBox(), mobileCanvas = await ui.canvas.boundingBox();
    assert(mobileTarget.x >= mobileCanvas.x && mobileTarget.x + mobileTarget.width <= mobileCanvas.x + mobileCanvas.width);
    await page.screenshot({ path: path.join(output, 'search-mobile-dark.png') });
    await page.setViewportSize({ width: 1440, height: 900 });
    await ui.load(drawing('查找清空', [shape('fresh', 0, 0, 100, 100)]));
    await ui.focusCanvas(); await page.keyboard.press('Control+f');
    assert.equal(await query.inputValue(), '');
    assert.deepEqual(errors, []);
    console.log('PASS 正文/分组/连线查找、定位、循环、隐藏锁定保护、不改文件/历史、IME及窄屏暗色');
  } catch (error) {
    await page.screenshot({ path: path.join(output, 'failure.png'), fullPage: true }).catch(() => {});
    console.error(error); process.exitCode = 1;
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
