import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultDocument, createElement } from '../core/model/factory';
import type { CanvasElement } from '../core/model/types';
import type { EditorStoreState } from '../store/editorStoreTypes';

let state: () => EditorStoreState;
let commands: typeof import('../commands/editorCommands');
const node = (id: string, x = 0) => createElement('rect', { id, x, y: 0, width: 80, height: 50 });
function load(...elements: CanvasElement[]) {
  state().loadDocument({ ...createDefaultDocument(), elements }, { silent: true });
}

beforeEach(async () => {
  vi.resetModules(); vi.useFakeTimers();
  vi.stubGlobal('localStorage', undefined); vi.stubGlobal('sessionStorage', undefined);
  state = (await import('../store/useEditorStore')).useEditorStore.getState;
  commands = await import('../commands/editorCommands');
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('编辑命令', () => {
  it('中英文查询忽略大小写和多余空白，结果保持目录顺序', () => {
    expect(commands.queryEditorCommands('  COPY   STYLE ').map(command => command.id)).toEqual(['copy-style']);
    expect(commands.queryEditorCommands('标签').map(command => command.id)).toEqual(['edit-label', 'size-to-label', 'reset-label-position']);
    expect(commands.queryEditorCommands('图层').map(command => command.id)).toEqual(['bring-front', 'bring-forward', 'send-backward', 'send-back']);
    expect(commands.queryEditorCommands('')).toHaveLength(commands.editorCommands.length);
    expect(new Set(commands.editorCommands.map(command => command.id)).size).toBe(commands.editorCommands.length);
    expect(commands.queryEditorCommands('missing-command')).toEqual([]);
    expect(commands.executeEditorCommand('missing-command')).toBe(false);
  });

  it('执行重新检查最新选区与锁定状态，禁用命令不修改文档或历史', () => {
    load(node('a'), node('b', 200), node('c', 400));
    state().setSelectedIds(['a']);
    expect(commands.canExecuteEditorCommand('delete')).toBe(true);
    state().updateElements(['a'], element => ({ ...element, locked: true }));
    const previous = state();
    expect(commands.executeEditorCommand('delete')).toBe(false);
    expect(state().document).toBe(previous.document);
    expect(state().history).toBe(previous.history);
    state().setSelectedIds(['b']);
    expect(commands.executeEditorCommand('delete')).toBe(true);
    expect(state().document.elements.map(element => element.id)).toEqual(['a', 'c']);
    expect(commands.executeEditorCommand('undo')).toBe(true);
    expect(state().document.elements.map(element => element.id)).toEqual(['a', 'b', 'c']);
  });

  it('多选图层排序复用单次事务，边界命令不可执行', () => {
    load(node('a'), node('b', 200), node('c', 400));
    state().setSelectedIds(['a', 'b']);
    expect(commands.executeEditorCommand('bring-front')).toBe(true);
    expect(state().document.elements.map(element => element.id)).toEqual(['c', 'a', 'b']);
    expect(state().history.past).toHaveLength(1);
    expect(commands.executeEditorCommand('bring-front')).toBe(false);
    expect(commands.executeEditorCommand('bring-forward')).toBe(false);
    commands.executeEditorCommand('undo');
    expect(state().document.elements.map(element => element.id)).toEqual(['a', 'b', 'c']);
  });

  it('已有手势事务不混入命令，成组后的相同选区不会再产生分组历史', () => {
    load(node('a'), node('b', 200));
    state().setSelectedIds(['a', 'b']);
    state().beginTransaction();
    const before = state().document;
    expect(commands.executeEditorCommand('delete')).toBe(false);
    expect(state().document).toBe(before);
    state().cancelTransaction();
    expect(commands.executeEditorCommand('group')).toBe(true);
    const grouped = state();
    expect(commands.executeEditorCommand('group')).toBe(false);
    expect(state().document).toBe(grouped.document);
    expect(state().history).toBe(grouped.history);
  });

  it('文字适配与标签复位跳过锁定对象，完成后不重复入历史', () => {
    const rect = createElement('rect', { id: 'rect', x: 0, y: 0, width: 50, height: 20,
      label: { text: '这是需要更多空间的文字', fontSize: 22, fontFamily: 'sans', color: '#000000' } });
    const edge = createElement('arrow', { id: 'edge', x: 0, y: 0, labelOffset: { x: 20, y: 30 } });
    const locked = createElement('arrow', { id: 'locked', x: 0, y: 50, locked: true, labelOffset: { x: 20, y: 30 } });
    load(rect, edge, locked);
    state().setSelectedIds(['rect']);
    expect(commands.executeEditorCommand('fit-text')).toBe(true);
    expect(state().document.elements[0].height).toBeGreaterThan(20);
    expect(commands.executeEditorCommand('fit-text')).toBe(false);
    const manual = state().document.elements[0];
    state().updateElements(['rect'], element => element.type === 'rect' && element.label
      ? { ...element, width: 576, height: 180, rotation: 20, label: { ...element.label, text: '归还' } } : element);
    const renamed = state().document.elements[0];
    expect(renamed.width).toBe(576);
    expect(commands.executeEditorCommand('size-to-label')).toBe(true);
    const fitted = state().document.elements[0];
    expect(fitted.width).toBeLessThan(renamed.width);
    expect(fitted.height).toBeLessThan(renamed.height);
    expect(fitted.x + fitted.width / 2).toBe(renamed.x + renamed.width / 2);
    expect(fitted.y + fitted.height / 2).toBe(renamed.y + renamed.height / 2);
    expect(fitted.rotation).toBe(20);
    expect(commands.executeEditorCommand('size-to-label')).toBe(false);
    state().undo();
    expect(state().document.elements[0]).toEqual(renamed);
    state().undo();
    expect(state().document.elements[0]).toEqual(manual);
    state().setSelectedIds(['edge', 'locked']);
    expect(commands.executeEditorCommand('reset-label-position')).toBe(true);
    expect(state().document.elements[1]).not.toHaveProperty('labelOffset');
    expect(state().document.elements[2]).toEqual(locked);
    expect(commands.executeEditorCommand('reset-label-position')).toBe(false);
  });

  it('导航依赖显式上下文，视图缩放不改变文档', () => {
    load(node('a'));
    const onSearch = vi.fn();
    expect(commands.executeEditorCommand('search-scene')).toBe(false);
    expect(commands.executeEditorCommand('search-scene', { onSearch })).toBe(true);
    expect(onSearch).toHaveBeenCalledTimes(1);
    const document = state().document;
    expect(commands.executeEditorCommand('fit-content')).toBe(false);
    expect(commands.executeEditorCommand('fit-content', { getCanvasSize: () => ({ width: 500, height: 400 }) })).toBe(true);
    expect(state().document).toBe(document);
  });

  it('样式命令复用剪贴板并与撤销保持一致', () => {
    const source = node('source');
    load({ ...source, style: { ...source.style, fill: '#FF0000' } }, node('target', 200));
    const original = state().document;
    state().setSelectedIds(['source']);
    expect(commands.executeEditorCommand('copy-style')).toBe(true);
    state().setSelectedIds(['target']);
    expect(commands.executeEditorCommand('paste-style')).toBe(true);
    expect(state().document.elements[1].style.fill).toBe('#FF0000');
    expect(commands.executeEditorCommand('paste-style')).toBe(false);
    expect(state().history.past).toHaveLength(1);
    commands.executeEditorCommand('undo');
    expect(state().document.elements).toEqual(original.elements);
  });

  it('空画布或全隐藏时适应内容仍可重置视口，不写入文档历史', () => {
    for (const elements of [[], [{ ...node('hidden'), visible: false }]]) {
      load(...elements);
      const before = state().document, history = state().history;
      state().setViewport({ zoom: 3, panX: 800, panY: -500 });
      expect(commands.executeEditorCommand('fit-content', { getCanvasSize: () => ({ width: 600, height: 400 }) })).toBe(true);
      expect(state().viewport).toMatchObject({ zoom: 1, panX: 0, panY: 0 });
      expect(state().document).toBe(before); expect(state().history).toBe(history);
    }
  });
});

it('命令菜单可在收回中重开，业务关闭不还原焦点', async () => {
  const palette = (await import('../store/useCommandPaletteStore')).useCommandPaletteStore;
  const anchor = {} as HTMLButtonElement;
  palette.getState().open(anchor);
  palette.getState().requestClose();
  expect(palette.getState()).toMatchObject({ mounted: true, closing: true });
  palette.getState().toggle(anchor);
  palette.getState().finishClose();
  expect(palette.getState()).toMatchObject({ mounted: true, closing: false });
  palette.getState().requestClose(false);
  palette.getState().finishClose();
  expect(palette.getState()).toMatchObject({ mounted: false, restoreFocus: false });
  palette.getState().open(anchor);
  palette.getState().completeClose();
  expect(palette.getState()).toMatchObject({ mounted: false, closing: false, anchor: null, restoreFocus: false });
});
