const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const { shape, drawing, editor, style } = require('./browser/helpers.cjs');

const output = path.resolve('test-results/keyboard-flow');
const types = { rect: '矩形', frame: '模块容器', arrow: '箭头', text: '文本' };
const member = (doc, id) => {
  const element = doc.elements.find(item => item.id === id);
  assert(element, `Missing element ${id}`);
  return element;
};
const fixture = () => drawing('键盘流程绘图', [
  { ...shape('module', 40, 40, 900, 520, '流程模块'), type: 'frame' },
  { ...shape('source', 120, 140, 140, 72, '接收请求'), frameId: 'module' },
]);
const navigationFixture = () => drawing('绑定邻居导航', [
  { ...shape('nav-frame', 20, 20, 1500, 520, '导航模块'), type: 'frame' },
  shape('nav-source', 120, 180, 140, 72, '导航起点'),
  shape('near-unbound', 300, 180, 140, 72, '无连线的近邻'),
  { ...shape('hidden', 280, 180, 140, 72, '隐藏节点'), visible: false },
  { ...shape('locked-neighbor', 1200, 240, 140, 72, '已绑定的远邻'), locked: true },
  { ...shape('incoming', 260, 216, 940, 60), type: 'arrow', style: { ...style, fill: 'none' },
    startPoint: { x: 1200, y: 276 }, endPoint: { x: 260, y: 216 },
    startBinding: { elementId: 'locked-neighbor', side: 'left' },
    endBinding: { elementId: 'nav-source', side: 'right' },
    startHead: 'none', endHead: 'arrow', routeMode: 'orthogonal' },
]);

(async () => {
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const errors = [], scenarios = [];
  let page, ui, palette, inline;
  async function startScenario(name) {
    if (page) await page.close();
    page = await context.newPage(); page.setDefaultTimeout(10000);
    page.on('pageerror', error => errors.push(`${name}: ${error.message}`));
    const scenario = { name, downloads: 0 }; scenarios.push(scenario);
    page.on('download', () => { scenario.downloads += 1; });
    const directory = path.join(output, name); await fs.mkdir(directory, { recursive: true });
    const current = editor(page, directory);
    // Chromium throttles rapid downloads from a single page. Independent user
    // scenarios keep their own history and artifacts, below that browser limit.
    ui = { ...current, load: async data => {
      await current.load(data); await current.showLayers();
      await current.focusCanvas(); await page.keyboard.press('Control+0');
    }, save: async () => {
      assert(scenario.downloads < 8, `${name} exceeded its per-page download budget; split the scenario`);
      return current.save();
    } };
    palette = page.getByRole('dialog', { name: '命令菜单', exact: true });
    inline = page.locator('[data-inline-editor]');
    await page.goto(process.argv[2] || 'http://127.0.0.1:5189'); await ui.canvas.waitFor();
  }
  const key = async value => { await ui.focusCanvas(); await page.keyboard.press(value); };
  async function runMenuCommand(search, id) {
    await ui.button('命令菜单').click();
    const query = page.getByRole('combobox', { name: '搜索命令', exact: true });
    await query.waitFor(); await query.fill(search);
    assert.equal(await palette.getByRole('option').count(), 1, `${search} must identify one command`);
    const option = palette.locator(`[data-command-id="${id}"]`);
    assert(await option.isEnabled(), `${id} must be available for the current selection`);
    await query.press('Enter'); await palette.waitFor({ state: 'detached' });
  }
  const waitCount = expected => page.waitForFunction(expected => document.querySelector('[aria-label="矢量绘图画布"]')
    ?.querySelectorAll('g[data-element-id][aria-label]').length === expected, expected);
  // The ungrouped layer outline follows reverse document order. This also
  // disambiguates cloned nodes whose display names are deliberately retained.
  function layer(doc, id) {
    const element = member(doc, id);
    const peers = [...doc.elements].reverse().filter(item => item.name === element.name && item.type === element.type);
    return page.getByRole('button', { name: `${element.name}（${types[element.type]}）`, exact: true })
      .nth(peers.findIndex(item => item.id === id));
  }
  async function assertSelected(doc, id) {
    assert.equal(await layer(doc, id).getAttribute('aria-pressed'), 'true', `${id} must be selected`);
    assert.equal(await page.getByRole('list', { name: '图层列表', exact: true }).locator('button[aria-pressed="true"]').count(), 1);
  }
  async function assertInCanvas(id) {
    await page.waitForFunction(id => {
      const canvas = document.querySelector('[aria-label="矢量绘图画布"]')?.getBoundingClientRect();
      const node = document.querySelector(`g[data-element-id="${id}"][aria-label]`)?.getBoundingClientRect();
      return canvas && node && node.x >= canvas.x && node.right <= canvas.right
        && node.y >= canvas.y && node.bottom <= canvas.bottom;
    }, id);
  }
  try {
    await startScenario('01-extension-history');
    await ui.load(fixture()); const original = await ui.save();
    await layer(original, 'source').click();
    await key('Control+ArrowRight'); await waitCount(4);
    const first = await ui.save();
    const firstNode = first.elements.find(item => item.type === 'rect' && item.id !== 'source');
    assert(firstNode); await assertSelected(first, firstNode.id); await assertInCanvas(firstNode.id);
    const firstWire = first.elements.find(item => item.type === 'arrow');
    assert.deepEqual(firstWire.startBinding, { elementId: 'source', side: 'right' });
    assert.deepEqual(firstWire.endBinding, { elementId: firstNode.id, side: 'left' });
    assert(firstNode.x > member(first, 'source').x + member(first, 'source').width);

    await key('Meta+ArrowDown'); await waitCount(6);
    const chain = await ui.save();
    const secondNode = chain.elements.find(item => item.type === 'rect' && !first.elements.some(old => old.id === item.id));
    const secondWire = chain.elements.find(item => item.type === 'arrow' && item.id !== firstWire.id);
    assert(secondNode && secondWire); await assertSelected(chain, secondNode.id); await assertInCanvas(secondNode.id);
    assert.equal(chain.elements.filter(item => item.type === 'rect').length, 3);
    assert.deepEqual(secondWire.startBinding, { elementId: firstNode.id, side: 'bottom' });
    assert.deepEqual(secondWire.endBinding, { elementId: secondNode.id, side: 'top' });
    assert(secondNode.y > firstNode.y + firstNode.height);
    for (const item of [firstNode, firstWire, secondNode, secondWire]) assert.equal(item.frameId, 'module');
    for (const item of [firstNode, secondNode]) {
      assert.deepEqual(item.style, member(original, 'source').style);
      assert.deepEqual(item.label, member(original, 'source').label);
    }
    await key('Control+z'); await waitCount(4); assert.deepEqual((await ui.save()).elements, first.elements);
    await key('Control+z'); await waitCount(2); assert.deepEqual((await ui.save()).elements, original.elements);
    await key('Control+Shift+z'); await waitCount(4);
    await key('Control+Shift+z'); await waitCount(6); assert.deepEqual((await ui.save()).elements, chain.elements);

    await startScenario('02-text-roundtrip'); await ui.load({ ...chain, name: '键盘文字编辑' });
    await layer(chain, secondNode.id).click(); await key('Enter');
    await inline.waitFor(); await inline.fill('汇总结果');
    await inline.press('Control+ArrowRight'); await inline.press('Alt+ArrowLeft');
    assert.equal(await ui.canvas.locator('g[data-element-id][aria-label]').count(), 6);
    await inline.press('Enter'); await inline.waitFor({ state: 'detached' });
    const edited = await ui.save(); assert.equal(member(edited, secondNode.id).label.text, '汇总结果');
    await key('Control+z'); assert.deepEqual((await ui.save()).elements, chain.elements);
    await key('Control+Shift+z'); assert.deepEqual((await ui.save()).elements, edited.elements);
    await ui.load({ ...edited, name: '节点文字重开' });
    const reopened = await ui.save(); assert.deepEqual(reopened.elements, edited.elements);
    await layer(reopened, secondNode.id).click(); await key('Enter');
    assert.equal(await inline.inputValue(), '汇总结果'); await inline.press('Escape');
    assert(!member(reopened, firstWire.id).label?.text, 'The connector starts without label text');
    await layer(reopened, firstWire.id).click(); await key('Enter');
    await inline.waitFor(); assert.equal(await inline.getAttribute('aria-label'), '编辑连线标签');
    await inline.fill('通过校验'); await inline.press('Enter');
    const labeled = await ui.save(); assert.equal(member(labeled, firstWire.id).label.text, '通过校验');
    await ui.load({ ...labeled, name: '连线文字重开' });
    const savedChain = await ui.save(); assert.deepEqual(savedChain.elements, labeled.elements);
    await ui.clearNotices(); await page.screenshot({ path: path.join(output, 'keyboard-chain.png') });
    console.log('PASS Ctrl/Meta 连续延伸、节点样式与容器继承、两条绑定边、逐步撤销、Enter 编辑和文件往返');

    await startScenario('03-navigation-history'); await ui.load(savedChain);
    await ui.load(navigationFixture()); const navigation = await ui.save();
    await layer(navigation, 'nav-source').click(); await key('Alt+ArrowRight');
    await assertSelected(navigation, 'locked-neighbor'); await assertInCanvas('locked-neighbor');
    assert.equal(await ui.canvas.locator('[data-handle]').count(), 0);
    await key('Alt+ArrowLeft'); await assertSelected(navigation, 'nav-source'); await assertInCanvas('nav-source');
    assert.deepEqual(await ui.save(), navigation, 'Navigation must not change the document');
    await key('Control+z');
    assert.deepEqual((await ui.save()).elements, savedChain.elements, 'Navigation must not add a history step');
    await key('Control+Shift+z'); const restoredNavigation = await ui.save();
    assert.deepEqual(restoredNavigation.elements, navigation.elements);

    await startScenario('04-selection-guards'); await ui.load(navigation);
    for (const id of ['locked-neighbor', 'hidden']) {
      await layer(navigation, id).click(); await key('Control+ArrowRight'); await key('Meta+ArrowDown'); await key('Enter');
      assert.equal(await inline.count(), 0, `${id} must not enter editing`);
      assert.deepEqual((await ui.save()).elements, navigation.elements, `${id} must not extend or change`);
    }
    await layer(navigation, 'nav-frame').click(); await key('Control+ArrowRight'); await key('Meta+ArrowDown');
    assert.deepEqual((await ui.save()).elements, navigation.elements, 'Frame must not extend as a flow node');
    await key('Enter'); await inline.waitFor(); await inline.press('Escape');
    await layer(navigation, 'nav-source').click(); await layer(navigation, 'near-unbound').click({ modifiers: ['Shift'] });
    await key('Control+ArrowRight'); await key('Enter');
    assert.equal(await inline.count(), 0); assert.deepEqual((await ui.save()).elements, navigation.elements);

    await startScenario('05-input-and-nudge'); await ui.load(navigation);
    const inputBaseline = await ui.save();
    await layer(navigation, 'nav-source').click(); await ui.focusCanvas();
    for (const payload of [
      { key: 'ArrowRight', ctrlKey: true, repeat: true },
      { key: 'ArrowRight', ctrlKey: true, isComposing: true },
      { key: 'ArrowRight', ctrlKey: true, keyCode: 229 },
      { key: 'Enter', repeat: true }, { key: 'Enter', isComposing: true },
    ]) await ui.canvas.dispatchEvent('keydown', payload);
    assert.equal(await inline.count(), 0);
    const title = page.getByRole('textbox', { name: '文档标题', exact: true });
    await title.focus(); await title.press('Control+ArrowRight'); await title.press('Meta+ArrowDown');
    const search = page.getByRole('searchbox', { name: '搜索图层名称或类型', exact: true });
    await search.fill('nav-source'); await search.press('Control+ArrowRight'); await search.press('Alt+ArrowDown');
    await search.press('Enter'); assert.equal(await inline.count(), 0); await search.fill('');
    assert.deepEqual(await ui.save(), inputBaseline, 'Inputs, IME and repeated keydown must not create or edit nodes');

    await key('ArrowRight'); await key('Shift+ArrowDown');
    const nudged = await ui.save();
    assert.equal(nudged.elements.length, navigation.elements.length);
    assert.equal(member(nudged, 'nav-source').x, member(navigation, 'nav-source').x + 1);
    assert.equal(member(nudged, 'nav-source').y, member(navigation, 'nav-source').y + 10);
    await key('Control+z'); await key('Control+z');
    assert.deepEqual((await ui.save()).elements, navigation.elements, 'Plain arrow nudges retain their existing undo behavior');
    console.log('PASS 真实绑定邻居优先、锁定节点导航与视口定位、不改文档/历史、锁定/隐藏/Frame/多选保护、输入/IME/长按保护、普通方向微调');

    await startScenario('06-menu-extension-navigation');
    await ui.load({ ...fixture(), name: '命令菜单流程' }); const menuOriginal = await ui.save();
    await layer(menuOriginal, 'source').click();
    await runMenuCommand('extend right', 'extend-right'); await waitCount(4);
    let menuExtended = await ui.save();
    let menuNode = menuExtended.elements.find(item => item.type === 'rect' && item.id !== 'source');
    let menuWire = menuExtended.elements.find(item => item.type === 'arrow');
    assert(menuNode && menuWire); await assertSelected(menuExtended, menuNode.id); await assertInCanvas(menuNode.id);
    assert.deepEqual({ ...menuNode, id: firstNode.id }, firstNode, 'Menu and keyboard extension must produce equivalent nodes');
    assert.deepEqual(menuWire.startBinding, { elementId: 'source', side: 'right' });
    assert.deepEqual(menuWire.endBinding, { elementId: menuNode.id, side: 'left' });
    assert.equal(menuWire.frameId, 'module');
    await runMenuCommand('navigate left', 'navigate-left');
    await assertSelected(menuExtended, 'source'); await assertInCanvas('source');
    assert.deepEqual(await ui.save(), menuExtended, 'Menu navigation must not change the document');
    await key('Control+z'); await waitCount(2);
    assert.deepEqual((await ui.save()).elements, menuOriginal.elements, 'One undo removes the menu extension after navigation');
    await key('Control+Shift+z'); await waitCount(4);
    assert.deepEqual((await ui.save()).elements, menuExtended.elements);

    await startScenario('07-menu-edit-history'); await ui.load(menuOriginal);
    await layer(menuOriginal, 'source').click();
    await runMenuCommand('extend right', 'extend-right'); await waitCount(4);
    menuExtended = await ui.save();
    menuNode = menuExtended.elements.find(item => item.type === 'rect' && item.id !== 'source');
    menuWire = menuExtended.elements.find(item => item.type === 'arrow');
    assert(menuNode && menuWire); await assertSelected(menuExtended, menuNode.id);
    await runMenuCommand('编辑文字', 'edit-label'); await inline.waitFor();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert(await inline.evaluate(element => element === document.activeElement), 'Palette teardown must leave focus in the inline editor');
    assert.equal(await inline.inputValue(), member(menuOriginal, 'source').label.text);
    await inline.fill('命令编辑结果'); await inline.press('Enter'); await inline.waitFor({ state: 'detached' });
    const menuEdited = await ui.save(); assert.equal(member(menuEdited, menuNode.id).label.text, '命令编辑结果');
    assert.deepEqual(member(menuEdited, menuWire.id), menuWire, 'Label editing must preserve connector bindings');
    await key('Control+z'); assert.deepEqual((await ui.save()).elements, menuExtended.elements);
    await key('Control+z'); await waitCount(2); assert.deepEqual((await ui.save()).elements, menuOriginal.elements);
    await key('Control+Shift+z'); await key('Control+Shift+z'); await waitCount(4);
    assert.deepEqual((await ui.save()).elements, menuEdited.elements);
    assert.deepEqual(errors, []);
    console.log('PASS 命令菜单 extend right / navigate left / 编辑文字、键盘鼠标入口等价、编辑器焦点交接、延伸与文字各自单步撤销');
    assert(scenarios.every(scenario => scenario.downloads <= 8));
    console.log(`PASS 独立场景每页下载次数：${scenarios.map(scenario => `${scenario.name}=${scenario.downloads}`).join(', ')}`);
  } catch (error) {
    if (page) await page.screenshot({ path: path.join(output, 'failure.png'), fullPage: true }).catch(() => {});
    console.error(error); process.exitCode = 1;
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
