const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { clickEditorAction, showLayers } = require('./browser/helpers.cjs');
// npm exec puts Playwright's temporary node_modules/.bin on PATH.
const pathDirs = (process.env.PATH ?? '')
  .split(path.delimiter)
  .filter((dir) => path.basename(dir) === '.bin');
const { chromium } = require(
  require.resolve(process.env.PLAYWRIGHT_MODULE || 'playwright', { paths: [__dirname, ...pathDirs] }),
);
const url = process.argv[2] || process.env.VECTORDRAFT_URL || 'http://127.0.0.1:5173';
function monitorErrors(page) {
  const consoleErrors = [],
    pageErrors = [];
  page.on('console', (entry) => {
    if (entry.type() === 'error') consoleErrors.push(entry.text());
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  return { consoleErrors, pageErrors };
}
// Executed in the browser against rendered SVG bounds.
function allWithinViewport(nodes) {
  if (!nodes.length) return false;
  const viewport = nodes[0].closest('svg').getBoundingClientRect();
  return nodes.every((node) => {
    const rect = node.getBoundingClientRect();
    return (
      rect.left >= viewport.left - 1 &&
      rect.top >= viewport.top - 1 &&
      rect.right <= viewport.right + 1 &&
      rect.bottom <= viewport.bottom + 1
    );
  });
}
async function verifyToolbarMenus(browser, url) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto(url);
    const button = name => page.getByRole('button', { name, exact: true });
    const documentMenu = page.getByRole('menu', { name: '文档菜单', exact: true });
    const focused = locator => locator.evaluate(node => node === document.activeElement);
    const trigger = button('文档菜单');
    await trigger.focus(); await page.keyboard.press('ArrowDown');
    await documentMenu.waitFor();
    assert(await focused(documentMenu.getByRole('menuitem', { name: '新建文档', exact: true })));
    await page.keyboard.press('End');
    assert(await focused(documentMenu.getByRole('menuitem', { name: '导入 Mermaid', exact: true })));
    await page.keyboard.press('ArrowDown');
    assert(await focused(documentMenu.getByRole('menuitem', { name: '新建文档', exact: true })));
    await page.keyboard.press('ArrowUp');
    assert(await focused(documentMenu.getByRole('menuitem', { name: '导入 Mermaid', exact: true })));
    await page.keyboard.press('Home');
    assert(await focused(documentMenu.getByRole('menuitem', { name: '新建文档', exact: true })));
    await page.keyboard.press('Escape'); await documentMenu.waitFor({ state: 'detached' });
    assert(await focused(trigger));
    await page.keyboard.press('ArrowUp'); await documentMenu.waitFor();
    assert(await focused(documentMenu.getByRole('menuitem', { name: '导入 Mermaid', exact: true })));
    const handle = await documentMenu.elementHandle();
    await trigger.focus(); await page.keyboard.press('Enter'); await page.keyboard.press('Enter');
    assert(await handle.evaluate(node => node.isConnected), 'Quick reopen retains the animated menu');
    assert.equal(await trigger.getAttribute('aria-expanded'), 'true');
    await page.getByRole('textbox', { name: '文档标题' }).click();
    await documentMenu.waitFor({ state: 'detached' });
    assert(await focused(page.getByRole('textbox', { name: '文档标题' })));
    await trigger.click(); await documentMenu.waitFor();
    await page.keyboard.press('Tab'); await documentMenu.waitFor({ state: 'detached' });
    assert(await focused(page.getByRole('textbox', { name: '文档标题' })), 'Tab continues after the menu trigger');
    await trigger.click(); await documentMenu.waitFor();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await documentMenu.locator('..').locator('..').evaluate(node => getComputedStyle(node).transitionProperty), 'none');
    await page.keyboard.press('Escape'); await documentMenu.waitFor({ state: 'detached' });
    await page.setViewportSize({ width: 375, height: 812 });
    await button('更多工具').click();
    await page.getByRole('menuitemcheckbox', { name: '抓手', exact: true }).click();
    await page.getByRole('menu').waitFor({ state: 'hidden' });
    assert.equal(await button('更多工具').getAttribute('aria-pressed'), 'true');
    await button('视图菜单').click();
    const viewMenu = page.getByRole('menu', { name: '视图菜单', exact: true });
    for (const name of ['图层面板', '属性面板', '灰度打印预览']) {
      assert(await viewMenu.getByRole('menuitemcheckbox', { name, exact: true }).isVisible());
    }
    for (const name of ['适应画布', '界面配色']) {
      assert(await viewMenu.getByRole('menuitem', { name, exact: true }).isVisible());
    }
    const bounds = await viewMenu.boundingBox();
    assert(bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width <= 375 && bounds.y + bounds.height <= 812);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await viewMenu.getByRole('menuitem', { name: '界面配色', exact: true }).click();
    await viewMenu.waitFor({ state: 'detached' });
    const appearance = page.getByRole('dialog', { name: '界面配色', exact: true });
    await appearance.waitFor();
    assert(await focused(appearance.getByRole('radio', { checked: true })));
    const appearanceHandle = await appearance.elementHandle();
    const viewTrigger = button('视图菜单');
    await viewTrigger.focus(); await page.keyboard.press('Enter'); await page.keyboard.press('Enter');
    assert(await appearanceHandle.evaluate(node => node.isConnected), 'Quick reopen retains the appearance surface');
    assert(await focused(appearance.getByRole('radio', { checked: true })), 'Reopening returns focus to the selected color');
    await page.keyboard.press('Escape'); await appearance.waitFor({ state: 'detached' });
    assert(await focused(viewTrigger));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 375);
    console.log('PASS 文档/视图/更多菜单键盘首尾与循环导航、Escape/外部焦点、菜单/配色快速重开、减少动态效果、375px 完整入口');
  } finally { await context.close(); }
}
async function verifyIsolatedDrafts(browser, url) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const first = await context.newPage();
    const second = await context.newPage();
    const canvas = (page) => page.getByRole('group', { name: '矢量绘图画布' });
    for (const page of [first, second]) {
      await page.goto(url);
      await canvas(page).waitFor();
    }
    async function draw(page, tool, name) {
      const area = await canvas(page).boundingBox();
      await page.keyboard.press(tool);
      await page.mouse.move(area.x + 100, area.y + 160);
      await page.mouse.down();
      await page.mouse.move(area.x + 240, area.y + 255, { steps: 8 });
      await page.mouse.up();
      await canvas(page).locator(`[data-element-id][aria-label^="${name}"]`).waitFor();
    }
    await draw(first, 'r', '矩形');
    await first.waitForFunction(() => JSON.parse(localStorage.getItem('vectordraft:autosave:v1'))?.elements[0]?.type === 'rect');
    await second.reload();
    await canvas(second).waitFor();
    assert.equal(await canvas(second).locator('[data-element-id]').count(), 0);
    await draw(second, 'o', '椭圆');
    await second.waitForFunction(() => JSON.parse(localStorage.getItem('vectordraft:autosave:v1'))?.elements[0]?.type === 'ellipse');
    await first.reload();
    await canvas(first).locator('[data-element-id] > rect').waitFor();
    await second.reload();
    await canvas(second).locator('[data-element-id] > ellipse').waitFor();
    assert.equal(await canvas(first).locator('[data-element-id]').count(), 1);
    assert.equal(await canvas(second).locator('[data-element-id]').count(), 1);
    const reopened = await context.newPage();
    await reopened.goto(url);
    await canvas(reopened).locator('[data-element-id] > ellipse').waitFor();
    console.log('PASS 多标签页草稿独立恢复，新标签页可打开最近保存的共享副本');
  } finally {
    await context.close();
  }
}
async function verifyDraftFailureNotice(browser, url) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 }, acceptDownloads: true,
  });
  try {
    const page = await context.newPage();
    await page.addInitScript(() => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        const blockedKey = document.documentElement?.dataset.blockDraftKey;
        if (blockedKey === 'all' || blockedKey === key) {
          throw new DOMException('Simulated storage quota', 'QuotaExceededError');
        }
        return write.call(this, key, value);
      };
    });
    await page.goto(url);
    const canvas = page.getByRole('group', { name: '矢量绘图画布' });
    const warning = page.getByRole('status').filter({ hasText: /草稿|副本/ });
    const backup = page.getByRole('button', { name: '下载项目文件', exact: true });
    async function draw(tool, blockedKey, offset) {
      await canvas.evaluate((node, key) => {
        node.ownerDocument.documentElement.dataset.blockDraftKey = key;
      }, blockedKey);
      const area = await canvas.boundingBox();
      await page.keyboard.press(tool);
      await page.mouse.move(area.x + 100 + offset, area.y + 170);
      await page.mouse.down();
      await page.mouse.move(area.x + 170 + offset, area.y + 240, { steps: 8 });
      await page.mouse.up();
    }
    await draw('r', 'all', 0);
    await page.getByText(/草稿自动保存失败/).waitFor();
    // The notice must remain actionable after the ordinary toast lifetime.
    await page.waitForTimeout(3600);
    const [download] = await Promise.all([page.waitForEvent('download'), backup.click()]);
    const saved = JSON.parse(await fs.readFile(await download.path(), 'utf8'));
    assert.equal(saved.elements.length, 1);
    assert.equal(saved.elements[0].type, 'rect');
    await canvas.evaluate(node => { delete node.ownerDocument.documentElement.dataset.blockDraftKey; });
    await page.getByRole('button', { name: '重试自动保存' }).click();
    await warning.waitFor({ state: 'hidden' });
    await page.reload();
    await canvas.locator('[data-element-id]').first().waitFor();

    await draw('o', 'vectordraft:autosave:v1', 100);
    await page.getByText(/无法保存供新标签页恢复的副本/).waitFor();
    await draw('d', 'vectordraft:tab-draft:v1', 200);
    await page.getByText(/当前标签页的草稿保存失败/).waitFor();
    await draw('r', '', 300);
    await warning.waitFor({ state: 'hidden' });
    assert.equal(await backup.count(), 0);
    await page.reload();
    await canvas.locator('[data-element-id]').nth(3).waitFor();
    console.log('PASS 草稿写入失败提示、项目文件备份、部分写入及恢复保存');
  } finally {
    await context.close();
  }
}
async function verifyTouchWorkspace(browser, url) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const { consoleErrors, pageErrors } = monitorErrors(page);
  const button = (name) => page.getByRole('button', { name, exact: true });
  const action = name => clickEditorAction(page, name);
  const canvas = page.getByRole('group', { name: '矢量绘图画布' });
  await page.goto(url);
  await canvas.waitFor();
  const area = await canvas.boundingBox();
  assert.equal(area.width, 390);
  assert.equal(await page.getByRole('complementary').count(), 0);
  await action('图层面板');
  await page.getByRole('complementary', { name: '图层大纲' }).waitFor();
  await action('属性面板');
  await page.getByRole('complementary', { name: '属性检视器' }).waitFor();
  assert.equal(await page.getByRole('complementary', { name: '图层大纲' }).count(), 0);
  await action('属性面板');
  await action('切换到暗色主题');
  await action('模板库');
  const dialog = page.getByRole('dialog', { name: '模板库' });
  const bounds = await dialog.boundingBox();
  assert(bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width <= 391 && bounds.y + bounds.height <= 845);
  assert.equal(await dialog.evaluate((el) => el.closest('[data-theme]').dataset.theme), 'dark');
  await page
    .getByRole('button', { name: /^一键载入/ })
    .last()
    .tap();
  await dialog.waitFor({ state: 'detached' });
  assert(await canvas.locator('[data-element-id][aria-label]').evaluateAll(allWithinViewport));
  const count = await canvas.locator('[data-element-id][aria-label]').count();
  assert(count > 1);
  await action('快捷键说明');
  await page.keyboard.press('Tab');
  assert(await page.getByRole('dialog').evaluate((el) => el.contains(document.activeElement)));
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), '视图菜单');
  await canvas.tap({ position: { x: 4, y: 4 } });
  await page.keyboard.press('?');
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  assert(await canvas.evaluate((el) => document.activeElement === el));
  await button('矩形').tap();
  const cdp = await context.newCDPSession(page);
  const point = (x, y) => [{ x: area.x + x, y: area.y + y, id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(40, 180) });
  for (let i = 1; i <= 10; i++)
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: point(40 + 8 * i, 180 + 6 * i),
    });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await canvas.locator('[data-element-id][aria-label]').nth(count).waitFor();
  // The first toolbar tap after a drawing gesture must activate the button.
  await button('视图菜单').tap();
  await page.getByRole('menuitem', { name: '切换到暗色主题', exact: true }).tap();
  await page.getByRole('menu').waitFor({ state: 'hidden' });
  await button('视图菜单').tap();
  await page.getByRole('menuitem', { name: '切换到亮色主题', exact: true }).waitFor({ timeout: 5000 });
  await page.keyboard.press('Escape');
  await page.getByRole('menu').waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await page.setViewportSize({ width: 1280, height: 800 });
  await showLayers(page);
  await page.getByRole('complementary', { name: '图层大纲' }).waitFor();
  await page.getByRole('complementary', { name: '属性检视器' }).waitFor();
  assert.deepEqual(consoleErrors, []);
  assert.deepEqual(pageErrors, []);
  await context.close();
  console.log(
    'PASS 390×844 触屏绘制、浮动侧栏、暗色模板、视口适配、键盘焦点与减少动态效果；console.error=0，pageerror=0',
  );
}
(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    acceptDownloads: true,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const { consoleErrors, pageErrors } = monitorErrors(page);
  const mark = (message) => console.log('PASS', message);
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'vectordraft-result-'));
  const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' });
  const action = name => clickEditorAction(page, name);
  const key = (shortcut) => page.keyboard.press(shortcut);
  const canvas = page.getByRole('group', { name: '矢量绘图画布' });
  const elements = canvas.locator('g[data-element-id][aria-label]');
  async function download(trigger) {
    const [downloadedFile] = await Promise.all([page.waitForEvent('download'), trigger()]);
    const savedFile = path.join(folder, downloadedFile.suggestedFilename());
    await downloadedFile.saveAs(savedFile);
    assert.equal(await downloadedFile.failure(), null);
    return savedFile;
  }
  async function save(keyboard = true) {
    return JSON.parse(
      await fs.readFile(
        await download(() => (keyboard ? key('Control+s') : action('保存文件'))),
        'utf8',
      ),
    );
  }
  async function open(trigger, file) {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), trigger()]);
    await chooser.setFiles(file);
  }
  const onCanvas = async (x, y, action = 'click') => {
    const canvasBounds = await canvas.boundingBox();
    await page.mouse[action](canvasBounds.x + x + 264, canvasBounds.y + y + 88);
  };
  async function pathOnCanvas(points) {
    const canvasBounds = await canvas.boundingBox();
    const [start, ...rest] = points;
    await page.mouse.move(canvasBounds.x + start[0] + 264, canvasBounds.y + start[1] + 88);
    await page.mouse.down();
    for (const [x, y] of rest) await page.mouse.move(canvasBounds.x + x + 264, canvasBounds.y + y + 88, { steps: 8 });
    await page.mouse.up();
  }
  async function elementCount(n) {
    await page.waitForFunction(
      (n) =>
        document.querySelectorAll('svg[aria-label="矢量绘图画布"] g[data-element-id][aria-label]').length ===
        n,
      n,
    );
  }
  // Keep the fixture's world coordinates while drawing in the clear area
  // between the floating layer/inspector panels and below the toolbar islands.
  async function positionWorkingArea() {
    await canvas.focus();
    await page.keyboard.down('Space');
    await page.mouse.move(1000, 600); await page.mouse.down();
    await page.mouse.move(1264, 688, { steps: 8 }); await page.mouse.up();
    await page.keyboard.up('Space');
  }
  const center = async (loc) => {
    const bounds = await loc.boundingBox();
    return [bounds.x + bounds.width / 2, bounds.y + bounds.height / 2];
  };
  async function dragHandle(name, dx, dy) {
    const handleCenter = await center(canvas.locator('[data-handle="' + name + '"]'));
    await page.mouse.move(...handleCenter);
    await page.mouse.down();
    await page.mouse.move(handleCenter[0] + dx, handleCenter[1] + dy, { steps: 12 });
    await page.mouse.up();
  }
  try {
    console.log('Browser', browser.version(), 'reports', folder);
    await page.goto(url);
    await canvas.waitFor();
    assert((await canvas.boundingBox()).width > 700);
    await elementCount(0);
    await positionWorkingArea(); await showLayers(page);
    await action('切换到暗色主题');
    const paper = () => canvas.evaluate((svg) => getComputedStyle(svg).backgroundColor);
    assert.equal(await paper(), 'rgb(17, 24, 39)');
    await button('文本').click();
    await onCanvas(60, 50);
    await page.getByRole('textbox', { name: '编辑文本', exact: true }).fill('暗底文字');
    await key('Control+Enter');
    await key('l');
    await pathOnCanvas([
      [80, 160],
      [210, 190],
    ]);
    const samples = await save();
    assert.equal(samples.elements.find((el) => el.type === 'text').color.toUpperCase(), '#FFFFFF');
    assert.equal(samples.elements.find((el) => el.type === 'line').style.stroke.toUpperCase(), '#FFFFFF');
    await action('切换到亮色主题');
    assert.equal(await paper(), 'rgb(17, 24, 39)');
    assert.deepEqual((await save()).elements, samples.elements);
    page.once('dialog', (dialog) => dialog.accept());
    await action('新建文档');
    await elementCount(0);
    await positionWorkingArea();
    mark('空白暗色纸、新文字/线条墨色、切主题保留作品纸色、新建文档');

    await button('矩形').click();
    await pathOnCanvas([
      [100, 100],
      [240, 180],
    ]);
    await elementCount(1);
    await key('o');
    await pathOnCanvas([
      [400, 100],
      [540, 180],
    ]);
    await elementCount(2);
    await key('d');
    await pathOnCanvas([
      [640, 230],
      [740, 310],
    ]);
    await elementCount(3);
    await key('l');
    await pathOnCanvas([
      [70, 370],
      [250, 380],
    ]);
    await elementCount(4);
    await key('p');
    await pathOnCanvas([
      [350, 350],
      [370, 320],
      [400, 380],
      [460, 345],
    ]);
    await elementCount(5);
    await key('a');
    await pathOnCanvas([
      [240, 140],
      [400, 140],
    ]);
    await elementCount(6);
    await key('v');
    await button(/（箭头）$/).click();
    await page.getByLabel('路由模式').selectOption('orthogonal');
    const originalArrow = (await save(false)).elements.find((e) => e.type === 'arrow');
    assert(
      originalArrow.startBinding && originalArrow.endBinding && originalArrow.routeMode === 'orthogonal',
      JSON.stringify(originalArrow),
    );
    await key('t');
    await onCanvas(85, 240);
    await page.getByRole('textbox', { name: '编辑文本', exact: true }).fill('本地验收\nVectorDraft');
    await key('Control+Enter');
    await elementCount(7);
    await onCanvas(160, 140, 'dblclick');
    await page.getByRole('textbox', { name: '编辑图形标签' }).fill('输入');
    await key('Control+Enter');
    assert((await elements.allTextContents()).join('').includes('VectorDraft'));
    mark('7 种元素、双行文本、形状标签、双端锚点和正交路由');
    await key('v');
    await pathOnCanvas([
      [150, 150],
      [190, 205],
    ]);
    const moved = await save(),
      movedArrow = moved.elements.find((e) => e.type === 'arrow');
    assert.notDeepEqual(originalArrow.startPoint, movedArrow.startPoint);
    assert.deepEqual(originalArrow.startBinding, movedArrow.startBinding);
    await key('Control+z');
    assert.deepEqual(
      (await save()).elements.find((e) => e.type === 'arrow').startPoint,
      originalArrow.startPoint,
    );
    await key('Control+y');
    assert.deepEqual(
      (await save()).elements.find((e) => e.type === 'arrow').startPoint,
      movedArrow.startPoint,
    );
    mark('移动时锚点跟随、多步拖拽单次撤销与重做');
    await button(/（矩形）$/).click();
    await dragHandle('rotate', 35, 20);
    const fixedBefore = await center(canvas.locator('[data-handle="nw"]'));
    await dragHandle('se', 36, 45);
    const fixedAfter = await center(canvas.locator('[data-handle="nw"]'));
    const drift = Math.hypot(fixedAfter[0] - fixedBefore[0], fixedAfter[1] - fixedBefore[1]);
    assert(drift < 0.05, 'precise resize keeps the fixed anchor: ' + drift);
    const rotated = (await save()).elements.find((e) => e.type === 'rect');
    assert(Math.abs(rotated.rotation) > 1 && rotated.width !== 140);
    assert([rotated.x, rotated.y, rotated.width, rotated.height, rotated.rotation].every(Number.isFinite));
    mark('旋转与对角固定缩放，屏幕漂移 ' + drift.toFixed(6) + ' px');
    await button(/（矩形）$/).click();
    await button(/（椭圆）$/).click({ modifiers: ['Shift'] });
    await key('Control+g');
    await button(/^选择分组 /).waitFor();
    await key('Control+z');
    await button(/^选择分组 /).waitFor({ state: 'detached' });
    await key('Control+Shift+z');
    await button(/^选择分组 /).waitFor();
    await button(/^折叠 /).click();
    await button(/^展开 /).click();
    mark('成组、分组折叠、撤销重做');
    await button(/（菱形）$/).dblclick();
    const rename = page.getByRole('textbox', { name: '图层名称' });
    await rename.fill('决策节点');
    await rename.press('Enter');
    await button('隐藏 决策节点').click();
    await elementCount(6);
    await button('显示 决策节点').click();
    await elementCount(7);
    await button('锁定 决策节点').click();
    await button('决策节点（菱形）').click();
    await key('Delete');
    await elementCount(7);
    await button('解锁 决策节点').click();
    await button('决策节点（菱形）').click();
    await button('置顶').click();
    assert.equal((await save()).elements.at(-1).name, '决策节点');
    await page.getByRole('searchbox').fill('决策节点');
    assert.equal(await page.locator('ul[aria-label="图层列表"] li').count(), 1);
    await page.getByRole('searchbox').fill('');
    await button('决策节点（菱形）').click();
    await key('ControlOrMeta+c');
    await key('ControlOrMeta+v');
    await elementCount(8);
    await key('Delete');
    await elementCount(7);
    mark('图层重命名、显隐、锁定、防误删、置顶、搜索、复制粘贴');
    const canvasBounds = await canvas.boundingBox();
    await page.mouse.click(canvasBounds.x + 690 + 264, canvasBounds.y + 270 + 88, { button: 'right' });
    await page.getByRole('menuitem', { name: '仅导出选中项' }).click();
    assert(await page.getByRole('radio', { name: '仅选中对象' }).isChecked());
    await key('Escape');
    await action('快捷键说明');
    await page.getByRole('dialog', { name: '键盘快捷键' }).waitFor();
    await key('Escape');
    const changeTheme = async (expected) => {
      await action(expected === 'dark' ? '切换到暗色主题' : '切换到亮色主题');
      const themed = await page
        .locator('[data-theme]')
        .evaluateAll((nodes) => nodes.map((x) => x.dataset.theme));
      assert(themed.length > 0 && themed.every((x) => x === expected));
    };
    await changeTheme('dark');
    const darkChrome = await page
      .locator('.editor-document-island')
      .first()
      .evaluate((e) => getComputedStyle(e).backgroundColor);
    await action('快捷键说明');
    assert.equal(
      await page.getByRole('dialog').evaluate((e) => e.closest('[data-theme]').dataset.theme),
      'dark',
    );
    await key('Escape');
    await changeTheme('light');
    assert.notEqual(
      await page
        .locator('.editor-document-island')
        .first()
        .evaluate((e) => getComputedStyle(e).backgroundColor),
      darkChrome,
    );
    mark('右键选区导出、快捷键面板、亮暗主题与浮层继承');
    const savedPath = await download(() => action('保存文件'));
    const saved = JSON.parse(await fs.readFile(savedPath, 'utf8'));
    assert.equal(saved.elements.length, 7);
    assert(savedPath.endsWith('.vdraft.json'));
    const templateSizes = [];
    for (let i = 0; i < 6; i++) {
      await action('模板库');
      const library = page.getByRole('dialog', { name: '模板库' });
      await library.waitFor();
      const cards = library.locator('article');
      assert.equal(await cards.count(), 6);
      const card = cards.nth(i);
      const name = await card.getByRole('heading').textContent();
      await card.getByRole('button', { name: /^一键载入/ }).click();
      const fit = await canvas.locator(':scope > g[transform]').getAttribute('transform');
      assert(!fit.endsWith('scale(1)') || !fit.startsWith('translate(0 0)'));
      const withinViewport = await elements.evaluateAll(allWithinViewport);
      assert(withinViewport, 'template ' + i + ' auto fit');
      const count = await elements.count();
      assert(count > 0, name + ' should show a drawing');
      assert.equal(await elements.evaluateAll(nodes => nodes.filter(node => !node.querySelector(
        ':scope > rect, :scope > ellipse, :scope > polygon, :scope > path',
      )).length), 0, name + ' should render geometry for every object');
      templateSizes.push(count);
      await key('Control+0');
      assert.equal(await canvas.locator(':scope > g[transform]').getAttribute('transform'), fit);
      await page.waitForFunction(expected => {
        const draft = document.querySelector('svg[data-mode]')?.ownerDocument.defaultView?.sessionStorage.getItem('vectordraft:tab-draft:v1');
        return draft && JSON.parse(draft).name === expected;
      }, name);
      await page.reload();
      await elementCount(count);
      assert.deepEqual(pageErrors, []);
    }
    mark('6 套模板载入、完整图形渲染、视口适配及刷新恢复 ' + JSON.stringify(templateSizes));
    await open(() => key('Control+o'), savedPath);
    await elementCount(7);
    const reopened = await save();
    assert.deepEqual(reopened.elements, saved.elements);
    assert.deepEqual(reopened.groups, saved.groups);
    assert.deepEqual(reopened.canvas, saved.canvas);
    await open(() => action('打开文件'), {
      name: 'broken.vdraft.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{'),
    });
    await page.getByRole('alert').filter({ hasText: 'JSON 格式错误' }).waitFor();
    assert.deepEqual((await save()).elements, saved.elements);
    await open(() => action('打开文件'), savedPath);
    await elementCount(7);
    mark('保存按钮/快捷键下载、按钮/快捷键打开、JSON 结构往返、损坏文件保护和 Toast');
    const blank = {
      ...saved,
      name: '空白项目',
      canvas: { ...saved.canvas, background: '#DDEEFF' },
      elements: [],
      groups: {},
    };
    await open(() => action('打开文件'), {
      name: 'blank.vdraft.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(blank)),
    });
    await elementCount(0);
    await key('Control+z');
    await elementCount(saved.elements.length);
    const recovered = await save();
    assert.deepEqual(
      [recovered.name, recovered.canvas, recovered.elements, recovered.groups],
      [saved.name, saved.canvas, saved.elements, saved.groups],
    );
    await key('Control+y');
    await elementCount(0);
    const redone = await save();
    assert.deepEqual([redone.name, redone.canvas, redone.groups], [blank.name, blank.canvas, blank.groups]);
    await key('Control+z');
    await elementCount(saved.elements.length);
    mark('打开空白项目后可撤销并重做，恢复标题、画布、图形和分组');
    async function dropProjects(files) {
      const transfer = await page.evaluateHandle(entries => {
        const data = new DataTransfer();
        for (const [name, contents] of entries) {
          data.items.add(new File([contents], name, { type: 'application/json' }));
        }
        return data;
      }, files);
      try {
        await canvas.dispatchEvent('drop', { dataTransfer: transfer });
      } finally {
        await transfer.dispose();
      }
    }
    const dropped = JSON.stringify({ ...blank, name: '拖入的空白项目' });
    await dropProjects([['first.vdraft.json', dropped], ['second.vdraft.json', dropped]]);
    await page.getByRole('alert').filter({ hasText: '一次只能拖入一个项目文件' }).waitFor();
    await elementCount(saved.elements.length);
    await dropProjects([['drawing.VDRAFT.JSON', dropped]]);
    await elementCount(0);
    const title = page.getByRole('textbox', { name: '文档标题' });
    assert.equal(await title.inputValue(), '拖入的空白项目');
    await key('Control+z');
    await elementCount(saved.elements.length);
    assert.equal(await title.inputValue(), saved.name);
    mark('拖入单个项目可打开并撤销，拒绝一次拖入多个项目文件');
    await button('导出').click();
    const svg = await fs.readFile(await download(() => button('下载 SVG').click()), 'utf8');
    const svgInfo = await page.evaluate((src) => {
      const doc = new DOMParser().parseFromString(src, 'image/svg+xml');
      return {
        w: Number(doc.documentElement.getAttribute('width')),
        h: Number(doc.documentElement.getAttribute('height')),
        text: doc.documentElement.textContent,
        markers: doc.querySelectorAll('marker').length,
        errors: doc.querySelectorAll('parsererror,[data-handle]').length,
      };
    }, svg);
    assert(
      svgInfo.w > 0 &&
        svgInfo.h > 0 &&
        svgInfo.markers > 0 &&
        svgInfo.errors === 0 &&
        svgInfo.text.includes('VectorDraft'),
    );
    await page.getByText('PNG 位图', { exact: true }).click();
    const png = await fs.readFile(await download(() => button('下载 PNG').click()));
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16), Math.round(svgInfo.w * 2));
    assert.equal(png.readUInt32BE(20), Math.round(svgInfo.h * 2));
    const decoded = await page.evaluate(async (data) => {
      const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob());
      const bitmapCanvas = document.createElement('canvas');
      bitmapCanvas.width = bitmap.width;
      bitmapCanvas.height = bitmap.height;
      const rasterContext = bitmapCanvas.getContext('2d');
      rasterContext.drawImage(bitmap, 0, 0);
      return rasterContext
        .getImageData(0, 0, bitmapCanvas.width, bitmapCanvas.height)
        .data.some((v, i) => i % 4 === 3 && v > 0);
    }, png.toString('base64'));
    assert(decoded);
    await key('Escape');
    mark(
      'SVG 可解析、含文字和 marker；PNG 解码、有非透明像素、2x 尺寸 ' +
        png.readUInt32BE(16) +
        '×' +
        png.readUInt32BE(20),
    );
    await page.waitForFunction(
      () => JSON.parse(sessionStorage.getItem('vectordraft:tab-draft:v1') || 'null')?.elements.length === 7,
    );
    await page.reload();
    await elementCount(7);
    const restored = await save();
    assert.deepEqual(restored.elements, saved.elements);
    assert.deepEqual(restored.groups, saved.groups);
    mark('刷新恢复自动草稿');
    assert.deepEqual(consoleErrors, []);
    assert.deepEqual(pageErrors, []);
    mark('console.error=0，pageerror=0');
    await verifyToolbarMenus(browser, url);
    await verifyTouchWorkspace(browser, url);
    await verifyIsolatedDrafts(browser, url);
    await verifyDraftFailureNotice(browser, url);
  } catch (e) {
    await fs.mkdir('test-results', { recursive: true });
    await page.screenshot({ path: 'test-results/acceptance-failure.png', fullPage: true }).catch(() => {});
    console.error('FAIL', e);
    console.error('UI', (await page.locator('body').innerText()).slice(0, 2200));
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
