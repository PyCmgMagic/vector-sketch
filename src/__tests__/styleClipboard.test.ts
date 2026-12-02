import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultDocument, createElement } from '../core/model/factory';
import type { CanvasElement } from '../core/model/types';
import type { EditorStoreState } from '../store/editorStoreTypes';

let state: () => EditorStoreState;
let clipboard: typeof import('../store/useStyleClipboardStore');
const node = (id: string, stroke = '#111111') => {
  const element = createElement('rect', { id, x: 0, y: 0 });
  return { ...element, style: { ...element.style, stroke } };
};
const scene = (...elements: CanvasElement[]) => ({ ...createDefaultDocument(), elements });

beforeEach(async () => {
  vi.useFakeTimers(); vi.resetModules(); vi.stubGlobal('localStorage', undefined); vi.stubGlobal('sessionStorage', undefined);
  state = (await import('../store/useEditorStore')).useEditorStore.getState;
  clipboard = await import('../store/useStyleClipboardStore');
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('样式剪贴板动作', () => {
  it('只从当前一个可见对象复制；允许读取锁定对象，不接受多选或隐藏源', () => {
    state().loadDocument(scene({ ...node('a', '#225588'), locked: true }, node('b'), { ...node('hidden'), visible: false }), { silent: true });
    for (const ids of [[], ['a', 'b'], ['hidden']]) {
      state().setSelectedIds(ids);
      expect(clipboard.canCopyStyle(state())).toBe(false);
      expect(clipboard.copySelectedStyle()).toBe(false);
    }
    state().setSelectedIds(['a']);
    expect(clipboard.copySelectedStyle()).toBe(true);
    expect(clipboard.useStyleClipboardStore.getState().snapshot?.appearance.stroke).toBe('#225588');
    expect(state().history.past).toHaveLength(0);
  });

  it('多目标粘贴跳过锁定和隐藏对象，仅一项历史，重复粘贴不再记录', () => {
    const original = scene(node('source', '#225588'), node('one'), node('two'), { ...node('locked'), locked: true }, { ...node('hidden'), visible: false });
    state().loadDocument(original, { silent: true });
    state().setSelectedIds(['source']); clipboard.copySelectedStyle();
    state().setSelectedIds(['one', 'two', 'locked', 'hidden']);
    expect(clipboard.pasteSelectedStyle()).toBe(true);
    expect(state().document.elements.map(el => el.style.stroke)).toEqual(['#225588', '#225588', '#225588', '#111111', '#111111']);
    expect(state().history.past).toHaveLength(1);
    expect(clipboard.canPasteStyle(state(), clipboard.useStyleClipboardStore.getState().snapshot)).toBe(false);
    expect(clipboard.pasteSelectedStyle()).toBe(false);
    expect(state().history.past).toHaveLength(1);
    state().undo();
    expect(state().document.elements).toEqual(original.elements);
    state().redo();
    expect(state().document.elements.find(el => el.id === 'two')?.style.stroke).toBe('#225588');
  });

  it('执行时读取最新选区，样式快照可跨文档使用而不依赖源对象', () => {
    state().loadDocument(scene(node('source', '#225588'), node('old')), { silent: true });
    state().setSelectedIds(['source']); clipboard.copySelectedStyle();
    state().updateElements(['source'], el => ({ ...el, style: { ...el.style, stroke: '#FF0000' } }));
    state().setSelectedIds(['old']);
    const next = scene(node('new'));
    state().loadDocument(next, { silent: true });
    expect(clipboard.pasteSelectedStyle()).toBe(false);
    state().setSelectedIds(['new']);
    expect(clipboard.pasteSelectedStyle()).toBe(true);
    expect(state().document.elements[0].style.stroke).toBe('#225588');
    expect(state().clipboard).toBeNull();
  });

  it('Frame 只改变显式选中的边框，不把成员隐式变成样式目标', () => {
    state().loadDocument(scene(node('source', '#225588'), createElement('frame', { id: 'frame', x: 0, y: 0 }),
      { ...node('child'), frameId: 'frame' }), { silent: true });
    state().setSelectedIds(['source']); clipboard.copySelectedStyle();
    state().setSelectedIds(['frame']); clipboard.pasteSelectedStyle();
    expect(state().document.elements.find(el => el.id === 'frame')?.style.stroke).toBe('#225588');
    expect(state().document.elements.find(el => el.id === 'child')?.style.stroke).toBe('#111111');
  });
});
