const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const { shape, drawing, editor, style, label } = require('./browser/helpers.cjs');
const url = process.argv[2] || 'http://127.0.0.1:5189';
const output = path.resolve('test-results/diagram-workflow');
const near = (actual, expected, tolerance = 0.01) => assert(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
const fixture = () => drawing('课程模块工作流', [
  shape('input', 110, 160, 130, 70, '输入数据'),
  shape('process', 340, 160, 130, 70, '处理结果'),
  { ...shape('wire', 240, 195, 100, 0), type: 'arrow', style: { ...style, fill: 'none' },
    startPoint: { x: 240, y: 195 }, endPoint: { x: 340, y: 195 },
    startBinding: { elementId: 'input', side: 'right' }, endBinding: { elementId: 'process', side: 'left' },
    startHead: 'none', endHead: 'arrow', routeMode: 'orthogonal', label: label('数据传输') },
  shape('outside', 680, 160, 150, 80, '外部对象'),
  { ...shape('module', 50, 80, 500, 320, '课程模块'), name: '课程模块', type: 'frame',
    style: { ...style, fill: '#F1F5F980', strokeDash: 'dashed' } },
]);

(async () => {
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await context.newPage(); page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const ui = editor(page, output);
  const key = async value => { await ui.focusCanvas(); await page.keyboard.press(value); };
  const layer = (name, type) => page.getByRole('button', { name: `${name}（${type}）`, exact: true });
  const frameLayer = () => layer('课程模块', '模块容器');
  const member = (doc, id) => doc.elements.find(el => el.id === id);
  const waitCount = expected => page.waitForFunction(expected => document.querySelector('[aria-label="矢量绘图画布"]')
    ?.querySelectorAll('[data-element-id][aria-label]').length === expected, expected);
  try {
    await page.goto(url); await ui.canvas.waitFor(); await ui.load(fixture()); await ui.showLayers();
    await frameLayer().click(); await ui.expand('容器成员'); await ui.button('纳入框内对象').click();
    const joined = await ui.save();
    assert.equal(joined.elements.filter(el => el.frameId === 'module').length, 3);
    assert.equal(joined.elements[0].id, 'module');
    assert.equal(member(joined, 'outside').frameId ?? null, null);
    await ui.action('图层面板'); // Keep the Frame's left edge reachable under floating panels.
    const frameBox = await ui.node('module').locator('rect').first().boundingBox();
    const zoom = frameBox.width / 500;
    const x = frameBox.x + 10 * zoom, y = frameBox.y + 300 * zoom;
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x + 40 * zoom, y + 30 * zoom, { steps: 12 }); await page.mouse.up();
    const moved = await ui.save();
    for (const id of ['module', 'input', 'process']) {
      near(member(moved, id).x - member(joined, id).x, 40, 1);
      near(member(moved, id).y - member(joined, id).y, 30, 1);
    }
    assert.deepEqual(member(moved, 'outside'), member(joined, 'outside'));
    near(member(moved, 'wire').startPoint.x, member(moved, 'input').x + 130);
    await key('Control+z'); assert.deepEqual((await ui.save()).elements, joined.elements);
    await ui.showLayers();
    await frameLayer().click();
    await ui.expand('位置与变换');
    const width = page.getByRole('spinbutton', { name: 'W', exact: true });
    await width.fill('620'); await width.press('Enter');
    assert.deepEqual(member(await ui.save(), 'input'), member(joined, 'input'));
    await key('Control+z');
    const positionX = page.getByRole('spinbutton', { name: 'X', exact: true });
    await positionX.fill('70'); await positionX.press('Enter');
    near(member(await ui.save(), 'input').x, member(joined, 'input').x + 20);
    await key('Control+z');
    await ui.expand('容器成员'); await ui.button('选择整体').click(); await ui.dragHandle('se', 50, 30);
    const scaled = await ui.save();
    assert(member(scaled, 'module').width > member(joined, 'module').width);
    near(member(scaled, 'input').width / 130, member(scaled, 'module').width / 500);
    await key('Control+z'); assert.deepEqual((await ui.save()).elements, joined.elements);
    await frameLayer().click(); await key('ControlOrMeta+c'); await key('ControlOrMeta+v'); await waitCount(9);
    const copies = await ui.save(); const copiedFrame = copies.elements.find(el => el.type === 'frame' && el.id !== 'module');
    assert(copiedFrame); assert.equal(copies.elements.filter(el => el.frameId === copiedFrame.id).length, 3);
    await key('Control+z'); await waitCount(5);
    await frameLayer().click(); await key('Delete'); await waitCount(4);
    assert((await ui.save()).elements.every(el => el.frameId == null));
    await key('Control+z'); await waitCount(5);
    assert.equal((await ui.save()).elements.filter(el => el.frameId === 'module').length, 3);
    const lockedFrame = { ...joined, elements: joined.elements.map(el => el.id === 'module' ? { ...el, locked: true } : el) };
    await ui.load(lockedFrame); await frameLayer().click();
    await layer('outside', '矩形').click({ modifiers: ['Shift'] });
    await ui.clearNotices(); await ui.button('关闭属性面板').click();
    await ui.dragHandle('se', 60, 40);
    const lockedResize = await ui.save();
    assert(member(lockedResize, 'outside').width > member(joined, 'outside').width);
    for (const id of ['module', 'input', 'process', 'wire']) {
      assert.deepEqual(member(lockedResize, id), member(lockedFrame, id));
    }
    await ui.load(joined);
    await layer('input', '矩形').click();
    await ui.action('属性面板');
    await ui.expand('所属容器');
    await ui.button('移出容器').click(); assert.equal(member(await ui.save(), 'input').frameId ?? null, null);
    await page.getByRole('combobox', { name: '所属容器' }).selectOption('frame:module');
    assert.equal(member(await ui.save(), 'input').frameId, 'module');
    await ui.clearNotices(); await page.screenshot({ path: path.join(output, 'frame-members.png') });
    console.log('PASS Frame成员加入/移出、拖动/数值平移、边框独立缩放、整体变换、复制和删除撤销');

    await layer('wire', '箭头').click();
    const pathBefore = await ui.node('wire').locator('path').first().getAttribute('d');
    const beforeLabel = await ui.save();
    await ui.dragHandle('label', 45, -35);
    const afterLabel = await ui.save();
    assert(member(afterLabel, 'wire').labelOffset);
    assert.equal(await ui.node('wire').locator('path').first().getAttribute('d'), pathBefore);
    assert.deepEqual(member(afterLabel, 'wire').startBinding, member(beforeLabel, 'wire').startBinding);
    await key('Control+z'); assert.deepEqual(member(await ui.save(), 'wire'), member(beforeLabel, 'wire'));
    await key('Control+Shift+z');
    await ui.expand('标签位置与宽度');
    const offsetX = page.getByRole('spinbutton', { name: '标签偏移 X', exact: true });
    await offsetX.fill('36'); await offsetX.press('Enter');
    near(member(await ui.save(), 'wire').labelOffset.x, 36);
    await ui.button('恢复自动位置').click(); assert.equal(member(await ui.save(), 'wire').labelOffset, undefined);
    await ui.dragHandle('label', 35, -30);
    const withOffset = await ui.save(); await ui.load({ ...withOffset, name: '标签位置重开' });
    assert.deepEqual(member(await ui.save(), 'wire').labelOffset, member(withOffset, 'wire').labelOffset);
    await layer('wire', '箭头').click();
    const labelBox = await ui.node('wire').locator('text').evaluate(el => ({ x: Number(el.getAttribute('x')), y: Number(el.getAttribute('y')) }));
    await ui.clearNotices(); await page.screenshot({ path: path.join(output, 'label-position.png') });
    console.log('PASS 连线标签拖动/数值调整/恢复自动、单次撤销与文件往返，路径锚点不变');

    await frameLayer().click(); await ui.expand('容器成员'); await ui.button('导出容器').click();
    await page.getByRole('radio', { name: 'SVG 矢量', exact: true }).click();
    assert(await page.getByRole('radio', { name: '仅选中对象', exact: true }).isChecked());
    await page.getByRole('radio', { name: '指定宽度', exact: true }).click();
    await ui.button('1200 px').click();
    const svgBytes = await ui.download(() => ui.button('下载 SVG').click());
    const info = await page.evaluate(text => {
      const xml = new DOMParser().parseFromString(text, 'image/svg+xml');
      const root = xml.documentElement; const textNodes = [...xml.querySelectorAll('text')];
      return { width: +root.getAttribute('width'), height: +root.getAttribute('height'),
        viewBox: root.getAttribute('viewBox').split(' ').map(Number), content: root.textContent,
        label: textNodes.filter(el => el.textContent === '数据传输').map(el => ({ x: +el.getAttribute('x'), y: +el.getAttribute('y') }))[0] };
    }, svgBytes.toString('utf8'));
    assert.equal(info.width, 1200); assert(info.content.includes('输入数据') && info.content.includes('处理结果'));
    assert(!info.content.includes('外部对象')); near(info.height / info.width, info.viewBox[3] / info.viewBox[2]);
    near(info.label.x, labelBox.x); near(info.label.y, labelBox.y);
    await page.getByRole('radio', { name: 'PNG 位图', exact: true }).click();
    const png = await ui.download(() => ui.button('下载 PNG').click());
    assert.equal(png.readUInt32BE(16), 1200); assert.equal(png.readUInt32BE(20), Math.round(info.height));
    assert.equal(await page.getByRole('radiogroup', { name: 'PNG 倍率', exact: true }).count(), 0);
    const target = page.getByRole('spinbutton', { name: '目标宽度', exact: true });
    await target.fill('9000'); assert(await ui.button('下载 PNG').isDisabled());
    await target.fill('1600');
    await target.fill('1000');
    await target.fill('800');
    const finalPreview = await ui.download(() => ui.button('下载 PNG').click());
    assert.equal(finalPreview.readUInt32BE(16), 800);
    await ui.clearNotices(); await page.screenshot({ path: path.join(output, 'report-export.png') });
    await page.keyboard.press('Escape'); await ui.button('导出').click();
    assert.equal(await target.inputValue(), '800'); assert(await page.getByRole('radio', { name: 'PNG 位图' }).isChecked());
    await page.keyboard.press('Escape');
    await page.reload(); await ui.canvas.waitFor(); await ui.showLayers(); await frameLayer().click(); await ui.expand('容器成员'); await ui.button('导出容器').click();
    assert.equal(await target.inputValue(), '800');
    await page.keyboard.press('Escape'); await ui.action('切换到暗色主题');
    await page.setViewportSize({ width: 390, height: 844 });
    await ui.action('属性面板'); await ui.expand('容器成员');
    await ui.button('导出容器').click();
    const dialog = page.getByRole('dialog', { name: '导出图像' });
    const preview = dialog.getByRole('img', { name: /导出预览/ });
    assert(await preview.evaluate(async image => {
      await image.decode();
      return image.src.startsWith('blob:') && image.naturalWidth > 0;
    }));
    const dialogBox = await dialog.boundingBox();
    assert(dialogBox.x >= 0 && dialogBox.x + dialogBox.width <= 390);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.screenshot({ path: path.join(output, 'report-export-mobile-dark.png') });
    const mobilePng = await ui.download(() => ui.button('下载 PNG').click());
    assert.equal(mobilePng.readUInt32BE(16), 800);
    await page.screenshot({ path: path.join(output, 'report-export-mobile-actions.png') });
    await page.keyboard.press('Escape');
    assert.deepEqual(errors, []);
    console.log('PASS Frame定域导出、SVG与PNG目标宽度/比例/标签位置一致、输入上限/设置记忆及暗色窄屏');
  } catch (error) {
    await page.screenshot({ path: path.join(output, 'failure.png'), fullPage: true }).catch(() => {});
    console.error(error); console.error((await page.locator('body').innerText()).slice(0, 1800)); process.exitCode = 1;
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
