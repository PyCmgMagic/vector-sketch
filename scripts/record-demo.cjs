// Record the real UI. No editor Store or draft data is injected.
// pnpm build && pnpm exec vite preview --host 127.0.0.1 --port 3000
// node scripts/record-demo.cjs http://127.0.0.1:3000 [--rehearsal]
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const rehearsal = process.argv.includes('--rehearsal');
const pace = rehearsal ? 0.12 : 1;
const url = process.argv.find(arg => /^https?:/.test(arg)) || 'http://127.0.0.1:3000';
const output = path.resolve(__dirname, '../../output/playwright/2026-12-05-demo-track1', `${rehearsal ? 'rehearsal' : 'record'}-${Date.now()}`);
const timeline = [];
const menus = { '网格': '视图菜单', '界面配色': '视图菜单', '保存文件': '文档菜单', '打开文件': '文档菜单', '新建文档': '文档菜单' };

async function main() {
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1920, height: 1000 }, locale: 'zh-CN',
    deviceScaleFactor: 1, acceptDownloads: true, recordVideo: { dir: output, size: { width: 1920, height: 1000 } } });
  // Recording-only cursor overlay. It follows real mouse events and never changes application data.
  await context.addInitScript(() => {
    addEventListener('DOMContentLoaded', () => {
      const cursor = document.createElement('div');
      cursor.setAttribute('aria-hidden', 'true');
      cursor.style.cssText = 'position:fixed;left:0;top:0;width:26px;height:30px;pointer-events:none;z-index:2147483647;transform:translate(-80px,-80px);filter:drop-shadow(0 1px 2px #0004)';
      cursor.innerHTML = '<svg viewBox="0 0 26 30"><path d="M3 2 L3 24 L9 18 L14 28 L18 26 L13 16 L23 16 Z" fill="white" stroke="#262936" stroke-width="1.4"/></svg>';
      document.body.append(cursor);
      addEventListener('pointermove', e => { cursor.style.transform = `translate(${e.clientX}px,${e.clientY}px)`; }, { passive: true });
      addEventListener('pointerdown', e => {
        const pulse = document.createElement('div');
        pulse.style.cssText = `position:fixed;left:${e.clientX - 19}px;top:${e.clientY - 19}px;width:38px;height:38px;border:2px solid #7565dd;background:#7565dd22;border-radius:50%;pointer-events:none;z-index:2147483646`;
        document.body.append(pulse);
        pulse.animate([{ opacity: .8, transform: 'scale(.6)' }, { opacity: 0, transform: 'scale(1.5)' }], { duration: 450 }).onfinish = () => pulse.remove();
      }, { passive: true });
    });
  });
  const page = await context.newPage();
  const start = Date.now();
  const seconds = () => (Date.now() - start) / 1000;
  const pause = ms => page.waitForTimeout(ms * pace);
  const button = name => page.getByRole('button', { name, exact: true });
  const canvas = page.getByRole('group', { name: '矢量绘图画布', exact: true });
  const node = text => canvas.locator('g[data-element-id][aria-label]').filter({ hasText: text });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  let downloads = 0;
  async function point(locator) {
    await locator.waitFor({ state: 'visible' });
    assert.equal(await locator.count(), 1, 'Recording target must be unique');
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    assert(box); return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }
  async function click(locator) {
    const at = await point(locator);
    await page.mouse.move(at.x, at.y, { steps: rehearsal ? 3 : 24 });
    await pause(250); await locator.click(); await pause(750);
  }
  async function drag(x, y, dx, dy) {
    await page.mouse.move(x, y, { steps: 20 }); await pause(400); await page.mouse.down();
    for (let i = 1; i <= 32; i++) {
      await page.mouse.move(x + dx * i / 32, y + dy * i / 32); await pause(24);
    }
    await page.mouse.up(); await pause(850);
  }
  async function field(locator, text) {
    await click(locator); await locator.fill(String(text)); await pause(900); await locator.press('Tab'); await pause(500);
  }
  async function action(name) {
    if (await button(name).isVisible()) return click(button(name));
    await click(button(menus[name]));
    const menu = page.getByRole('menu');
    await click(menu.getByRole('menuitem', { name, exact: true }).or(menu.getByRole('menuitemcheckbox', { name, exact: true })));
    await menu.waitFor({ state: 'hidden' });
  }
  async function chapter(text, run, minimum = 10000) {
    const mark = { start: seconds(), end: 0, text };
    const began = Date.now(); console.log(`RECORD ${text}`);
    await run();
    await pause(Math.max(0, minimum - (Date.now() - began) / pace));
    mark.end = seconds(); timeline.push(mark);
    await page.screenshot({ path: path.join(output, `chapter-${String(timeline.length).padStart(2, '0')}.png`) });
  }
  async function setLabel(text) { await field(page.getByRole('textbox', { name: '标签文字', exact: true }), text); }
  async function extend(side, text, type) {
    await click(button(`向${side}延伸节点`));
    if (type) { await click(page.getByRole('combobox', { name: '图形类型', exact: true })); await page.keyboard.press('Escape');
      await page.getByRole('combobox', { name: '图形类型', exact: true }).selectOption(type); await pause(700); }
    await setLabel(text);
  }
  async function download(run, filename) {
    const [file] = await Promise.all([page.waitForEvent('download'), run()]);
    const target = path.join(output, filename || `${++downloads}-${file.suggestedFilename()}`);
    await file.saveAs(target); return target;
  }
  let clipStart = 0, clipEnd = 0;
  try {
    await page.goto(url); await canvas.waitFor(); await page.evaluate(() => document.fonts.ready);
    await pause(700); clipStart = seconds();
    await chapter('VectorDraft · 图构｜从空白画布完成一张可编辑的设备借用流程图', async () => {
      await field(page.getByRole('textbox', { name: '文档标题' }), '实验设备借用流程');
      await action('网格');
    }, 8500);
    await chapter('01 绘制与标注｜拖出节点，双击输入文字，再应用成套配色', async () => {
      await click(button('矩形')); await drag(260, 390, 190, 84);
      await click(button('选择'));
      const shape = canvas.locator('g[data-element-id][aria-label]');
      await shape.dblclick();
      const inline = page.getByRole('textbox', { name: '编辑图形标签' });
      await inline.fill('提交申请'); await pause(1400); await inline.press('Enter');
      await click(button('鸢尾配色')); await pause(1800);
    }, 12500);
    await chapter('02 连续构图｜点击节点旁的加号，自动创建下一步和绑定连线', async () => {
      await extend('右', '校验材料');
      await extend('右', '审核通过', 'diamond');
    }, 19000);
    await chapter('03 按语义换形｜把归档节点改为数据库，原有连接关系继续保留', async () => {
      await extend('右', '预约入库', 'cylinder');
      await click(button('梅紫配色'));
      await extend('右', '领取设备', 'rect');
      await click(button('鸢尾配色'));
    }, 18500);
    await chapter('04 添加分支｜向下延伸退回步骤，再为两条分支标明条件', async () => {
      await click(node('审核通过')); await extend('下', '补充资料', 'rect');
      await click(button('雾紫配色'));
      const edgeIds = await canvas.locator('g[data-element-id][aria-label="箭头"]').evaluateAll(items => items.map(item => item.getAttribute('data-element-id')));
      assert.equal(edgeIds.length, 5);
      for (const [index, label] of [[2, '通过'], [4, '退回']]) {
        await canvas.click({ position: { x: 1100, y: 180 } });
        const edge = canvas.locator(`g[data-element-id="${edgeIds[index]}"][aria-label]`);
        // SVG straight segments can have a zero-height bounding box; use their rendered midpoint.
        const at = await edge.evaluate(item => { const box = item.getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; });
        await page.mouse.move(at.x, at.y, { steps: 18 }); await pause(500);
        await page.mouse.click(at.x, at.y);
        await field(page.getByRole('textbox', { name: '连线标签', exact: true }), label);
      }
      await click(button('适应画布'));
    }, 20500);
    await chapter('05 字体与排版｜用真实字样选择字体，并独立调整字号', async () => {
      await click(node('预约入库'));
      const font = page.getByRole('radiogroup', { name: '字体族', exact: true });
      await click(font.getByRole('radio', { name: '衬线', exact: true })); await pause(1500);
      await click(font.getByRole('radio', { name: '无衬线', exact: true }));
      await field(page.getByRole('spinbutton', { name: '字号', exact: true }), 20);
    }, 13500);
    await chapter('06 移动与撤销｜拖动节点，箭头随之更新；一次撤销恢复整段拖动', async () => {
      const at = await point(node('预约入库')); await drag(at.x, at.y, 0, -95); await pause(1800);
      await click(button('撤销')); await pause(1200); await click(button('重做')); await pause(1500);
    }, 12000);
    await chapter('07 精确变换｜缩放与旋转都有即时反馈，也能随时撤销', async () => {
      const resize = canvas.locator('[data-handle="se"]');
      const at = await point(resize); await drag(at.x, at.y, 28, 20); await pause(1000);
      await click(button('撤销'));
      const spin = await point(canvas.locator('[data-handle="rotate"]'));
      await drag(spin.x, spin.y, 60, 30); await pause(1400); await click(button('撤销'));
    }, 14000);
    await chapter('08 快速定位｜在命令菜单中搜索，再定位画布中的文字', async () => {
      await click(button('命令菜单'));
      await field(page.getByRole('combobox', { name: '搜索命令', exact: true }), '查找');
      await click(page.getByRole('option', { name: /查找画布文字/ }));
      const search = page.getByRole('searchbox', { name: '查找画布内容', exact: true });
      await click(search); await search.fill('预约'); await pause(1600); await search.press('Enter'); await pause(1700);
      await click(button('图层面板')); await click(button('适应画布'));
    }, 15000);
    await chapter('09 界面偏好｜多套强调色可选，界面配色独立于作品颜色', async () => {
      await action('界面配色');
      const palette = page.getByRole('dialog', { name: '界面配色', exact: true });
      await click(palette.getByRole('radio', { name: '晴蓝', exact: true })); await pause(1400);
      await click(palette.getByRole('radio', { name: '鸢尾', exact: true }));
      await click(button('关闭界面配色'));
      await canvas.click({ position: { x: 1000, y: 160 } }); await pause(800);
    }, 10500);
    let saved;
    await chapter('10 保存源文件｜下载可继续编辑的项目文件，保留节点和绑定连线', async () => {
      saved = await download(() => action('保存文件'), '实验设备借用流程.vdraft.json');
      const doc = JSON.parse(await fs.readFile(saved, 'utf8'));
      assert.equal(doc.elements.length, 11);
      assert.equal(doc.elements.filter(item => item.type === 'arrow').length, 5);
      assert(doc.elements.filter(item => item.type === 'arrow').every(item => item.startBinding && item.endBinding));
      await pause(2300);
    }, 8500);
    await chapter('11 文件重开｜新建空白文档，再打开刚才下载的文件，继续编辑', async () => {
      page.once('dialog', dialog => dialog.accept());
      await action('新建文档');
      assert.equal(await canvas.locator('g[data-element-id][aria-label]').count(), 0);
      await pause(1800);
      const chooser = page.waitForEvent('filechooser'); await action('打开文件');
      await (await chooser).setFiles(saved); await node('预约入库').waitFor(); await pause(2300);
      const roundtrip = JSON.parse(await fs.readFile(await download(() => action('保存文件'), 'roundtrip.vdraft.json'), 'utf8'));
      const original = JSON.parse(await fs.readFile(saved, 'utf8'));
      assert.deepEqual(roundtrip.elements, original.elements); assert.deepEqual(roundtrip.groups, original.groups);
    }, 15500);
    await chapter('12 导出成品｜同时提供 SVG 矢量与 PNG，直接用于课程报告', async () => {
      await click(button('导出'));
      const dialog = page.getByRole('dialog', { name: '导出图像', exact: true });
      await click(dialog.getByRole('radio', { name: 'SVG 矢量', exact: true }));
      const svg = await download(() => click(button('下载 SVG')), '实验设备借用流程.svg');
      assert((await fs.readFile(svg, 'utf8')).includes('预约入库'));
      await click(dialog.getByRole('radio', { name: 'PNG 位图', exact: true }));
      await click(dialog.getByRole('radio', { name: '指定宽度', exact: true }));
      await click(dialog.getByRole('button', { name: '1600 px', exact: true }));
      const png = await download(() => click(button('下载 PNG')), '实验设备借用流程.png');
      const bytes = await fs.readFile(png); assert.equal(bytes.readUInt32BE(16), 1600);
      await pause(2200); await page.keyboard.press('Escape');
    }, 18000);
    await chapter('完成｜创建、编辑、保存重开、导出，形成可验证的完整绘图流程', async () => {
      await click(button('适应画布'));
      if (await button('关闭属性面板').isVisible()) await click(button('关闭属性面板'));
      await canvas.click({ position: { x: 1000, y: 160 } }); await pause(1200);
      await page.mouse.move(1850, 930, { steps: 20 });
    }, 7000);
    clipEnd = seconds(); assert.deepEqual(errors, []);
    await fs.writeFile(path.join(output, 'timeline.json'), JSON.stringify(timeline, null, 2));
    await fs.writeFile(path.join(output, 'recording.json'), JSON.stringify({ date: '2026-12-05', commit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: path.resolve(__dirname, '..') }).toString().trim(),
      viewport: { width: 1920, height: 1000 }, clipStart, clipEnd, subtitles: timeline.length, errors, roundtrip: 'elements and groups equal',
      source: 'Real browser interactions; only a cursor/highlight overlay is injected. No application state injection.' }, null, 2));
    console.log('SUCCESS ' + output);
  } catch (error) {
    await page.screenshot({ path: path.join(output, 'failure.png') }).catch(() => {});
    await fs.writeFile(path.join(output, 'failure.txt'), String(error) + '\n' + await page.locator('body').ariaSnapshot());
    console.error('FAILED ' + output); throw error;
  } finally {
    await context.close(); await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
