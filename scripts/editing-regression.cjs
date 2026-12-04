const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const { shape, drawing, editor, style } = require('./browser/helpers.cjs');
const url = process.argv[2] || 'http://127.0.0.1:5189';
const output = path.resolve('test-results/editing');
const closeTo = (actual, expected, message) => assert(Math.abs(actual - expected) < 0.01, `${message}: ${actual} vs ${expected}`);

(async () => {
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const ui = editor(page, output);
  const key = async value => { await ui.focusCanvas(); await page.keyboard.press(value); };
  const count = async expected => page.waitForFunction(expected =>
    document.querySelector('[aria-label="矢量绘图画布"]')?.querySelectorAll('[data-element-id][aria-label]').length === expected, expected);
  try {
    await page.goto(url); await ui.canvas.waitFor();
    await ui.action('导入 Mermaid');
    const mermaidSource = page.getByRole('textbox', { name: 'Mermaid 流程图代码' });
    await mermaidSource.fill('flowchart LR\n  A[输入] -->|处理| B[(归档)]');
    await page.getByRole('button', { name: '导入到画布', exact: true }).click();
    await count(3);
    const inspectorBounds = await page.getByRole('complementary', { name: '属性检视器' }).boundingBox();
    const graphBounds = await ui.canvas.locator('g[data-element-id][aria-label]').evaluateAll(nodes =>
      nodes.map(node => ({ right: node.getBoundingClientRect().right })));
    assert(graphBounds.every(node => node.right < inspectorBounds.x), 'Imported graph fits beside the newly mounted inspector');
    const mermaidDrawing = await ui.save();
    assert.deepEqual(mermaidDrawing.elements.map(el => el.type).sort(), ['arrow', 'cylinder', 'rect']);
    await key('Control+z'); await count(0); await key('Control+Shift+z'); await count(3);
    await ui.action('导入 Mermaid');
    await mermaidSource.fill('flowchart LR\n  A ?? B');
    await mermaidSource.press('ControlOrMeta+a'); await mermaidSource.press('ControlOrMeta+c'); await mermaidSource.press('ControlOrMeta+v');
    assert.equal(await mermaidSource.inputValue(), 'flowchart LR\n  A ?? B');
    await page.getByRole('button', { name: '导入到画布', exact: true }).click();
    await page.getByRole('dialog', { name: '导入 Mermaid' }).getByRole('alert').waitFor();
    await count(3);
    await page.keyboard.press('Escape');
    await page.getByRole('dialog', { name: '导入 Mermaid' }).waitFor({ state: 'detached' });
    console.log('PASS 合并保留 Mermaid 导入、单步撤销、语法错误保护与输入框剪贴板');
    const fixture = shape('metadata-node', 100, 100, 180, 60, '这是一个用于课程设计报告的很长的模块名称');
    fixture.extensionProbe = { label: '保留节点扩展' };
    await ui.load(drawing('换行与兼容', [fixture], { extensionProbe: { producer: '课程工具' } }));
    let saved = await ui.save();
    assert.deepEqual(saved.extensionProbe, { producer: '课程工具' });
    assert.deepEqual(saved.elements[0].extensionProbe, fixture.extensionProbe);
    const layout = await ui.node(fixture.id).evaluate(node => ({
      width: node.querySelector('text').getBBox().width,
      lines: node.querySelectorAll('tspan').length,
    }));
    assert(layout.lines > 1 && layout.width <= 156.5, `Long text must wrap: ${JSON.stringify(layout)}`);
    await ui.node(fixture.id).click();
    await ui.button('适应文字').click();
    saved = await ui.save();
    assert(saved.elements[0].height >= layout.lines * 18 * 1.2);
    await ui.clearNotices();
    await page.screenshot({ path: path.join(output, 'text-layout-light.png') });
    await ui.button('导出').click();
    await page.getByText('SVG 矢量', { exact: true }).click();
    const svg = (await ui.download(() => ui.button('下载 SVG').click())).toString('utf8');
    const exportLines = await page.evaluate(source => new DOMParser().parseFromString(source, 'image/svg+xml').querySelectorAll('text tspan').length, svg);
    assert(exportLines >= 2);
    await page.keyboard.press('Escape');
    console.log('PASS 长中文自动换行、适应文字、SVG排版与文件扩展往返');

    await ui.load(drawing('组合变换', [shape('a', 100, 160, 160, 80, '输入'), shape('b', 360, 160, 160, 80, '处理'), {
      ...shape('edge', 260, 200, 100, 0), type: 'arrow', style: { ...style, fill: 'none' },
      startPoint: { x: 260, y: 200 }, endPoint: { x: 360, y: 200 },
      startBinding: { elementId: 'a', side: 'right' }, endBinding: { elementId: 'b', side: 'left' },
      startHead: 'none', endHead: 'arrow', routeMode: 'straight',
    }]));
    await key('ControlOrMeta+a'); await key('Control+g');
    await ui.action('适应画布'); await ui.clearNotices();
    const before = await ui.save();
    await ui.dragHandle('se', 84, 16);
    const resized = await ui.save();
    const a = resized.elements.find(el => el.id === 'a'), b = resized.elements.find(el => el.id === 'b');
    assert(a.width > 160); closeTo(a.width / a.height, 2, 'Group aspect ratio');
    closeTo((b.x - a.x) / a.width, 260 / 160, 'Relative spacing');
    const edge = resized.elements.find(el => el.id === 'edge');
    closeTo(edge.startPoint.x, a.x + a.width, 'Scaled anchor');
    await key('Control+z'); assert.deepEqual((await ui.save()).elements, before.elements);
    await key('Control+Shift+z'); assert.deepEqual((await ui.save()).elements, resized.elements);
    await ui.dragHandle('rotate', 80, 40);
    const rotated = await ui.save();
    assert(rotated.elements.find(el => el.id === 'a').rotation !== 0);
    await key('Control+z'); assert.deepEqual((await ui.save()).elements, resized.elements);
    await ui.clearNotices(); await page.screenshot({ path: path.join(output, 'group-transform.png') });
    console.log('PASS 组合整体缩放、旋转、锚点跟随及单次撤销重做');

    await ui.node('a').click(); await key('ControlOrMeta+c');
    await key('ControlOrMeta+v'); await count(6); // selecting a grouped member copies the entire graph
    const outside = await context.newPage();
    await outside.setContent('<textarea aria-label="外部文字"></textarea>');
    await outside.getByRole('textbox').fill('实验数据处理模块');
    await outside.getByRole('textbox').press('ControlOrMeta+a'); await outside.getByRole('textbox').press('ControlOrMeta+c');
    await page.bringToFront(); await key('ControlOrMeta+v'); await count(7);
    saved = await ui.save(); assert.equal(saved.elements.at(-1).type, 'text');
    assert.equal(saved.elements.at(-1).text, '实验数据处理模块');
    await outside.close();
    await ui.load({ ...before, name: '跨页复制源' });
    await ui.node('a').click(); await key('ControlOrMeta+c');
    const second = await context.newPage();
    await second.goto(url); const secondUi = editor(second, output); await secondUi.canvas.waitFor();
    await secondUi.load(drawing('跨页粘贴', []));
    await secondUi.focusCanvas(); await second.keyboard.press('ControlOrMeta+v');
    await secondUi.canvas.locator('[data-element-id][aria-label]').first().waitFor();
    const pasted = await secondUi.save();
    assert.equal(pasted.elements.length, 3);
    const ids = new Set(pasted.elements.map(el => el.id));
    assert(!ids.has('a') && !ids.has('b'));
    for (const el of pasted.elements.filter(el => el.type === 'arrow')) {
      assert(ids.has(el.startBinding.elementId) && ids.has(el.endBinding.elementId));
    }
    await second.close(); await page.bringToFront();
    console.log('PASS 系统剪贴板新内容、跨标签子图复制与引用重映射');

    await ui.load(drawing('图片编辑', []));
    const pngData = await page.evaluate(() => {
      const canvas = document.createElement('canvas'); canvas.width = 200; canvas.height = 100;
      const ctx = canvas.getContext('2d'); ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, 200, 100);
      ctx.fillStyle = '#2563EB'; ctx.beginPath(); ctx.arc(100, 50, 35, 0, Math.PI * 2); ctx.fill();
      return canvas.toDataURL('image/png');
    });
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), ui.action('插入图片')]);
    await chooser.setFiles({ name: 'ratio.png', mimeType: 'image/png', buffer: Buffer.from(pngData.split(',')[1], 'base64') });
    await ui.canvas.locator('image').waitFor();
    await ui.dragHandle('se', 100, 15);
    const image = (await ui.save()).elements[0];
    closeTo(image.width / image.height, 2, 'Image aspect ratio');
    assert.equal(image.originalWidth, 200); assert.equal(image.originalHeight, 100);
    const widthInput = page.getByRole('spinbutton', { name: 'W', exact: true });
    const heightInput = page.getByRole('spinbutton', { name: 'H', exact: true });
    await ui.expand('位置与变换');
    await widthInput.fill('400'); await widthInput.press('Enter');
    closeTo((await ui.save()).elements[0].height, 200, 'Width input respects image ratio');
    await page.getByRole('checkbox', { name: '锁定宽高比' }).uncheck();
    await heightInput.fill('150'); await heightInput.press('Enter');
    closeTo((await ui.save()).elements[0].height, 150, 'Unlocked image allows free sizing');
    await ui.button('恢复原始比例').click();
    closeTo((await ui.save()).elements[0].height, 200, 'Restore intrinsic ratio');
    await ui.button('导出').click();
    await page.getByText('PNG 位图', { exact: true }).click();
    const colorPng = await ui.download(() => ui.button('下载 PNG').click());
    await page.getByRole('checkbox', { name: '灰度导出' }).check();
    const grayPng = await ui.download(() => ui.button('下载 PNG').click());
    const channelDifference = async bytes => page.evaluate(async base64 => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
      const c = document.createElement('canvas'); c.width = bitmap.width; c.height = bitmap.height;
      const ctx = c.getContext('2d'); ctx.drawImage(bitmap, 0, 0);
      const pixels = ctx.getImageData(0, 0, c.width, c.height).data;
      let maxDifference = 0;
      for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 3] > 240) {
        maxDifference = Math.max(maxDifference, Math.abs(pixels[i] - pixels[i + 2]));
      }
      return maxDifference;
    }, bytes.toString('base64'));
    assert(await channelDifference(colorPng) > 100); assert(await channelDifference(grayPng) <= 2);
    await page.keyboard.press('Escape');
    saved = await ui.save(); await ui.load({ ...saved, name: '图片重开' });
    assert.equal((await ui.save()).elements[0].src, pngData);
    const transfer = await page.evaluateHandle(async data => {
      const files = new DataTransfer();
      const blob = await (await fetch(data)).blob();
      files.items.add(new File([blob], 'drop.png', { type: 'image/png' }));
      files.items.add(new File([blob], 'second.png', { type: 'image/png' }));
      return files;
    }, pngData);
    const dropArea = await ui.canvas.boundingBox();
    await ui.canvas.dispatchEvent('drop', { dataTransfer: transfer, clientX: dropArea.x + 100, clientY: dropArea.y + 100 });
    await count(3); await key('Control+z'); await count(1);
    await key('Control+Shift+z'); await count(3);
    await key('Control+z'); await count(1); await transfer.dispose();
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.evaluate(async data => {
      const blob = await (await fetch(data)).blob();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    }, pngData);
    await key('ControlOrMeta+v'); await count(2);
    assert((await ui.save()).elements.every(el => el.type === 'image'));
    await key('Control+z'); await count(1);
    console.log('PASS 图片默认保比、原始尺寸、保存重开与彩色/灰度PNG实际像素');

    await ui.load(drawing('正交避障回归', [shape('route-a', 100, 200, 160, 80), shape('route-b', 500, 200, 160, 80),
      shape('obstacle', 330, 80, 100, 60), {
        ...shape('route-edge', 260, 240, 240, 0), type: 'arrow', style: { ...style, fill: 'none' },
        startPoint: { x: 260, y: 240 }, endPoint: { x: 500, y: 240 },
        startBinding: { elementId: 'route-a', side: 'right' }, endBinding: { elementId: 'route-b', side: 'left' },
        startHead: 'none', endHead: 'arrow', routeMode: 'orthogonal',
      }]));
    const route = ui.node('route-edge').locator('path').first();
    const routeBefore = await route.getAttribute('d');
    const obstacleBox = await ui.node('obstacle').boundingBox();
    const ox = obstacleBox.x + obstacleBox.width / 2, oy = obstacleBox.y + obstacleBox.height / 2;
    await page.mouse.move(ox, oy); await page.mouse.down();
    await page.mouse.move(ox, oy + 120 * obstacleBox.width / 100, { steps: 12 }); await page.mouse.up();
    const detour = await route.getAttribute('d');
    assert.notEqual(detour, routeBefore);
    await key('Control+z'); assert.equal(await route.getAttribute('d'), routeBefore);
    await key('Control+Shift+z'); assert.equal(await route.getAttribute('d'), detour);
    await ui.button('导出').click();
    await page.getByText('SVG 矢量', { exact: true }).click();
    const routedSvg = (await ui.download(() => ui.button('下载 SVG').click())).toString('utf8');
    assert(routedSvg.includes(`d="${detour}"`));
    await page.keyboard.press('Escape');
    console.log('PASS 图片拖放/系统截图粘贴；第三节点移动触发正交避障、撤销重做与导出路径一致');

    await ui.load({ ...before, name: '保存组件' });
    await key('ControlOrMeta+a');
    await ui.showLayers();
    await page.getByRole('tab', { name: '组件库', exact: true }).click();
    const library = page.getByRole('region', { name: '个人组件库', exact: true });
    await library.getByRole('button', { name: '保存选区', exact: true }).click();
    const nameInput = page.getByRole('textbox', { name: '组件名称', exact: true });
    await nameInput.fill('输入处理模块');
    await page.getByRole('form', { name: '保存个人组件' }).getByRole('button', { name: '保存', exact: true }).click();
    await library.getByRole('button', { name: '插入个人组件 输入处理模块', exact: true }).waitFor();
    await library.getByRole('button', { name: '重命名组件 输入处理模块' }).click();
    await nameInput.fill('课程数据管线');
    await nameInput.dispatchEvent('keydown', { key: 'Escape', code: 'Escape', isComposing: true, keyCode: 229 });
    await page.locator('[data-editor-popover]').evaluate(async el => { await Promise.all(el.getAnimations({ subtree: true }).map(animation => animation.finished.catch(() => {}))); });
    assert.equal(await page.getByRole('form', { name: '重命名个人组件' }).count(), 1);
    assert.equal(await nameInput.inputValue(), '课程数据管线');
    await page.getByRole('form', { name: '重命名个人组件' }).getByRole('button', { name: '保存', exact: true }).click();
    const packageBytes = await ui.download(() => library.getByRole('button', { name: '导出', exact: true }).click());
    const bundle = JSON.parse(packageBytes.toString('utf8'));
    assert.equal(bundle.items.length, 1); assert.equal(bundle.items[0].fragment.elements.length, 3);
    await key('Escape');
    await library.getByRole('button', { name: '删除组件 课程数据管线' }).click();
    await page.getByRole('group', { name: '删除组件 课程数据管线' }).getByRole('button', { name: '确认删除' }).click();
    await library.getByRole('button', { name: '插入个人组件 课程数据管线' }).waitFor({ state: 'detached' });
    await page.getByRole('group', { name: '删除组件 课程数据管线' }).waitFor({ state: 'detached' });
    assert(await library.getByRole('button', { name: '导入', exact: true }).evaluate(el => el === document.activeElement));
    assert.equal((await ui.save()).elements.length, 3);
    const importPackage = async () => {
      const [choose] = await Promise.all([page.waitForEvent('filechooser'), library.getByRole('button', { name: '导入', exact: true }).click()]);
      await choose.setFiles({ name: '课程组件.vdlib.json', mimeType: 'application/json', buffer: packageBytes });
      await library.getByRole('button', { name: '插入个人组件 课程数据管线' }).waitFor();
    };
    await importPackage(); await importPackage();
    assert.equal(await library.getByRole('button', { name: /^插入个人组件/ }).count(), 1);
    await page.reload(); await ui.canvas.waitFor();
    await ui.showLayers();
    await page.getByRole('tab', { name: '组件库', exact: true }).click();
    await library.getByRole('button', { name: '插入个人组件 课程数据管线' }).waitFor();
    await ui.load(drawing('插入组件', []));
    await library.getByRole('button', { name: '插入个人组件 课程数据管线' }).click();
    await count(3);
    const inserted = await ui.save();
    assert.equal(Object.keys(inserted.groups).length, 1);
    const insertedIds = new Set(inserted.elements.map(el => el.id));
    assert(!insertedIds.has('a'));
    const insertedArrow = inserted.elements.find(el => el.type === 'arrow');
    assert(insertedIds.has(insertedArrow.startBinding.elementId) && insertedIds.has(insertedArrow.endBinding.elementId));
    await key('Control+z'); await count(0); await key('Control+Shift+z'); await count(3);
    await ui.clearNotices(); await page.screenshot({ path: path.join(output, 'personal-library-light.png') });
    await ui.action('切换到暗色主题');
    await library.getByRole('button', { name: '重命名组件 课程数据管线' }).click();
    await nameInput.waitFor({ state: 'visible' });
    await page.locator('[data-editor-popover]').evaluate(async el => { await Promise.all(el.getAnimations({ subtree: true }).map(animation => animation.finished.catch(() => {}))); });
    await page.screenshot({ path: path.join(output, 'personal-library-dark.png') });
    await nameInput.press('Escape');
    await library.getByRole('button', { name: '重命名组件 课程数据管线' }).click();
    await nameInput.waitFor({ state: 'visible' });
    await page.locator('[data-editor-popover]').evaluate(async el => { await Promise.all(el.getAnimations({ subtree: true }).map(animation => animation.finished.catch(() => {}))); });
    assert.equal(await page.getByRole('form', { name: '重命名个人组件' }).count(), 1);
    await nameInput.press('Escape');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByRole('form', { name: '重命名个人组件' }).waitFor({ state: 'detached' });
    assert(await library.getByRole('button', { name: '重命名组件 课程数据管线' }).evaluate(el => el === document.activeElement));
    await page.setViewportSize({ width: 390, height: 844 });
    await ui.action('图层面板');
    await page.getByRole('tab', { name: '组件库', exact: true }).click();
    await library.getByRole('button', { name: '重命名组件 课程数据管线' }).click();
    await nameInput.waitFor({ state: 'visible' });
    const formBox = await page.getByRole('form', { name: '重命名个人组件' }).boundingBox();
    assert(formBox.x >= 0 && formBox.x + formBox.width <= 390);
    await page.screenshot({ path: path.join(output, 'personal-library-mobile.png') });
    await nameInput.press('Escape');
    console.log('PASS 个人组件保存/命名/删除/导入导出/刷新/插入与撤销，深浅色、窄屏及减少动态焦点返回');
    assert.deepEqual(errors, []);
    console.log('PASS 编辑增强回归，无浏览器未捕获异常');
  } catch (error) {
    await page.screenshot({ path: path.join(output, 'failure.png'), fullPage: true }).catch(() => {});
    console.error(error); console.error((await page.locator('body').innerText()).slice(0, 1500));
    process.exitCode = 1;
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
