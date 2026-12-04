const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const { shape, drawing, editor } = require('./browser/helpers.cjs');

const url = process.argv[2] || 'http://127.0.0.1:5173';
const output = path.resolve('test-results/library-management');
const componentName = 'API 输入模块';

(async () => {
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
  page.on('pageerror', error => errors.push(error.message));
  const ui = editor(page, output);
  const library = page.getByRole('region', { name: '个人组件库', exact: true });
  const popover = page.locator('[data-editor-popover]');
  const key = async value => { await ui.focusCanvas(); await page.keyboard.press(value); };
  const count = async expected => page.waitForFunction(expected =>
    document.querySelector('[aria-label="矢量绘图画布"]')?.querySelectorAll('[data-element-id][aria-label]').length === expected, expected);
  const exportLibrary = async () => JSON.parse((await ui.download(() => library.getByRole('button', { name: '导出', exact: true }).click())).toString('utf8'));
  async function openLibrary(target, targetUi) {
    await targetUi.showLayers();
    await target.getByRole('tab', { name: '组件库', exact: true }).click();
  }
  async function saveSelection(name) {
    await library.getByRole('button', { name: '保存选区', exact: true }).click();
    await page.getByRole('textbox', { name: '组件名称', exact: true }).fill(name);
    await page.getByRole('form', { name: '保存个人组件' }).getByRole('button', { name: '保存', exact: true }).click();
    await popover.waitFor({ state: 'detached' });
    await library.getByRole('button', { name: `插入个人组件 ${name}`, exact: true }).waitFor();
  }
  const updateButton = name => library.getByRole('button', { name: `用选区更新组件 ${name}`, exact: true });
  try {
    await page.goto(url); await ui.canvas.waitFor();
    await ui.load(drawing('旧模块', [shape('old', 100, 100, 140, 70, '旧内容')]));
    await key('Control+a'); await openLibrary(page, ui); await saveSelection(componentName);
    await ui.load(drawing('新模块', [shape('new', 120, 100, 180, 100, '新内容')]));
    await key('Control+a'); await saveSelection('输出模块');

    const search = library.getByRole('searchbox', { name: '搜索组件名称' });
    await search.fill('ａｐｉ');
    assert.equal(await library.getByRole('button', { name: /^插入个人组件/ }).count(), 1);
    assert.equal(await library.getByRole('status').textContent(), '找到 1 个组件，共 2 个');
    await search.fill('新内容');
    await library.getByText('没有匹配的组件', { exact: true }).waitFor();
    assert.equal(await library.getByRole('status').textContent(), '找到 0 个组件，共 2 个');
    await library.getByRole('button', { name: '清空组件搜索' }).click();
    assert(await search.evaluate(el => el === document.activeElement));
    assert.equal(await library.getByRole('button', { name: /^插入个人组件/ }).count(), 2);
    const beforeBundle = await exportLibrary();
    const originalItem = beforeBundle.items.find(item => item.name === componentName);
    console.log('PASS 组件名称搜索、全角/大小写匹配、数量与无结果状态、清空焦点');

    await ui.load(drawing('实例独立', []));
    assert(await updateButton(componentName).isDisabled());
    await library.getByRole('button', { name: `插入个人组件 ${componentName}`, exact: true }).click();
    await library.getByRole('button', { name: '插入个人组件 输出模块', exact: true }).click();
    await count(2);
    const beforeCanvas = await ui.save();
    await key('Control+a');
    // A live pointer transform cannot be captured into the component library.
    const handle = ui.canvas.locator('[data-handle="se"]');
    const box = await handle.boundingBox();
    assert(box);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 12, box.y + box.height / 2 + 12, { steps: 3 });
    assert(await updateButton(componentName).isDisabled());
    assert(await library.getByRole('button', { name: '保存选区', exact: true }).isDisabled());
    await page.mouse.up();
    await key('Control+z');
    await key('Control+a');

    const update = page.getByRole('group', { name: `更新组件 ${componentName}`, exact: true });
    await updateButton(componentName).click();
    await update.getByText('1 个对象 → 2 个对象', { exact: true }).waitFor();
    assert(await update.getByRole('button', { name: '取消' }).evaluate(el => el === document.activeElement));
    assert((await update.textContent()).includes('画布中已插入的对象不受影响'));
    await page.keyboard.press('Escape');
    await popover.waitFor({ state: 'detached' });
    assert(await updateButton(componentName).evaluate(el => el === document.activeElement));
    await updateButton(componentName).click();
    await search.click();
    await popover.waitFor({ state: 'detached' });
    assert(await search.evaluate(el => el === document.activeElement));
    await updateButton(componentName).click();
    await update.getByRole('button', { name: '确认更新' }).click();
    await popover.waitFor({ state: 'detached' });
    const afterBundle = await exportLibrary();
    const replaced = afterBundle.items.find(item => item.id === originalItem.id);
    assert.equal(replaced.name, componentName);
    assert.equal(replaced.fragment.elements.length, 2);
    assert.notEqual(replaced.updatedAt, originalItem.updatedAt);
    assert.equal(afterBundle.items.length, 2);
    assert.deepEqual((await ui.save()).elements, beforeCanvas.elements, 'Updating a component never changes existing canvas instances');
    await library.getByRole('button', { name: `插入个人组件 ${componentName}`, exact: true }).click();
    await count(4);
    await key('Control+z'); await count(2);
    await page.reload(); await ui.canvas.waitFor();
    await openLibrary(page, ui);
    await library.getByRole('button', { name: `插入个人组件 ${componentName}`, exact: true }).click();
    await count(4);
    const restored = await ui.save();
    assert.equal(restored.elements.filter(element => element.label?.text === '旧内容').length, 2);
    assert.equal(restored.elements.filter(element => element.label?.text === '新内容').length, 2);
    console.log('PASS 选区更新保留身份、旧实例独立、刷新与再次插入、画布撤销独立、编辑中禁用');

    // A second real tab exercises the browser's storage event, including a
    // confirmation opened against a revision that has since been renamed.
    await key('Control+a'); await updateButton(componentName).click();
    const other = await context.newPage();
    other.setDefaultTimeout(10000);
    const otherUi = editor(other, output);
    await other.goto(url); await otherUi.canvas.waitFor(); await openLibrary(other, otherUi);
    const otherLibrary = other.getByRole('region', { name: '个人组件库', exact: true });
    await otherLibrary.getByRole('button', { name: `重命名组件 ${componentName}`, exact: true }).click();
    await other.getByRole('textbox', { name: '组件名称', exact: true }).fill('API 已同步模块');
    await other.getByRole('form', { name: '重命名个人组件' }).getByRole('button', { name: '保存', exact: true }).click();
    await other.locator('[data-editor-popover]').waitFor({ state: 'detached' });
    await library.getByRole('button', { name: '插入个人组件 API 已同步模块', exact: true }).waitFor();
    await update.getByRole('button', { name: '确认更新' }).click();
    await popover.getByRole('alert').filter({ hasText: '组件已在其他页面更新' }).waitFor();
    await page.keyboard.press('Escape'); await popover.waitFor({ state: 'detached' });
    await other.close();
    console.log('PASS 跨窗口同步与过期确认冲突保护');

    await page.setViewportSize({ width: 375, height: 812 });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await openLibrary(page, ui);
    for (const theme of ['light', 'dark']) {
      if (theme === 'dark') await ui.action('切换到暗色主题');
      await ui.clearNotices();
      await updateButton('API 已同步模块').click();
      const mobileUpdate = page.getByRole('group', { name: '更新组件 API 已同步模块', exact: true });
      await mobileUpdate.waitFor();
      await popover.evaluate(async el => { await Promise.all(el.getAnimations({ subtree: true }).map(animation => animation.finished.catch(() => {}))); });
      const bounds = await popover.boundingBox();
      assert(bounds.x >= 0 && bounds.x + bounds.width <= 375, 'Update confirmation stays in a 375px viewport');
      assert(bounds.y >= 0 && bounds.y + bounds.height <= 812);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: path.join(output, `library-update-mobile-${theme}.png`) });
      await page.keyboard.press('Escape');
      // Preference changes while a close animation is active must also finish.
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await popover.waitFor({ state: 'detached' });
      assert(await updateButton('API 已同步模块').evaluate(el => el === document.activeElement));
      await page.emulateMedia({ reducedMotion: 'no-preference' });
    }
    assert.deepEqual(errors, []);
    console.log('PASS 375px 深浅主题、减少动态即时切换、Esc/外部点击和焦点恢复，无未捕获异常');
  } catch (error) {
    await page.screenshot({ path: path.join(output, 'failure.png'), fullPage: true }).catch(() => {});
    console.error(error);
    console.error((await page.locator('body').innerText()).slice(0, 1800));
    process.exitCode = 1;
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
