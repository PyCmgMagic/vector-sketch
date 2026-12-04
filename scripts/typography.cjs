const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const { drawing, editor, shape, label } = require('./browser/helpers.cjs');

const output = path.resolve('test-results/typography');
const fixture = () => drawing('字体验收 Typography 2026', [
  { ...shape('sans', 120, 120, 240, 110, '流程模块 · System 123'), label: { ...label('流程模块 · System 123'), fontFamily: 'sans' } },
  { ...shape('serif', 420, 120, 240, 110, '书籍文字 · Report 123'), label: { ...label('书籍文字 · Report 123'), fontFamily: 'serif' } },
  { ...shape('mono', 120, 310, 240, 110, '工程数值 · x = 128'), label: { ...label('工程数值 · x = 128'), fontFamily: 'mono' } },
]);
const family = locator => locator.evaluate(element => getComputedStyle(element).fontFamily);
const focused = locator => locator.evaluate(element => element === document.activeElement);
const find = (document, id) => document.elements.find(element => element.id === id);

async function waitForFamily(page, id, expected) {
  await page.waitForFunction(({ id, expected }) => document.querySelector(
    `[aria-label="矢量绘图画布"] g[data-element-id="${id}"][aria-label] text`,
  )?.getAttribute('font-family')?.includes(expected), { id, expected });
}

async function assertLocalFonts(page, requests, origin) {
  await page.evaluate(() => document.fonts.ready);
  const loaded = await page.evaluate(() => [...document.fonts]
    .filter(face => face.status === 'loaded').map(face => face.family));
  for (const name of ['IBM Plex Sans Variable', 'Noto Sans SC Variable', 'IBM Plex Mono']) {
    assert(loaded.some(item => item.replaceAll('"', '') === name), `${name} is an actually loaded face`);
  }
  assert(requests.length > 0, 'The test observed real self-hosted font requests');
  for (const request of requests) assert.equal(new URL(request).origin, origin, 'Fonts are served by the editor itself');
}

async function verifyDesktop(browser, url) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await context.newPage(); page.setDefaultTimeout(10000);
  const ui = editor(page, output);
  const errors = [], fontRequests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (request.resourceType() === 'font') fontRequests.push(request.url()); });
  let downloads = 0; page.on('download', () => { downloads++; });
  const fonts = page.getByRole('radiogroup', { name: '字体族', exact: true });
  try {
    await page.goto(url); await ui.canvas.waitFor();
    await page.evaluate(() => document.fonts.ready);
    const initialFonts = await page.evaluate(() => {
      const files = performance.getEntriesByType('resource').filter(entry => /\.(?:woff2?|ttf|otf)(?:\?|$)/.test(entry.name));
      return { requests: files.length, encodedBytes: files.reduce((total, file) => total + file.encodedBodySize, 0),
        decodedBytes: files.reduce((total, file) => total + file.decodedBodySize, 0) };
    });
    console.log('FONT LOAD 空文档 ' + JSON.stringify(initialFonts));
    await ui.load(fixture()); await ui.showLayers();
    const baseline = await ui.save();
    await ui.button('sans（矩形）').click(); await fonts.waitFor();
    assert.equal(await fonts.getByRole('radio').count(), 3);
    assert(await fonts.getByRole('radio', { name: '无衬线', exact: true }).isChecked());
    const samples = await fonts.locator('span[aria-hidden="true"]').evaluateAll(elements => elements.map(element => ({
      text: element.textContent, family: getComputedStyle(element).fontFamily,
    })));
    assert.equal(samples.length, 3);
    for (const [index, expected] of ['Arial', 'Georgia', 'Consolas'].entries()) {
      assert(samples[index].text.includes('Aa 字')); assert(samples[index].family.includes(expected));
    }
    await assertLocalFonts(page, fontRequests, new URL(url).origin);
    assert.match(await family(page.locator('body')), /IBM Plex Sans Variable/);
    assert.match(await family(page.getByRole('textbox', { name: '文档标题', exact: true })), /Noto Sans SC Variable/);
    const size = page.getByRole('spinbutton', { name: '字号', exact: true });
    assert.match(await family(size), /IBM Plex Mono/);
    assert.match(await size.evaluate(element => getComputedStyle(element).fontVariantNumeric), /tabular-nums/);
    await ui.button('文档菜单').click();
    const shortcut = page.getByRole('menu', { name: '文档菜单', exact: true }).locator('kbd').first();
    assert.match(await family(shortcut), /IBM Plex/);
    await page.keyboard.press('Escape'); await page.getByRole('menu').waitFor({ state: 'detached' });
    for (const [id, expected] of [['sans', 'Arial'], ['serif', 'Georgia'], ['mono', 'Consolas']]) {
      const type = await ui.node(id).locator('text').first().getAttribute('font-family');
      assert(type.includes(expected)); assert(!/IBM Plex|Noto Sans SC Variable/.test(type), 'UI fonts never replace existing artwork families');
    }
    console.log('PASS 自托管字体真实加载且同源，界面/数值字体统一，旧作品字体保持独立');

    const sans = fonts.getByRole('radio', { name: '无衬线', exact: true });
    await sans.focus(); await sans.press('ArrowRight');
    assert(await fonts.getByRole('radio', { name: '衬线', exact: true }).isChecked());
    await waitForFamily(page, 'sans', 'Georgia');
    await page.keyboard.press('ArrowRight');
    assert(await fonts.getByRole('radio', { name: '等宽', exact: true }).isChecked());
    await waitForFamily(page, 'sans', 'Consolas');
    await page.keyboard.press('Tab'); assert(await focused(size), 'Tab leaves the native radio group once');
    await ui.focusCanvas(); await page.keyboard.press('Control+z'); await waitForFamily(page, 'sans', 'Georgia');
    await page.keyboard.press('Control+z'); await waitForFamily(page, 'sans', 'Arial');
    await page.keyboard.press('Control+Shift+z'); await waitForFamily(page, 'sans', 'Georgia');
    await page.keyboard.press('Control+Shift+z'); await waitForFamily(page, 'sans', 'Consolas');
    const changed = await ui.save();
    const expected = structuredClone(baseline.elements); find({ elements: expected }, 'sans').label.fontFamily = 'mono';
    assert.deepEqual(changed.elements, expected, 'Font selection only changes the selected label family');
    await ui.load({ ...changed, name: '字体文件复开' });
    assert.deepEqual((await ui.save()).elements, changed.elements);
    await ui.button('sans（矩形）').click();
    assert(await fonts.getByRole('radio', { name: '等宽', exact: true }).isChecked());
    await ui.clearNotices(); await page.mouse.move(0, 0);
    await page.screenshot({ path: path.join(output, 'desktop-light.png'), animations: 'disabled' });

    await ui.button('导出').click();
    await page.getByRole('radio', { name: 'SVG 矢量', exact: true }).check();
    await page.getByRole('radio', { name: '全部可见内容', exact: true }).check();
    const svg = (await ui.download(() => ui.button('下载 SVG').click())).toString('utf8');
    assert(!/IBM Plex|Noto Sans SC Variable/.test(svg), 'UI fonts are not leaked into standalone SVG output');
    const exported = await page.evaluate(text => {
      const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
      return { valid: !doc.querySelector('parsererror'), labels: [...doc.querySelectorAll('text')]
        .map(element => ({ text: [...element.querySelectorAll('tspan')].map(line => line.textContent).join(' '),
          family: element.getAttribute('font-family') })) };
    }, svg);
    assert(exported.valid);
    assert(exported.labels.some(item => item.text.includes('System 123') && item.family.includes('Consolas')));
    assert(exported.labels.some(item => item.text.includes('Report 123') && item.family.includes('Georgia')));
    await page.getByRole('radio', { name: 'PNG 位图', exact: true }).check();
    await page.getByRole('radio', { name: '原始尺寸', exact: true }).check();
    await page.getByRole('radio', { name: '1x', exact: true }).check();
    const png = await ui.download(() => ui.button('下载 PNG').click());
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert(png.readUInt32BE(16) > 0 && png.readUInt32BE(20) > 0);
    const painted = await page.evaluate(async encoded => {
      const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + encoded)).blob());
      const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
      const context = canvas.getContext('2d'); context.drawImage(bitmap, 0, 0);
      const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
      bitmap.close(); return data.some((value, index) => index % 4 === 3 && value > 0);
    }, png.toString('base64'));
    assert(painted); await page.keyboard.press('Escape');
    console.log('PASS 字体卡键盘选择/Tab、逐步撤销与重做、保存复开、SVG字族和PNG正常输出');

    await ui.action('绘图设置');
    const settings = page.getByRole('dialog', { name: '绘图设置', exact: true });
    await settings.getByRole('combobox', { name: '预设绘图工具', exact: true }).selectOption('rect');
    const creationFonts = settings.getByRole('radiogroup', { name: '新文字字体', exact: true });
    await creationFonts.getByRole('radio', { name: '衬线', exact: true }).check();
    await settings.getByRole('switch', { name: '连续绘制', exact: true }).uncheck();
    await settings.getByRole('button', { name: '使用矩形绘制', exact: true }).click();
    await settings.waitFor({ state: 'detached' });
    const before = await ui.canvas.locator('g[data-element-id][aria-label]').evaluateAll(elements => elements.map(element => element.dataset.elementId));
    await page.mouse.move(750, 540); await page.mouse.down(); await page.mouse.move(940, 650, { steps: 8 }); await page.mouse.up();
    await page.waitForFunction(count => document.querySelector('[aria-label="矢量绘图画布"]')
      .querySelectorAll('g[data-element-id][aria-label]').length === count, before.length + 1);
    const withCreated = await ui.save();
    const created = withCreated.elements.find(element => !before.includes(element.id));
    assert.equal(created.label.fontFamily, 'serif'); assert.equal(created.label.text, '');
    for (const element of changed.elements) assert.deepEqual(find(withCreated, element.id), element);
    await page.reload(); await ui.canvas.waitFor(); await ui.action('绘图设置');
    assert(await page.getByRole('radiogroup', { name: '新文字字体', exact: true })
      .getByRole('radio', { name: '衬线', exact: true }).isChecked());
    assert.equal(downloads, 6);
    assert.deepEqual(errors, []);
    console.log('PASS 新文字字体卡写入独立绘图偏好，创建与刷新生效，已有作品不被重设');
  } catch (error) {
    await page.screenshot({ path: path.join(output, 'desktop-failure.png'), fullPage: true }).catch(() => {});
    throw error;
  } finally { await context.close(); }
}

async function verifyMobile(browser, url) {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await context.newPage(); page.setDefaultTimeout(10000);
  const ui = editor(page, output), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(url); await ui.canvas.waitFor(); await ui.load(fixture()); await ui.showLayers();
    await ui.button('sans（矩形）').click(); await ui.action('属性面板');
    const fonts = page.getByRole('radiogroup', { name: '字体族', exact: true });
    await fonts.scrollIntoViewIfNeeded(); await page.evaluate(() => document.fonts.ready);
    for (const radio of await fonts.getByRole('radio').all()) {
      const box = await radio.boundingBox();
      assert(box && box.x >= 0 && box.x + box.width <= 375 && box.width >= 44 && box.height >= 44,
        'Font choices have reachable touch targets inside the panel');
    }
    await fonts.getByRole('radio', { name: '衬线', exact: true }).check(); await waitForFamily(page, 'sans', 'Georgia');
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await ui.clearNotices(); await page.screenshot({ path: path.join(output, 'mobile-light.png'), animations: 'disabled' });
    const size = page.getByRole('spinbutton', { name: '字号', exact: true });
    await size.scrollIntoViewIfNeeded(); await size.fill('20'); await size.press('Enter');
    assert.equal(await ui.node('sans').locator('text').first().getAttribute('font-size'), '20');
    const sizeBounds = await size.boundingBox();
    assert(sizeBounds && sizeBounds.y >= 0 && sizeBounds.y + sizeBounds.height <= 812, 'The inspector scrolls to its numeric field');
    await ui.action('切换到暗色主题'); await ui.action('绘图设置');
    const settings = page.getByRole('dialog', { name: '绘图设置', exact: true });
    await settings.getByRole('combobox', { name: '预设绘图工具', exact: true }).selectOption('text');
    const creationFonts = settings.getByRole('radiogroup', { name: '新文字字体', exact: true });
    await creationFonts.getByRole('radio', { name: '等宽', exact: true }).check();
    const primary = settings.getByRole('button', { name: '使用文本绘制', exact: true });
    await primary.scrollIntoViewIfNeeded();
    const bounds = await settings.boundingBox(), action = await primary.boundingBox();
    assert(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 375 && bounds.y >= 0 && bounds.y + bounds.height <= 812);
    assert(action && action.width >= bounds.width - 40 && action.y >= 0 && action.y + action.height <= 812);
    assert.equal(await settings.getAttribute('data-theme'), 'dark');
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: path.join(output, 'mobile-dark.png'), animations: 'disabled' });
    await primary.click(); await settings.waitFor({ state: 'detached' });
    assert(await focused(ui.canvas)); assert.deepEqual(errors, []);
    console.log('PASS 375px深浅主题、字体卡触屏目标、无横向溢出、可达主操作与焦点');
  } catch (error) {
    await page.screenshot({ path: path.join(output, 'mobile-failure.png'), fullPage: true }).catch(() => {});
    throw error;
  } finally { await context.close(); }
}

async function verifyFallback(browser, url) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  let blocked = 0;
  await context.route(/\.(?:woff2?|ttf|otf)(?:\?.*)?$/, route => { blocked++; return route.abort('failed'); });
  const page = await context.newPage(); page.setDefaultTimeout(10000);
  const ui = editor(page, output), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(url); await ui.canvas.waitFor(); await page.evaluate(() => document.fonts.ready);
    assert(blocked > 0, 'Font failures were actually injected');
    const title = page.getByRole('textbox', { name: '文档标题', exact: true });
    await title.fill('字体不可用仍可编辑'); await title.press('Enter');
    await ui.button('矩形').click();
    await page.mouse.move(460, 320); await page.mouse.down(); await page.mouse.move(660, 450, { steps: 8 }); await page.mouse.up();
    await ui.button('选择').click();
    const saved = await ui.save(); assert.equal(saved.name, '字体不可用仍可编辑'); assert.equal(saved.elements.length, 1);
    await ui.action('绘图设置');
    const settings = page.getByRole('dialog', { name: '绘图设置', exact: true });
    await settings.getByRole('radiogroup', { name: '新文字字体', exact: true })
      .getByRole('radio', { name: '等宽', exact: true }).check();
    assert.match(await settings.innerText(), /使用矩形绘制/);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    console.log('PASS 字体网络失败时系统字体回退，命名、绘图、保存与字体选择仍可操作');
  } catch (error) {
    await page.screenshot({ path: path.join(output, 'fallback-failure.png'), fullPage: true }).catch(() => {});
    throw error;
  } finally { await context.close(); }
}

async function verify(url) {
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch();
  try { await verifyDesktop(browser, url); await verifyMobile(browser, url); await verifyFallback(browser, url); }
  finally { await browser.close(); }
}

(async () => {
  if (process.argv[2]) { await verify(process.argv[2]); return; }
  const { preview } = await import('vite');
  const server = await preview({ preview: { host: '127.0.0.1', port: 5197, strictPort: false } });
  try {
    const address = server.httpServer.address();
    if (!address || typeof address === 'string') throw new Error('Preview server did not bind a port');
    await verify(`http://127.0.0.1:${address.port}`);
  } finally { await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve())); }
})().catch(error => { console.error(error); process.exitCode = 1; });
