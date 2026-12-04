const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const { drawing, editor, shape } = require('./browser/helpers.cjs');

const output = path.resolve('test-results/command-palette');
const fixture = () => drawing('命令菜单验收', [
  shape('start', 80, 100, 160, 80, '订单开始'),
  shape('finish', 340, 100, 160, 80, '订单完成'),
  { ...shape('locked', 600, 100, 160, 80, '已锁定对象'), locked: true },
]);

async function verifyPendingOpen(browser, url, errors) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage(); page.setDefaultTimeout(10000);
  page.on('pageerror', error => errors.push(error.message));
  const chunk = /\/CommandPalette(?:-[^/]+\.js|\.tsx)(?:\?.*)?$/;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route(chunk, async route => { await gate; await route.continue().catch(() => {}); });
  const trigger = page.getByRole('button', { name: '命令菜单', exact: true });
  const title = page.getByRole('textbox', { name: '文档标题' });
  const canvas = page.getByRole('group', { name: '矢量绘图画布' });
  const focused = locator => locator.evaluate(element => element === document.activeElement);
  const expanded = value => trigger.and(page.locator(`[aria-expanded="${value}"]`)).waitFor();
  async function reopen() { await trigger.click(); await expanded(true); }
  try {
    await page.goto(url); await canvas.waitFor();
    const requested = page.waitForRequest(chunk);
    await reopen(); const request = await requested;
    assert.equal(await page.getByRole('dialog', { name: '命令菜单', exact: true }).count(), 0);
    await trigger.dispatchEvent('keydown', { key: 'Escape', isComposing: true });
    await expanded(true);
    await page.keyboard.press('Escape'); await expanded(false); assert(await focused(trigger));

    await reopen(); await title.click(); await expanded(false);
    assert(await focused(title), 'A click elsewhere cancels loading without stealing its focus');
    await reopen(); await title.focus(); await expanded(false);
    assert(await focused(title), 'Leaving the trigger by focus cancels loading');
    await reopen(); await trigger.click(); await expanded(false); assert(await focused(trigger));
    await canvas.focus(); await page.keyboard.press('Control+k'); await expanded(true);
    await page.keyboard.press('Control+k'); await expanded(false); assert(await focused(trigger));

    // Cancel before releasing the actual chunk; its late completion must never
    // resurrect a dismissed menu or take focus from the trigger.
    await reopen(); await page.keyboard.press('Escape'); await expanded(false);
    const completed = page.waitForResponse(response => response.url() === request.url());
    release(); await (await completed).finished();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await page.getByRole('dialog', { name: '命令菜单', exact: true }).count(), 0);
    await expanded(false); assert(await focused(trigger));
    await reopen(); const query = page.getByRole('combobox', { name: '搜索命令' });
    await query.waitFor(); assert(await focused(query));
    await query.press('Escape');
    await page.getByRole('dialog', { name: '命令菜单', exact: true }).waitFor({ state: 'detached' });
  } catch (error) {
    await page.screenshot({ path: path.join(output, 'pending-failure.png'), fullPage: true }).catch(() => {});
    throw error;
  } finally { release(); await context.close(); }
}

async function verify(url) {
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await context.newPage(); page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const ui = editor(page, output);
  const trigger = ui.button('命令菜单');
  const palette = page.getByRole('dialog', { name: '命令菜单', exact: true });
  const query = page.getByRole('combobox', { name: '搜索命令' });
  const option = id => palette.locator(`[data-command-id="${id}"]`);
  const count = () => ui.canvas.locator('g[data-element-id][aria-label]').count();
  const waitClosed = () => palette.waitFor({ state: 'detached' });
  const focused = locator => locator.evaluate(element => element === document.activeElement);
  async function open() {
    await trigger.click(); await query.waitFor();
    assert(await focused(query));
    assert.equal(await trigger.getAttribute('aria-expanded'), 'true');
    assert.equal(await palette.getAttribute('aria-modal'), 'false');
  }
  async function execute(search) {
    await open(); await query.fill(search); await query.press('Enter'); await waitClosed();
  }
  try {
    await verifyPendingOpen(browser, url, errors);
    await page.goto(url); await ui.canvas.waitFor(); await ui.load(fixture()); await ui.clearNotices();
    await ui.showLayers(); await ui.focusCanvas(); await page.keyboard.press('Control+0');
    await open();
    assert.equal(await palette.getAttribute('id'), await trigger.getAttribute('aria-controls'));
    assert.equal(await page.locator('#root').evaluate(root => root.inert), false);
    assert(await option('delete').isDisabled());
    assert(await option('copy-style').isDisabled());
    await query.fill('  COPY   STYLE ');
    assert.equal(await palette.getByRole('option').count(), 1);
    await query.press('Enter'); assert.equal(await count(), 3); assert.equal(await palette.count(), 1);
    await query.fill('不存在的命令');
    assert.equal(await palette.getByRole('option').count(), 0);
    assert(await palette.getByRole('status').isVisible());
    await query.fill('图层'); await query.press('ArrowDown');
    assert.equal(await query.getAttribute('aria-activedescendant'), null);
    await query.fill('');
    await query.press('ArrowDown');
    const activeId = await query.getAttribute('aria-activedescendant');
    assert(activeId); assert.equal(await page.locator(`[id="${activeId}"]`).getAttribute('aria-disabled'), 'false');
    await query.fill('撤销'); await query.fill('');
    await page.screenshot({ path: path.join(output, 'desktop-light.png'), animations: 'disabled' });
    await query.press('Escape'); await waitClosed(); assert(await focused(trigger));
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false');

    await ui.button('start（矩形）').click();
    await execute('duplicate'); assert.equal(await count(), 4); assert(await focused(trigger));
    await execute('撤销'); assert.equal(await count(), 3);
    await open(); await query.fill('删除');
    await query.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
    assert.equal(await count(), 3); assert.equal(await palette.count(), 1);
    await query.dispatchEvent('keydown', { key: 'Escape', isComposing: true });
    assert.equal(await palette.count(), 1);
    await query.press('Escape'); await waitClosed();

    const title = page.getByRole('textbox', { name: '文档标题' });
    await title.focus(); await title.dispatchEvent('keydown', { key: 'k', ctrlKey: true });
    assert.equal(await palette.count(), 0);
    await ui.focusCanvas(); await ui.canvas.dispatchEvent('keydown', { key: 'k', ctrlKey: true, isComposing: true });
    assert.equal(await palette.count(), 0);
    await ui.node('start').dblclick();
    const inlineText = page.getByRole('textbox', { name: '编辑图形标签' });
    await inlineText.waitFor(); await inlineText.dispatchEvent('keydown', { key: 'k', ctrlKey: true });
    assert.equal(await palette.count(), 0); await inlineText.press('Escape');
    await ui.node('start').click({ button: 'right' });
    const contextMenu = page.getByRole('menu', { name: '元素菜单' });
    await contextMenu.waitFor(); await page.keyboard.press('Control+k');
    assert.equal(await palette.count(), 0, 'Context-menu shortcuts must not stack two popovers');
    assert(await contextMenu.isVisible());
    await page.keyboard.press('Escape'); await contextMenu.waitFor({ state: 'detached' });
    const nodeBounds = await ui.node('start').boundingBox();
    await page.mouse.move(nodeBounds.x + 12, nodeBounds.y + 12); await page.mouse.down();
    await page.mouse.move(nodeBounds.x + 28, nodeBounds.y + 28, { steps: 3 });
    await ui.canvas.dispatchEvent('keydown', { key: 'k', ctrlKey: true });
    assert.equal(await palette.count(), 0, 'A drag transaction must finish before opening the palette');
    await page.mouse.up(); await ui.focusCanvas();
    await page.keyboard.press('Control+k'); await query.waitFor(); assert(await focused(query));
    const panelHandle = await palette.elementHandle();
    await page.keyboard.down('Control'); await page.keyboard.press('k'); await page.keyboard.press('k'); await page.keyboard.up('Control');
    assert(await panelHandle.evaluate(element => element.isConnected), 'Reopening must retain the same animated panel');
    assert.equal(await trigger.getAttribute('aria-expanded'), 'true'); assert(await focused(query));
    await query.press('Escape'); await waitClosed();

    await open(); await title.click(); await waitClosed(); assert(await focused(title), 'Outside clicks keep their destination focus');
    await open(); await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await palette.evaluate(element => getComputedStyle(element).transitionProperty), 'none');
    await query.press('Escape'); await waitClosed();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await open(); await page.keyboard.press('Control+k');
    await page.emulateMedia({ reducedMotion: 'reduce' }); await waitClosed(); assert(await focused(trigger));

    await execute('查找画布');
    const sceneQuery = page.getByRole('searchbox', { name: '查找画布内容' });
    assert(await focused(sceneQuery), 'Search receives focus after palette teardown');
    await sceneQuery.fill('订单'); assert.equal(await page.locator('[data-search-result]').count(), 2);
    await sceneQuery.press('Escape');
    await page.getByRole('tab', { name: /^图层/ }).click(); await ui.button('start（矩形）').click();
    await execute('导出选中');
    const exportDialog = page.getByRole('dialog', { name: '导出图像', exact: true });
    await exportDialog.waitFor();
    assert(await exportDialog.evaluate(element => element.contains(document.activeElement)), 'Export must retain focus');
    assert.equal(await exportDialog.getByRole('radio', { name: '仅选中对象', exact: true }).getAttribute('aria-checked'), 'true');
    await page.keyboard.press('Control+k'); assert.equal(await palette.count(), 0);
    await page.keyboard.press('Escape'); await exportDialog.waitFor({ state: 'detached' }); assert(await focused(trigger));

    await page.setViewportSize({ width: 390, height: 844 });
    await ui.action('切换到暗色主题'); await ui.action('属性面板');
    await execute('打开组件库');
    assert.equal(await page.getByRole('complementary', { name: '属性检视器' }).count(), 0);
    assert(await page.getByRole('complementary', { name: '组件库' }).isVisible());
    await ui.clearNotices(); await open(); await query.fill('图层');
    const bounds = await palette.boundingBox();
    assert(bounds && bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width <= 390 && bounds.y + bounds.height <= 844);
    assert.equal(await palette.getAttribute('data-theme'), 'dark');
    await page.screenshot({ path: path.join(output, 'mobile-dark.png'), animations: 'disabled' });
    await query.press('Escape'); await waitClosed(); assert(await focused(trigger));
    assert.deepEqual(errors, []);
    console.log('PASS 命令菜单延迟加载取消/晚到不抢焦点、正常入口、查询/禁用、Enter/IME、焦点、快速反向开关、减少动态效果、搜索/导出交接、窄屏深色');
  } catch (error) {
    await page.screenshot({ path: path.join(output, 'failure.png'), fullPage: true }).catch(() => {});
    throw error;
  } finally { await browser.close(); }
}

(async () => {
  if (process.argv[2]) { await verify(process.argv[2]); return; }
  const { preview } = await import('vite');
  const server = await preview({ preview: { host: '127.0.0.1', port: 5197, strictPort: false } });
  try {
    const address = server.httpServer.address();
    if (!address || typeof address === 'string') throw new Error('Preview server did not bind a port');
    await verify(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
