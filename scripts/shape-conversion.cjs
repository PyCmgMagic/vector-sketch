const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const { drawing, editor, shape, label } = require('./browser/helpers.cjs');

const output = path.resolve('test-results/shape-conversion');
const fixture = () => drawing('节点转换验收', [
  { ...shape('frame', 20, 20, 740, 470), type: 'frame', label: label('订单流程') },
  { ...shape('a', 90, 110, 190, 100, '接收请求'), frameId: 'frame', groupId: 'g', rotation: 15,
    extension: { origin: '课堂笔记', revision: 2 }, style: { stroke: '#6D28D9', fill: '#EDE9FE', strokeWidth: 3, strokeDash: 'dashed', opacity: 0.8 } },
  { ...shape('b', 460, 300, 180, 100, '完成处理'), type: 'diamond', frameId: 'frame', groupId: 'g' },
  { ...shape('edge', 185, 210, 275, 140), type: 'arrow', cornerRadius: undefined,
    startPoint: { x: 185, y: 210 }, endPoint: { x: 460, y: 350 },
    startBinding: { elementId: 'a', side: 'bottom' }, endBinding: { elementId: 'b', side: 'left' },
    startHead: 'none', endHead: 'arrow', routeMode: 'orthogonal', label: label('下一步'), labelOffset: { x: 8, y: -14 } },
  { ...shape('note', 810, 120, 150, 60), type: 'text', text: '流程说明', cornerRadius: undefined,
    fontFamily: 'sans', fontSize: 20, fontWeight: 'normal', textAlign: 'left', color: '#1F2937' },
  { ...shape('locked', 810, 240, 150, 80, '锁定节点'), locked: true },
  { ...shape('hidden', 810, 370, 150, 80, '隐藏节点'), visible: false },
], { groups: { g: { id: 'g', name: '流程节点', collapsed: false } } });
const byId = (data, id) => data.elements.find(element => element.id === id);
const commonFields = ['id', 'name', 'label', 'style', 'x', 'y', 'width', 'height', 'rotation', 'frameId', 'groupId', 'extension'];
function assertPreserved(actual, original) {
  for (const field of commonFields) assert.deepEqual(actual[field], original[field], `Preserve ${original.id}.${field}`);
}
function assertBindings(actual, original) {
  for (const field of ['id', 'startBinding', 'endBinding', 'label', 'labelOffset', 'routeMode', 'startHead', 'endHead']) {
    assert.deepEqual(actual[field], original[field], `Preserve connector ${field}`);
  }
}

async function verify(url) {
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch();
  const errors = [];
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  let page;
  async function open() {
    page = await context.newPage(); page.setDefaultTimeout(10000);
    page.on('pageerror', error => errors.push(error.message));
    const ui = editor(page, output);
    await page.goto(url); await ui.canvas.waitFor(); await ui.load(fixture()); await ui.clearNotices();
    await ui.showLayers(); await ui.action('适应画布');
    return ui;
  }
  try {
    let ui = await open();
    const baseline = await ui.save();
    await ui.button('a（矩形）').click();
    const field = () => page.getByRole('combobox', { name: '图形类型', exact: true });
    assert.equal(await field().inputValue(), 'rect');
    assert.equal(await field().locator('option').count(), 6);
    for (const [type, layerName, tag] of [
      ['ellipse', '椭圆', 'ellipse'], ['diamond', '菱形', 'polygon'], ['cylinder', '数据库', 'path'],
      ['parallelogram', '输入输出', 'polygon'], ['rect', '矩形', 'rect'], ['document', '文档', 'path'],
    ]) {
      await field().selectOption(type);
      await ui.button(`a（${layerName}）`).waitFor();
      assert.equal(await field().inputValue(), type);
      assert(await ui.node('a').locator(`:scope > ${tag}`).count() > 0, `Render ${type}`);
      assert.equal(await ui.node('a').getAttribute('aria-label'), 'a');
      assert.equal(await ui.node('a').getAttribute('stroke'), baseline.elements.find(element => element.id === 'a').style.stroke);
    }
    const converted = await ui.save();
    assert.equal(byId(converted, 'a').type, 'document');
    assertPreserved(byId(converted, 'a'), byId(baseline, 'a'));
    assert.equal('cornerRadius' in byId(converted, 'a'), false);
    assert.equal('skewRatio' in byId(converted, 'a'), false);
    assert.deepEqual(byId(converted, 'b'), byId(baseline, 'b'));
    assert.deepEqual(converted.groups, baseline.groups);
    assertBindings(byId(converted, 'edge'), byId(baseline, 'edge'));
    assert.notDeepEqual(byId(converted, 'edge').startPoint, byId(baseline, 'edge').startPoint, 'Converted contour resynchronizes anchor');
    await ui.focusCanvas(); await page.keyboard.press('Control+z');
    await ui.button('a（矩形）').waitFor();
    await page.keyboard.press('Control+Shift+z'); await ui.button('a（文档）').waitFor();
    await ui.load({ ...converted, name: '转换文件复开' });
    const reopened = await ui.save();
    assert.deepEqual(reopened.elements, converted.elements);
    assert.deepEqual(reopened.groups, converted.groups); assert.equal(reopened.schemaVersion, 1);
    await ui.button('导出').click(); await page.getByText('SVG 矢量', { exact: true }).click();
    const svg = (await ui.download(() => ui.button('下载 SVG').click())).toString('utf8');
    assert(svg.includes('接收请求') && svg.includes('下一步') && svg.includes('流程说明'));
    assert(svg.includes('rotate(15') && svg.includes('<path') && svg.includes('#6D28D9'));
    await page.keyboard.press('Escape');
    await page.getByRole('dialog', { name: '导出图像', exact: true }).waitFor({ state: 'detached' });
    await ui.button('a（文档）').click(); await ui.clearNotices();
    await page.screenshot({ path: path.join(output, 'desktop-light.png'), animations: 'disabled' });
    await page.close();

    // A fresh page keeps this case below the browser's automatic-download burst limit.
    ui = await open();
    const mixedBefore = await ui.save();
    await ui.button('frame（模块容器）').click(); assert.equal(await field().count(), 0);
    await ui.button('note（文本）').click(); assert.equal(await field().count(), 0);
    await ui.button('locked（矩形）').click(); assert(await field().isDisabled());
    await ui.button('hidden（矩形）').click(); assert.equal(await field().count(), 0);
    await ui.button('a（矩形）').click();
    await ui.button('b（菱形）').click({ modifiers: ['Shift'] });
    await ui.button('frame（模块容器）').click({ modifiers: ['Shift'] });
    await ui.button('edge（箭头）').click({ modifiers: ['Shift'] });
    await ui.button('note（文本）').click({ modifiers: ['Shift'] });
    await ui.button('locked（矩形）').click({ modifiers: ['Shift'] });
    await ui.button('hidden（矩形）').click({ modifiers: ['Shift'] });
    assert.equal(await field().inputValue(), '');
    await field().selectOption('parallelogram');
    await ui.button('a（输入输出）').waitFor(); await ui.button('b（输入输出）').waitFor();
    const mixed = await ui.save();
    for (const id of ['a', 'b']) {
      assert.equal(byId(mixed, id).type, 'parallelogram'); assert.equal(byId(mixed, id).skewRatio, 0.16);
      assertPreserved(byId(mixed, id), byId(mixedBefore, id));
    }
    for (const id of ['frame', 'note', 'locked', 'hidden']) assert.deepEqual(byId(mixed, id), byId(mixedBefore, id));
    assertBindings(byId(mixed, 'edge'), byId(mixedBefore, 'edge'));
    await ui.focusCanvas(); await page.keyboard.press('Control+z');
    await ui.button('a（矩形）').waitFor(); await ui.button('b（菱形）').waitFor();
    assert.deepEqual((await ui.save()).elements, mixedBefore.elements, 'One undo restores the full mixed selection and its connectors');
    await ui.focusCanvas(); await page.keyboard.press('Control+Shift+z');
    await ui.button('a（输入输出）').waitFor();
    await ui.button('命令菜单').click();
    const palette = page.getByRole('dialog', { name: '命令菜单', exact: true });
    const query = page.getByRole('combobox', { name: '搜索命令' });
    await query.fill('convert shape diamond'); await query.press('Enter');
    await palette.waitFor({ state: 'detached' });
    await ui.button('a（菱形）').waitFor(); await ui.button('b（菱形）').waitFor();
    assertPreserved(byId(await ui.save(), 'a'), byId(mixedBefore, 'a'));
    await ui.button('locked（矩形）').click(); await ui.button('命令菜单').click();
    await query.fill('convert shape');
    assert.equal(await palette.getByRole('option').count(), 6);
    for (const item of await palette.getByRole('option').all()) assert(await item.isDisabled());
    await query.press('Escape'); await palette.waitFor({ state: 'detached' });
    await ui.button('a（菱形）').click(); await ui.action('切换到暗色主题');
    await page.setViewportSize({ width: 390, height: 844 });
    // Crossing into compact mode closes desktop panels in a media-query event.
    // Wait for that observable transition before opening the mobile inspector.
    await page.getByRole('complementary', { name: '属性检视器' }).waitFor({ state: 'detached' });
    await ui.action('属性面板');
    await field().selectOption('cylinder');
    assert.equal(await field().inputValue(), 'cylinder');
    const bounds = await field().boundingBox();
    assert(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 390, 'Native selector fits the mobile inspector');
    await ui.clearNotices(); await page.mouse.move(0, 0);
    await page.screenshot({ path: path.join(output, 'mobile-dark.png'), animations: 'disabled' });
    assert.deepEqual(errors, []);
    console.log('PASS 六种节点转换、身份/文字/布局/分组/容器/扩展保留、连线锚点同步、单次撤销/重做、混选/锁定/隐藏保护、命令菜单、保存复开、SVG、移动端深色');
  } catch (error) {
    if (page && !page.isClosed()) await page.screenshot({ path: path.join(output, 'failure.png'), fullPage: true }).catch(() => {});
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
