const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const { shape, drawing, editor } = require('./browser/helpers.cjs');
const output = path.resolve('test-results/workspace-layout');

function overlaps(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

(async () => {
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await context.newPage(); page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const ui = editor(page, output);
  const menu = page.getByRole('menu', { name: '文档菜单', exact: true });
  try {
    await page.goto(process.argv[2] || 'http://127.0.0.1:5173'); await ui.canvas.waitFor();
    assert.equal(await page.getByRole('complementary').count(), 0);
    assert.equal((await ui.canvas.boundingBox()).width, 1440);
    assert.equal(await ui.button('属性面板').getAttribute('aria-pressed'), 'false');
    await ui.button('文档菜单').focus(); await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), '新建文档');
    await page.keyboard.press('End');
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), '导入 Mermaid');
    await page.keyboard.press('Home'); await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden' });
    assert(await ui.button('文档菜单').evaluate(el => el === document.activeElement));
    // A reopening cancels the pending closing transition, including with a live motion preference change.
    await ui.button('文档菜单').click(); await ui.button('文档菜单').click(); await ui.button('文档菜单').click();
    await menu.waitFor(); await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.keyboard.press('Escape'); await menu.waitFor({ state: 'hidden' });
    console.log('PASS 工作台默认无空面板、菜单键盘导航/焦点/快速重开/动态减少动画');

    await ui.load(drawing('视觉回归', [shape('节点', 240, 220, 260, 140, '数据处理')]));
    const before = await ui.save();
    await ui.node('节点').click();
    const inspector = page.getByRole('complementary', { name: '属性检视器' });
    await inspector.waitFor();
    assert.equal(await page.getByRole('spinbutton', { name: 'X', exact: true }).count(), 0);
    await ui.expand('位置与变换');
    assert.equal(await page.getByRole('spinbutton', { name: 'X', exact: true }).inputValue(), '240');
    await ui.expand('配色预设'); await ui.button('午夜玫瑰 · 玫瑰粉').click();
    const colored = await ui.save();
    assert.equal(colored.elements[0].style.fill, '#EEBBC3');
    assert.equal(colored.elements[0].label.color, '#232946');
    await ui.focusCanvas(); await page.keyboard.press('Control+z');
    assert.deepEqual((await ui.save()).elements, before.elements);
    const hex = page.getByRole('textbox', { name: '描边色数值', exact: true });
    await hex.fill('#abc8'); await hex.press('Enter');
    assert.equal((await ui.save()).elements[0].style.stroke, '#AABBCC88');
    await hex.fill('broken'); await hex.press('Enter');
    assert.equal(await hex.getAttribute('aria-invalid'), 'true');
    assert.equal((await ui.save()).elements[0].style.stroke, '#AABBCC88');
    await hex.focus(); await hex.press('Escape');
    await ui.button('关闭属性面板').click();
    await ui.canvas.click({ position: { x: 400, y: 700 } }); await ui.node('节点').click();
    assert.equal(await inspector.count(), 0, 'Selecting again must respect a deliberately closed inspector');
    console.log('PASS 属性按需展开、整组色卡/撤销、带透明度HEX/错误保护、尊重面板关闭');

    await ui.action('界面配色');
    const picker = page.getByRole('dialog', { name: '界面配色', exact: true });
    await picker.waitFor();
    const choices = picker.getByRole('radio');
    assert((await choices.count()) >= 6);
    await choices.nth(1).check();
    const accent = await page.locator('html').getAttribute('data-accent');
    assert(accent && accent !== 'iris');
    await page.keyboard.press('Escape'); await picker.waitFor({ state: 'hidden' });
    assert(await ui.button('视图菜单').evaluate(el => el === document.activeElement));
    await page.reload(); await ui.canvas.waitFor();
    assert.equal(await page.locator('html').getAttribute('data-accent'), accent);
    assert.equal((await ui.save()).elements[0].style.stroke, '#AABBCC88', 'UI palette must not recolor saved artwork');
    await ui.action('切换到暗色主题');
    await ui.action('界面配色');
    for (const choice of await picker.getByRole('radio').all()) {
      await choice.check();
      const ratio = await ui.canvas.evaluate(canvas => {
        const color = getComputedStyle(canvas).getPropertyValue('--canvas-accent').trim();
        const channels = [1, 3, 5].map(offset => parseInt(color.slice(offset, offset + 2), 16) / 255)
          .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
        const luminance = channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
        return 1.05 / (luminance + .05);
      });
      assert(ratio >= 3, 'All dark interface choices keep canvas indicators visible on white paper');
    }
    await page.keyboard.press('Escape'); await picker.waitFor({ state: 'hidden' });

    for (const width of [1440, 1024, 820, 767, 390, 375]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      const islands = page.locator('.editor-document-island, .editor-drawing-island, .editor-actions-island');
      const boxes = await islands.evaluateAll(nodes => nodes.map(el => {
        const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height };
      }));
      for (let i = 0; i < boxes.length; i++) {
        assert(boxes[i].x >= 0 && boxes[i].x + boxes[i].width <= width + 1, `Toolbar within ${width}px viewport`);
        for (let j = i + 1; j < boxes.length; j++) assert(!overlaps(boxes[i], boxes[j]), `Toolbar islands must not overlap at ${width}px`);
      }
      const zoom = await page.getByRole('group', { name: '画布视图', exact: true }).boundingBox();
      const history = await page.getByRole('group', { name: '编辑历史', exact: true }).boundingBox();
      assert(!overlaps(zoom, history));
      await ui.action('适应画布');
      const node = await ui.node('节点').boundingBox();
      assert(node.x >= 0 && node.x + node.width <= width + 1 && node.y >= 70
        && node.y + node.height < Math.min(zoom.y, history.y), `Fitted artwork remains clear of controls at ${width}px: ${JSON.stringify(node)}`);
    }
    await page.screenshot({ path: path.join(output, 'mobile-dark.png') });
    await page.setViewportSize({ width: 812, height: 375 });
    await ui.action('界面配色');
    await picker.getByRole('radio').last().check();
    const pickerBounds = await picker.boundingBox();
    assert(pickerBounds.y >= 0 && pickerBounds.y + pickerBounds.height <= 375);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 812);
    await page.keyboard.press('Escape'); await picker.waitFor({ state: 'hidden' });
    await page.setViewportSize({ width: 1440, height: 900 });
    await ui.action('切换到亮色主题'); await ui.action('适应画布');
    await ui.node('节点').click(); await ui.action('属性面板');
    await page.screenshot({ path: path.join(output, 'desktop-light.png') });
    assert.deepEqual(errors, []);
    console.log('PASS 多套界面配色选择/记忆/作品隔离、6种屏宽工具栏不重叠、深浅主题与画布适配');
  } catch (error) {
    await page.screenshot({ path: path.join(output, 'failure.png'), fullPage: true }).catch(() => {});
    console.error(error); process.exitCode = 1;
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
