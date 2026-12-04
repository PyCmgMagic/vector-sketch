const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const { drawing, editor, shape, label } = require('./browser/helpers.cjs');

const output = path.resolve('test-results/drawing-preferences');
const fixture = () => drawing('绘图偏好验收', [
  { ...shape('reference', 40, 80, 180, 100), name: '仅属于参考图形', cornerRadius: 18,
    style: { stroke: '#6D28D9', fill: '#EDE9FE', strokeWidth: 5, strokeDash: 'dashed', opacity: 0.8, shadow: true },
    label: { ...label('不要复制这段文字'), fontFamily: 'mono', fontSize: 24, color: '#542A81', padding: 12 },
    extensionProbe: { content: '不要复制扩展' } },
  { ...shape('existing', 280, 80, 140, 90, '已有椭圆'), type: 'ellipse', cornerRadius: undefined },
]);
const find = (document, id) => document.elements.find(element => element.id === id);

async function verify(url) {
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await context.newPage(); page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  let downloads = 0; page.on('download', () => { downloads++; });
  const ui = editor(page, output);
  const dialog = page.getByRole('dialog', { name: '绘图设置', exact: true });
  const tool = dialog.getByRole('combobox', { name: '预设绘图工具', exact: true });
  const continuous = dialog.getByRole('switch', { name: '连续绘制', exact: true });
  const nodes = ui.canvas.locator('g[data-element-id][aria-label]');
  const ids = () => nodes.evaluateAll(elements => elements.map(element => element.getAttribute('data-element-id')));
  const key = async shortcut => { await ui.focusCanvas(); await page.keyboard.press(shortcut); };
  async function count(expected) {
    await page.waitForFunction(expected => document.querySelector('[role="group"][aria-label="矢量绘图画布"]')
      ?.querySelectorAll('g[data-element-id][aria-label]').length === expected, expected);
  }
  async function open(toolName) {
    await ui.button('更多工具').click();
    await page.getByRole('menuitem', { name: '绘图设置', exact: true }).click();
    await dialog.waitFor();
    if (toolName) await tool.selectOption(toolName);
  }
  async function close() { await page.keyboard.press('Escape'); await dialog.waitFor({ state: 'detached' }); }
  async function start(name) {
    await dialog.getByRole('button', { name: `使用${name}绘制`, exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    assert(await ui.canvas.evaluate(element => element === document.activeElement), 'Start drawing focuses the canvas');
  }
  async function color(name, value) {
    const field = dialog.getByRole('textbox', { name: name + '数值', exact: true });
    await field.fill(value); await field.press('Enter');
  }
  async function draw(x, y, dx = 120, dy = 70) {
    const before = await ids();
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 8 }); await page.mouse.up();
    await count(before.length + 1);
    return (await ids()).find(id => !before.includes(id));
  }
  try {
    await page.goto(url); await ui.canvas.waitFor();
    await ui.load(drawing('历史哨兵', []));
    await ui.load(fixture()); await ui.showLayers(); await ui.clearNotices();
    const baseline = await ui.save();
    await ui.button('仅属于参考图形（矩形）').click();
    await open('rect');
    assert(await tool.evaluate(element => element === document.activeElement), 'Popover opens on its tool selector');
    assert.equal(await tool.locator('option').count(), 11);
    await dialog.getByRole('button', { name: '采用选中样式', exact: true }).click();
    assert.equal(await dialog.getByRole('textbox', { name: '新图形填充色数值' }).inputValue(), '#EDE9FE');
    assert(await dialog.getByRole('radiogroup', { name: '新文字字体' }).getByRole('radio', { name: '等宽', exact: true }).isChecked());
    assert.equal(await dialog.getByRole('spinbutton', { name: '新文字字号' }).inputValue(), '24');
    await tool.selectOption('ellipse');
    await color('新图形描边色', '#A16207'); await color('新图形填充色', '#FDE68A');
    await dialog.getByRole('radiogroup', { name: '新文字字体' }).getByRole('radio', { name: '衬线', exact: true }).check();
    await continuous.uncheck(); await close();
    assert(await ui.button('更多工具').evaluate(element => element === document.activeElement), 'Escape restores the opener');
    assert.deepEqual((await ui.save()).elements, baseline.elements, 'Preferences never modify existing artwork');
    await key('Control+z');
    await page.waitForFunction(() => document.querySelector('input[aria-label="文档标题"]')?.value === '历史哨兵');
    await count(0); await key('Control+Shift+z'); await count(2);
    assert.equal(await page.getByRole('textbox', { name: '文档标题' }).inputValue(), '绘图偏好验收');
    console.log('PASS 采用选中样式与独立工具设置不改当前作品、不占撤销历史');

    await open('rect'); await start('矩形');
    const rect = await draw(540, 380);
    assert.equal(await ui.button('选择').getAttribute('aria-pressed'), 'true', 'Single drawing returns to selection');
    await open('ellipse'); await start('椭圆');
    const ellipse = await draw(730, 380);
    assert.equal(await ui.button('选择').getAttribute('aria-pressed'), 'true');
    await open('rect');
    assert.equal(await dialog.getByRole('textbox', { name: '新图形填充色数值' }).inputValue(), '#EDE9FE');
    await continuous.check(); await start('矩形');
    const repeated = [await draw(540, 530), await draw(730, 530)];
    assert.equal(await ui.button('矩形').getAttribute('aria-pressed'), 'true', 'Continuous drawing keeps its tool');
    await page.mouse.move(540, 680); await page.mouse.down(); await page.mouse.move(660, 740, { steps: 4 });
    await page.keyboard.press('Escape'); await page.mouse.up(); await count(6);
    assert.equal(await ui.button('选择').getAttribute('aria-pressed'), 'true');
    await key('Control+z'); await count(5); await key('Control+Shift+z'); await count(6);
    const created = await ui.save();
    for (const id of [rect, ...repeated]) {
      const node = find(created, id);
      assert.equal(node.type, 'rect'); assert.deepEqual(node.style, find(baseline, 'reference').style);
      assert.deepEqual(node.label, { ...find(baseline, 'reference').label, text: '' });
      assert.equal(node.cornerRadius, 18); assert.equal(node.name, '矩形'); assert.equal(node.groupId, null);
      assert.equal(node.extensionProbe, undefined); assert.notEqual(node.width, find(baseline, 'reference').width);
    }
    assert.equal(find(created, ellipse).style.fill, '#FDE68A');
    assert.equal(find(created, ellipse).style.stroke, '#A16207');
    assert.equal(find(created, ellipse).label.fontFamily, 'serif');
    for (const original of baseline.elements) assert.deepEqual(find(created, original.id), original);
    console.log('PASS 新对象继承外观与空标签字体、不复制身份内容；工具独立、单次/连续绘制和取消');

    await page.reload(); await ui.canvas.waitFor(); await count(6);
    await open('ellipse');
    assert.equal(await dialog.getByRole('textbox', { name: '新图形填充色数值' }).inputValue(), '#FDE68A');
    assert(await continuous.isChecked());
    await tool.selectOption('rect');
    assert(await dialog.getByRole('radiogroup', { name: '新文字字体' }).getByRole('radio', { name: '等宽', exact: true }).isChecked());
    await close(); await ui.load({ ...baseline, name: '导入不受绘图偏好影响' });
    assert.deepEqual((await ui.save()).elements, baseline.elements, 'Imported elements keep their original values');
    await open('rect'); await dialog.getByRole('button', { name: '恢复工具默认', exact: true }).click();
    assert(await dialog.getByRole('button', { name: '恢复工具默认', exact: true }).isDisabled());
    assert.equal(await dialog.getByRole('textbox', { name: '新图形填充色数值' }).inputValue(), '#DBEAFE');
    await continuous.uncheck(); await start('矩形');
    const resetRect = await draw(540, 380);
    const resetDocument = await ui.save();
    assert.equal(find(resetDocument, resetRect).style.fill, '#DBEAFE');
    assert.equal(find(resetDocument, resetRect).style.stroke, '#1E3A8A');
    assert.equal(find(resetDocument, resetRect).label, undefined);
    await page.reload(); await ui.canvas.waitFor();
    await open('rect');
    assert(await dialog.getByRole('button', { name: '恢复工具默认', exact: true }).isDisabled());
    assert(!(await continuous.isChecked()));
    await tool.selectOption('ellipse');
    assert.equal(await dialog.getByRole('textbox', { name: '新图形填充色数值' }).inputValue(), '#FDE68A');
    await ui.clearNotices();
    await page.screenshot({ path: path.join(output, 'drawing-settings-desktop.png'), animations: 'disabled' });
    await page.getByRole('textbox', { name: '文档标题' }).click(); await dialog.waitFor({ state: 'detached' });
    assert(await page.getByRole('textbox', { name: '文档标题' }).evaluate(element => element === document.activeElement));
    console.log('PASS 刷新恢复、默认重置独立持久化、导入元素不变、外部关闭与焦点保留');

    await ui.showLayers(); await ui.button('仅属于参考图形（矩形）').click();
    await open('arrow'); await dialog.getByRole('button', { name: '采用选中样式', exact: true }).click();
    assert.equal(await dialog.getByRole('textbox', { name: '新图形填充色数值' }).count(), 0);
    await start('箭头'); const arrowId = await draw(540, 690, 140, 40);
    const arrow = find(await ui.save(), arrowId);
    assert.equal(arrow.style.fill, 'none'); assert.equal(arrow.style.stroke, '#6D28D9');
    assert.equal(arrow.startHead, 'none'); assert.equal(arrow.endHead, 'arrow');
    assert.equal(arrow.startBinding, null); assert.equal(arrow.endBinding, null);
    assert.equal(arrow.label.text, '');
    console.log('PASS 图形样式用于箭头仍无填充，保留箭头默认端点且不复制绑定');

    await ui.action('切换到暗色主题');
    await page.setViewportSize({ width: 375, height: 812 });
    await ui.clearNotices();
    await open('rect');
    await dialog.evaluate(async element => { await Promise.all(element.getAnimations({ subtree: true }).map(animation => animation.finished.catch(() => {}))); });
    const bounds = await dialog.boundingBox();
    assert(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 375 && bounds.y >= 0 && bounds.y + bounds.height <= 812,
      'Drawing settings fit a 375px dark viewport');
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const primary = await dialog.getByRole('button', { name: '使用矩形绘制', exact: true }).boundingBox();
    assert(primary && primary.width >= bounds.width - 40 && primary.height >= 32,
      'Mobile drawing action spans the card instead of inheriting the toolbar icon width');
    await page.screenshot({ path: path.join(output, 'drawing-settings-mobile-dark.png'), animations: 'disabled' });
    await page.keyboard.press('Escape'); await page.emulateMedia({ reducedMotion: 'reduce' });
    await dialog.waitFor({ state: 'detached' });
    assert(await ui.button('更多工具').evaluate(element => element === document.activeElement));
    await open('text');
    assert.equal(await continuous.count(), 0, 'Text keeps its existing editing flow');
    assert(await dialog.getByRole('button', { name: '使用文本绘制', exact: true }).isVisible());
    await dialog.getByRole('button', { name: '关闭绘图设置', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(downloads, 6, 'Six file checkpoints stay below the browser download burst limit');
    assert.deepEqual(errors, []);
    console.log('PASS 375px深色、减少动态即时切换、Escape/关闭按钮与焦点，无浏览器未捕获异常');
    await verifyAdaptiveInk(browser, url);
  } catch (error) {
    await page.screenshot({ path: path.join(output, 'failure.png'), fullPage: true }).catch(() => {});
    console.error((await page.locator('body').innerText()).slice(0, 1800));
    throw error;
  } finally { await browser.close(); }
}

async function verifyAdaptiveInk(browser, url) {
  // Use an isolated workbench so no explicitly saved paint color can mask the
  // automatic defaults. Only visible controls and file operations write state.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await context.newPage(); page.setDefaultTimeout(10000);
  const ui = editor(page, output);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const dialog = page.getByRole('dialog', { name: '绘图设置', exact: true });
  const tool = dialog.getByRole('combobox', { name: '预设绘图工具', exact: true });
  async function open(name) {
    await ui.button('更多工具').click();
    await page.getByRole('menuitem', { name: '绘图设置', exact: true }).click();
    await dialog.waitFor(); await tool.selectOption(name);
  }
  async function start(name) {
    await dialog.getByRole('button', { name: `使用${name}绘制`, exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
  }
  async function textAt(x, y, text) {
    await page.mouse.click(x, y);
    const editor = page.getByRole('textbox', { name: '编辑文本', exact: true });
    await editor.fill(text); await editor.press('Control+Enter');
    await editor.waitFor({ state: 'detached' });
  }
  async function stroke(x, y) {
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x + 140, y + 40, { steps: 10 }); await page.mouse.up();
  }
  try {
    await page.goto(url); await ui.canvas.waitFor();
    await ui.load(drawing('深色纸绘图', [], { canvas: { background: '#111827', theme: 'dark', gridEnabled: false, gridSize: 20, snapEnabled: false } }));
    await open('text');
    const fontSize = dialog.getByRole('spinbutton', { name: '新文字字号' });
    await fontSize.fill('28'); await fontSize.press('Enter');
    assert.equal(await dialog.getByRole('textbox', { name: '新文字颜色数值' }).inputValue(), '#FFFFFF', 'Font-size preference preserves automatic dark-paper ink');
    await start('文本'); await textAt(470, 340, '深色纸文字');
    await open('freehand');
    const strokeWidth = dialog.getByRole('spinbutton', { name: '新图形线宽' });
    await strokeWidth.fill('4'); await strokeWidth.press('Enter');
    assert.equal(await dialog.getByRole('textbox', { name: '新图形描边色数值' }).inputValue(), '#FFFFFF', 'Stroke-width preference preserves automatic dark-paper ink');
    await start('画笔'); await stroke(470, 450);
    const dark = await ui.save();
    const darkText = dark.elements.find(element => element.type === 'text');
    const darkLine = dark.elements.find(element => element.type === 'freehand');
    assert.equal(darkText.fontSize, 28); assert.equal(darkText.color, '#FFFFFF');
    assert.equal(darkLine.style.strokeWidth, 4); assert.equal(darkLine.style.stroke, '#FFFFFF');
    assert.equal(darkLine.style.fill, 'none');
    await page.reload(); await ui.canvas.waitFor();
    // Change the paper through the normal inspector, retaining the same artwork.
    await ui.button('选择').click(); await ui.focusCanvas(); await page.keyboard.press('Escape');
    if (!(await page.getByRole('textbox', { name: '背景色数值', exact: true }).isVisible())) await ui.action('属性面板');
    const background = page.getByRole('textbox', { name: '背景色数值', exact: true });
    await background.fill('#FFFFFF'); await background.press('Enter');
    await open('text');
    assert.equal(await fontSize.inputValue(), '28');
    assert.equal(await dialog.getByRole('textbox', { name: '新文字颜色数值' }).inputValue(), '#0F172A', 'Automatic text ink follows the lighter paper after refresh');
    await start('文本'); await textAt(720, 340, '浅色纸文字');
    await open('freehand');
    assert.equal(await strokeWidth.inputValue(), '4');
    assert.equal(await dialog.getByRole('textbox', { name: '新图形描边色数值' }).inputValue(), '#1E3A8A');
    await start('画笔'); await stroke(720, 450);
    const light = await ui.save();
    assert.equal(light.canvas.background, '#FFFFFF');
    const newText = light.elements.find(element => element.type === 'text' && element.id !== darkText.id);
    const newLine = light.elements.find(element => element.type === 'freehand' && element.id !== darkLine.id);
    assert.equal(newText.fontSize, 28); assert.equal(newText.color, '#0F172A');
    assert.equal(newLine.style.strokeWidth, 4); assert.equal(newLine.style.stroke, '#1E3A8A');
    assert.deepEqual(find(light, darkText.id), darkText); assert.deepEqual(find(light, darkLine.id), darkLine);
    assert.deepEqual(errors, []);
    console.log('PASS 仅设置字号/线宽不固定自动墨水，深色纸白墨、浅色纸深墨，刷新与旧元素保持独立');
  } catch (error) {
    await page.screenshot({ path: path.join(output, 'automatic-ink-failure.png'), fullPage: true }).catch(() => {});
    throw error;
  } finally { await context.close(); }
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
