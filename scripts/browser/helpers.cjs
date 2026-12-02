const fs = require('node:fs/promises');
const path = require('node:path');

const style = { stroke: '#2563EB', fill: '#DBEAFE', strokeWidth: 2, strokeDash: 'solid', opacity: 1 };
const label = text => ({ text, fontFamily: 'sans', fontSize: 18, color: '#0F172A' });
function shape(id, x, y, width, height, text = '') {
  return { id, type: 'rect', name: id, groupId: null, x, y, width, height, rotation: 0,
    visible: true, locked: false, style: { ...style }, cornerRadius: 8, ...(text ? { label: label(text) } : {}) };
}
function drawing(name, elements, extra = {}) {
  return { schemaVersion: 1, name, updatedAt: '2026-12-02T00:00:00Z',
    canvas: { background: '#FFFFFF', theme: 'light', gridEnabled: false, gridSize: 20, snapEnabled: false },
    elements, groups: {}, ...extra };
}
function editor(page, output) {
  let downloads = 0;
  const canvas = page.getByRole('group', { name: '矢量绘图画布' });
  const button = name => page.getByRole('button', { name, exact: true });
  const node = id => canvas.locator(`g[data-element-id="${id}"][aria-label]`);
  async function download(action) {
    const [item] = await Promise.all([page.waitForEvent('download'), action()]);
    const filename = path.join(output, `${++downloads}-${item.suggestedFilename()}`);
    await item.saveAs(filename);
    return fs.readFile(filename);
  }
  async function load(data) {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button('打开文件').click()]);
    await chooser.setFiles({ name: `${data.name}.vdraft.json`, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) });
    await page.waitForFunction(name => document.querySelector('input[aria-label="文档标题"]')?.value === name, data.name);
  }
  const save = async () => JSON.parse((await download(() => button('保存文件').click())).toString('utf8'));
  async function clearNotices() {
    const close = page.getByRole('button', { name: /^关闭通知：/ });
    while (await close.count()) await close.first().click();
  }
  async function focusCanvas() {
    await canvas.focus();
  }
  async function dragHandle(handle, dx, dy) {
    const target = canvas.locator(`[data-handle="${handle}"]`);
    await target.waitFor({ state: 'visible' });
    const box = await target.boundingBox();
    if (!box) throw new Error(`Missing visible ${handle} handle`);
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 12 });
    await page.mouse.up();
  }
  return { canvas, button, node, download, load, save, clearNotices, focusCanvas, dragHandle };
}
module.exports = { shape, drawing, editor, style, label };
