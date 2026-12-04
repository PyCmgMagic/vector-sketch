const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const { shape, drawing, editor, label, style } = require('./browser/helpers.cjs');
const output = path.resolve('test-results/style-reuse');
const fixture = () => drawing('样式复用验收', [
  { ...shape('reference', 40, 80, 180, 100, '参考模块'), cornerRadius: 18,
    style: { stroke: '#006644', fill: '#D1FAE5', strokeWidth: 5, strokeDash: 'dashed', opacity: 0.8, shadow: true },
    label: { ...label('参考模块'), fontFamily: 'mono', fontSize: 24, color: '#064E3B', padding: 25, maxWidth: 250 } },
  { ...shape('target', 340, 80, 180, 100, '支付校验'), label: { ...label('支付校验'), padding: 9, maxWidth: 90 } },
  shape('second', 340, 250, 160, 80, '库存检查'),
  { ...shape('locked', 40, 250, 180, 80, '锁定模块'), locked: true },
  { ...shape('hidden', 550, 250, 180, 80, '隐藏模块'), visible: false },
  { ...shape('edge', 220, 130, 120, 0), type: 'arrow', style: { ...style, fill: 'none' },
    startPoint: { x: 220, y: 130 }, endPoint: { x: 340, y: 130 },
    startBinding: { elementId: 'reference', side: 'right' }, endBinding: { elementId: 'target', side: 'left' },
    startHead: 'none', endHead: 'arrow', routeMode: 'straight', label: label('调用') },
]);
const find = (doc, id) => doc.elements.find(el => el.id === id);
const withoutVisuals = element => {
  const result = structuredClone(element);
  delete result.style; delete result.cornerRadius;
  if (result.label) { delete result.label.fontFamily; delete result.label.fontSize; delete result.label.color; }
  return result;
};

// Observe rendered artwork for intermediate checks. Downloading a file for
// every assertion can exceed Chromium's ten-download burst limit on fast CI.
// Canonical attributes keep React's insertion order out of the comparison.
function renderedScene(expected) {
  const snapshot = node => node.nodeType === Node.ELEMENT_NODE
    ? { tag: node.nodeName, attributes: [...node.attributes].map(attribute => [attribute.name, attribute.value])
      .sort(([a], [b]) => a.localeCompare(b)), children: [...node.childNodes].map(snapshot) }
    : node.textContent;
  const nodes = document.querySelector('[role="group"][aria-label="矢量绘图画布"]')
    .querySelectorAll('g[data-element-id][aria-label]');
  const scene = [...nodes].map(snapshot);
  return expected ? JSON.stringify(scene) === JSON.stringify(expected) : scene;
}

(async () => {
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await context.newPage(); page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  let downloads = 0; page.on('download', () => { downloads++; });
  const ui = editor(page, output);
  const layer = id => ui.button(`${id}（矩形）`);
  const key = async shortcut => { await ui.focusCanvas(); await page.keyboard.press(shortcut); };
  const scene = () => page.evaluate(renderedScene);
  const assertScene = expected => page.waitForFunction(renderedScene, expected);
  try {
    await page.goto(process.argv[2] || 'http://127.0.0.1:5189'); await ui.canvas.waitFor();
    await ui.load(fixture()); const original = await ui.save(); await ui.showLayers();
    const originalScene = await scene();
    await layer('reference').click(); await ui.button('复制样式').click();
    assert.match(await page.getByRole('status', { name: '样式剪贴板' }).innerText(), /reference/);
    await layer('target').click(); await ui.button('粘贴样式').click();
    const styled = await ui.save();
    const styledScene = await scene();
    assert.deepEqual(find(styled, 'target').style, find(original, 'reference').style);
    assert.deepEqual(withoutVisuals(find(styled, 'target')), withoutVisuals(find(original, 'target')));
    assert.deepEqual(find(styled, 'edge'), find(original, 'edge'));
    assert.equal(find(styled, 'target').label.fontSize, 24);
    assert.equal(find(styled, 'target').label.padding, 9);
    assert.equal(find(styled, 'target').label.maxWidth, 90);
    assert(await ui.button('粘贴样式').isDisabled());
    await key('Control+z'); await assertScene(originalScene);
    await key('Control+Shift+z'); await assertScene(styledScene);
    await key('Control+Alt+v');
    await key('Control+z'); await assertScene(originalScene); // One undo proves repeated paste added no history.
    console.log('PASS 样式按钮只改外观，保留文字/布局/绑定；一次撤销重做，重复粘贴无多余历史');

    await layer('reference').click(); await key('Control+Alt+c');
    await layer('target').click();
    await ui.canvas.dispatchEvent('keydown', { key: 'v', code: 'KeyV', ctrlKey: true, altKey: true, isComposing: true });
    await ui.canvas.dispatchEvent('keydown', { key: 'v', code: 'KeyV', ctrlKey: true, altKey: true, repeat: true });
    await assertScene(originalScene);
    const title = page.getByRole('textbox', { name: '文档标题', exact: true });
    await title.focus(); await title.press('Control+Alt+v');
    await assertScene(originalScene);
    await ui.button('导出').click(); await page.keyboard.press('Control+Alt+v'); await page.keyboard.press('Escape');
    await assertScene(originalScene);
    await ui.node('target').click({ button: 'right' }); await page.keyboard.press('Control+Alt+v'); await page.keyboard.press('Escape');
    await assertScene(originalScene);
    await layer('target').click();
    await layer('second').click({ modifiers: ['Shift'] });
    await layer('locked').click({ modifiers: ['Shift'] });
    await layer('hidden').click({ modifiers: ['Shift'] });
    assert(await ui.button('复制样式').isDisabled());
    await key('Control+Alt+v'); const mixed = await ui.save();
    const mixedScene = await scene();
    for (const id of ['target', 'second']) {
      assert.deepEqual(find(mixed, id).style, find(original, 'reference').style);
      assert.deepEqual(withoutVisuals(find(mixed, id)), withoutVisuals(find(original, id)));
    }
    for (const id of ['locked', 'hidden', 'edge']) assert.deepEqual(find(mixed, id), find(original, id));
    await key('Control+z'); await assertScene(originalScene);
    await key('Control+Shift+z'); await assertScene(mixedScene);
    await ui.clearNotices(); await page.screenshot({ path: path.join(output, 'style-desktop.png') });
    console.log('PASS 样式快捷键、多选锁定/隐藏保护、IME/输入/模态/菜单/repeat屏蔽');

    await layer('reference').click(); await key('Control+Alt+c');
    const fresh = drawing('跨文档样式', [shape('fresh', 120, 100, 220, 100, '新的报告模块')]);
    await ui.load(fresh); await layer('fresh').click(); await ui.button('粘贴样式').click();
    const transferred = await ui.save();
    assert.deepEqual(find(transferred, 'fresh').style, find(original, 'reference').style);
    assert.deepEqual(withoutVisuals(find(transferred, 'fresh')), withoutVisuals(fresh.elements[0]));
    await ui.load({ ...transferred, name: '样式重开' });
    assert.deepEqual((await ui.save()).elements, transferred.elements);
    await layer('fresh').click(); await ui.action('切换到暗色主题');
    await page.setViewportSize({ width: 390, height: 844 });
    await ui.action('属性面板');
    assert(await ui.button('复制样式').isVisible());
    assert(await ui.button('粘贴样式').isDisabled());
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await ui.button('复制样式').click();
    await ui.clearNotices();
    await ui.button('复制样式').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(output, 'style-mobile-dark.png') });
    await ui.button('导出').click();
    await page.getByRole('radio', { name: 'SVG 矢量', exact: true }).click();
    const svg = (await ui.download(() => ui.button('下载 SVG').click())).toString('utf8');
    assert.match(svg, /fill="#D1FAE5"/i);
    assert.match(svg, /stroke="#006644"/i);
    assert.match(svg, /新的报告模块/);
    assert.equal(downloads, 6, 'Keep the five JSON checkpoints and SVG export below Chromium’s per-page burst limit');
    assert.deepEqual(errors, []);
    console.log('PASS 样式跨文档复用、文件重开、SVG外观与标签、暗色窄屏与可访问状态，无浏览器未捕获异常');
  } catch (error) {
    await page.screenshot({ path: path.join(output, 'failure.png'), fullPage: true }).catch(() => {});
    console.error(error); process.exitCode = 1;
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
