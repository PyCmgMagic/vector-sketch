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
const actionMenus = {
  新建文档: '文档菜单', 打开文件: '文档菜单', 保存文件: '文档菜单',
  '导入 Mermaid': '文档菜单', 模板库: '文档菜单',
  网格: '视图菜单', 智能吸附: '视图菜单', 切换到暗色主题: '视图菜单', 切换到亮色主题: '视图菜单',
  快捷键说明: '视图菜单', 图层面板: '视图菜单', 属性面板: '视图菜单',
  界面配色: '视图菜单',
  适应画布: '视图菜单', 灰度打印预览: '视图菜单',
  抓手: '更多工具', 直线: '更多工具', 自由画笔: '更多工具', 菱形: '更多工具',
  插入图片: '更多工具', 组件库: '更多工具', 绘图设置: '更多工具',
  数据库: '更多工具', 输入输出: '更多工具', 文档卡片: '更多工具', 模块容器: '更多工具',
};

/** Follow the same visible toolbar/menu entry points as a user. */
async function clickEditorAction(page, name, options = {}) {
  const direct = page.getByRole('button', { name, exact: true });
  if (await direct.isVisible()) return direct.click(options);
  const menuName = actionMenus[name];
  if (!menuName) throw new Error(`No visible editor action: ${name}`);
  await page.getByRole('button', { name: menuName, exact: true }).click();
  const item = page.getByRole('menuitem', { name, exact: true })
    .or(page.getByRole('menuitemcheckbox', { name, exact: true }))
    .or(page.getByRole('menuitemradio', { name, exact: true }));
  await item.click(options);
  await page.getByRole('menu').waitFor({ state: 'hidden' });
}

async function expandSection(page, name) {
  const section = page.locator('details').filter({ has: page.locator('summary', { hasText: name }) }).first();
  if (await section.getAttribute('open') === null) await section.locator(':scope > summary').click();
}

async function showLayers(page) {
  const panel = page.getByRole('complementary', { name: '图层大纲', exact: true });
  if (!(await panel.isVisible())) {
    const tab = page.getByRole('tab', { name: /^图层 \(/ });
    if (!(await tab.isVisible())) await clickEditorAction(page, '图层面板');
    await tab.click();
  }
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
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), clickEditorAction(page, '打开文件')]);
    await chooser.setFiles({ name: `${data.name}.vdraft.json`, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) });
    await page.waitForFunction(name => document.querySelector('input[aria-label="文档标题"]')?.value === name, data.name);
  }
  const save = async () => JSON.parse((await download(() => clickEditorAction(page, '保存文件'))).toString('utf8'));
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
  return { canvas, button, node, download, load, save, clearNotices, focusCanvas, dragHandle,
    action: (name, options) => clickEditorAction(page, name, options),
    expand: name => expandSection(page, name), showLayers: () => showLayers(page) };
}
module.exports = { shape, drawing, editor, style, label, clickEditorAction, expandSection, showLayers };
