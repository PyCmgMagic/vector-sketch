import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screenToWorld, worldToScreen } from '../core/geometry/bounds';
import { loadDraftFromStorage } from '../core/io/serializer';
import { createElement } from '../core/model/factory';
import type { EditorStoreState } from '../store/editorStoreTypes';

// Re-import the singleton to exercise the same initialization as opening a new editor.
async function openEditor() {
  vi.resetModules();
  return (await import('../store/useEditorStore')).useEditorStore.getState;
}

let state: () => EditorStoreState;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal('localStorage', undefined);
  state = await openEditor();
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function addRect(id: string, x = 0, y = 0) {
  state().addElement(createElement('rect', { id, x, y, width: 40, height: 20 }));
}

function addConnectedPair() {
  addRect('source');
  state().addElement(createElement('ellipse', { id: 'target', x: 200, y: 30, width: 40, height: 20 }));
  state().addElement(createElement('arrow', {
    id: 'edge', x: 40, y: 10, startPoint: { x: 40, y: 10 }, endPoint: { x: 200, y: 40 },
    startBinding: { elementId: 'source', side: 'right' }, endBinding: { elementId: 'target', side: 'left' },
  }));
}

function element(id: string) {
  const match = state().document.elements.find(item => item.id === id);
  if (!match) throw new Error(`Missing element ${id}`);
  return match;
}

function ids() {
  return state().document.elements.map(item => item.id);
}

describe('编辑器的选区与图层', () => {
  it('成组后可整组选中、加选或穿透，穿透单选也可解散整个组并撤销', () => {
    addRect('a');
    addRect('b');
    addRect('c');
    state().setSelectedIds(['a', 'b']);
    state().groupSelection();
    const [groupId] = Object.keys(state().document.groups);
    expect(groupId).toBeTruthy();
    expect([element('a').groupId, element('b').groupId]).toEqual([groupId, groupId]);
    expect(element('c').groupId).toBeNull();

    state().clearSelection();
    state().selectElementWithGroup('a');
    expect(new Set(state().selectedIds)).toEqual(new Set(['a', 'b']));
    state().selectElementWithGroup('c', { additive: true });
    expect(new Set(state().selectedIds)).toEqual(new Set(['a', 'b', 'c']));
    state().selectElementWithGroup('a', { bypassGroup: true });
    expect(state().selectedIds).toEqual(['a']);
    state().ungroupSelection();
    expect(state().document.groups).toEqual({});
    expect(state().document.elements.every(item => item.groupId === null)).toBe(true);
    state().undo();
    expect(element('b').groupId).toBe(groupId);
    state().undo();
    expect(state().document.groups).toEqual({});
  });

  it('同组选取跳过隐藏、锁定成员，直接选取锁定成员后移动和删除仍保护它', () => {
    for (const id of ['editable', 'hidden', 'locked']) addRect(id);
    state().setSelectedIds(ids());
    state().groupSelection();
    state().toggleElementVisible('hidden');
    state().toggleElementLocked('locked');
    expect(element('hidden').visible).toBe(false);
    expect(element('locked').locked).toBe(true);
    state().selectElementWithGroup('editable');
    expect(state().selectedIds).toEqual(['editable']);
    state().selectElementWithGroup('locked');
    expect(state().selectedIds).toContain('locked');
    state().setSelectedIds(['editable', 'locked']);
    state().moveSelection(10, 20);
    expect(element('editable')).toMatchObject({ x: 10, y: 20 });
    expect(element('locked')).toMatchObject({ x: 0, y: 0 });
    state().deleteElements();
    expect(ids()).toEqual(['hidden', 'locked']);
    state().deleteElements(['hidden']);
    expect(state().document.groups).toEqual({});
    expect(element('locked').groupId).toBeNull();
  });

  it('对齐和等距分布后按画布索引调整图层顺序', () => {
    addRect('a', 0, 10);
    addRect('b', 55, -20);
    addRect('c', 200, 30);
    state().addElement(createElement('arrow', {
      id: 'edge', x: 95, y: -10, startPoint: { x: 95, y: -10 }, endPoint: { x: 200, y: 40 },
      startBinding: { elementId: 'b', side: 'right' }, endBinding: { elementId: 'c', side: 'left' },
    }));
    const shapes = ['a', 'b', 'c'];
    state().setSelectedIds(shapes);
    state().alignSelection('top');
    expect(shapes.map(id => element(id).y)).toEqual([-20, -20, -20]);
    expect(element('edge')).toMatchObject({ endPoint: { x: 200, y: -10 } });
    state().distributeSelection('horizontal');
    expect(shapes.map(id => element(id).x)).toEqual([0, 100, 200]);
    expect(element('edge')).toMatchObject({ startPoint: { x: 140, y: -10 } });
    state().reorderElement('a', 'front');
    expect(ids()).toEqual(['b', 'c', 'edge', 'a']);
    state().reorderElement('c', 'backward');
    expect(ids()).toEqual(['c', 'b', 'edge', 'a']);
    state().moveElementToIndex('a', 1);
    expect(ids()).toEqual(['c', 'a', 'b', 'edge']);
  });
});

describe('连线与历史', () => {
  it('移动、缩放和旋转图形后端点跟随锚点，删除后停留在最后的位置', () => {
    addConnectedPair();
    state().setSelectedIds(['source']);
    state().moveSelection(20, 30);
    expect(element('edge')).toMatchObject({ startPoint: { x: 60, y: 40 }, endPoint: { x: 200, y: 40 } });
    state().updateElements(['source'], item => ({ ...item, width: 80, rotation: 90 }));
    expect(element('edge')).toMatchObject({ startPoint: { x: 60, y: 80 } });
    state().deleteElements(['source']);
    expect(element('edge')).toMatchObject({
      startPoint: { x: 60, y: 80 }, startBinding: null,
      endPoint: { x: 200, y: 40 }, endBinding: { elementId: 'target', side: 'left' },
    });
    state().undo();
    expect(element('edge')).toMatchObject({ startBinding: { elementId: 'source', side: 'right' } });
  });

  it('多次拖拽合并为一步，撤销和重做后清理编辑态与失效选区', () => {
    addRect('a', 10, -10);
    state().setSelectedIds(['a']);
    const depth = state().history.past.length;
    state().beginTransaction();
    state().moveSelection(20, 30, { recordHistory: false });
    state().moveSelection(-5, 10, { recordHistory: false });
    state().moveSelection(1, 0);
    expect(state().history.past).toHaveLength(depth);
    state().commitTransaction();
    expect(state().history.past).toHaveLength(depth + 1);
    expect(element('a')).toMatchObject({ x: 26, y: 30 });
    state().setEditingElementId('a');
    state().undo();
    expect(state().editingElementId).toBeNull();
    expect(element('a')).toMatchObject({ x: 10, y: -10 });
    state().redo();
    expect(element('a')).toMatchObject({ x: 26, y: 30 });

    state().deleteElements(['a']);
    state().undo();
    state().setSelectedIds(['a']);
    state().setEditingElementId('a');
    state().redo();
    expect(state().editingElementId).toBeNull();
    expect(state().selectedIds).toEqual([]);
  });

  it('取消事务恢复节点和连线，且不增加撤销步数', () => {
    addConnectedPair();
    state().setSelectedIds(['source']);
    const before = structuredClone(state().document.elements);
    const depth = state().history.past.length;
    state().beginTransaction();
    state().moveSelection(-20, 30);
    state().cancelTransaction();
    expect(state().document.elements).toEqual(before);
    expect(state().history.pendingSnapshot).toBeNull();
    expect(state().history.past).toHaveLength(depth);
  });

  it.each(['paste', 'duplicate'] as const)('%s 重映射元素、组和内部绑定，偏移并选中副本', operation => {
    addConnectedPair();
    const originals = ids();
    state().setSelectedIds(originals);
    state().groupSelection();
    const originalGroup = element('source').groupId;
    if (operation === 'paste') {
      state().copySelection();
      state().clearSelection();
      state().pasteClipboard();
    } else {
      state().duplicateSelection();
    }
    const copies = state().document.elements.filter(item => !originals.includes(item.id));
    expect(new Set(ids()).size).toBe(6);
    expect(copies).toHaveLength(3);
    expect(new Set(state().selectedIds)).toEqual(new Set(copies.map(item => item.id)));
    const source = copies.find(item => item.type === 'rect');
    const target = copies.find(item => item.type === 'ellipse');
    expect(source).toMatchObject({ x: 16, y: 16 });
    expect(target).toMatchObject({ x: 216, y: 46 });
    expect(copies.find(item => item.type === 'arrow')).toMatchObject({
      startBinding: { elementId: source?.id, side: 'right' }, startPoint: { x: 56, y: 26 },
      endBinding: { elementId: target?.id, side: 'left' }, endPoint: { x: 216, y: 56 },
    });
    const [copyGroup] = Object.keys(state().document.groups).filter(id => id !== originalGroup);
    expect(copyGroup).toBeTruthy();
    expect(copies.every(item => item.groupId === copyGroup)).toBe(true);
    expect(element('edge')).toMatchObject({ startBinding: { elementId: 'source' }, endBinding: { elementId: 'target' } });
  });
});

describe('视口、画布与草稿', () => {
  it('拒绝重复元素 ID 的文档，保留当前画布，并可独立关闭每条错误提示', () => {
    addRect('a');
    const original = state().document;
    const invalid = { ...original, elements: [...original.elements, element('a')] };
    state().loadDocument(invalid);
    state().loadDocument(invalid);
    expect(state().document).toBe(original);
    const [first, second] = state().toasts;
    expect(first).toMatchObject({ type: 'error', message: expect.stringContaining('重复') });
    expect(first.id).not.toBe(second.id);
    state().dismissToast(first.id);
    expect(state().toasts).toEqual([second]);
  });

  it('缩放保持光标下的世界坐标，并在上下限处使用实际缩放倍率', () => {
    state().setViewport({ panX: 35, panY: -65, zoom: 2 });
    const cursor = { x: 175, y: 95 };
    const world = screenToWorld(cursor, state().viewport);
    for (const [factor, expectedZoom] of [[1.5, 3], [10, 5], [0.001, 0.1]]) {
      state().zoomByFactor(factor, cursor);
      expect(state().viewport.zoom).toBe(expectedZoom);
      const projected = worldToScreen(world, state().viewport);
      expect(projected.x).toBeCloseTo(cursor.x);
      expect(projected.y).toBeCloseTo(cursor.y);
    }
  });

  it('适应可见图形的旋转外接盒，居中且保留 48px 边距，空画布复位', () => {
    addRect('left', -40);
    state().addElement(createElement('rect', { id: 'right', x: 100, y: 0, width: 40, height: 80, rotation: 90 }));
    state().addElement(createElement('rect', { x: 5000, y: -5000, visible: false }));
    state().zoomToFit(496, 300);
    const viewport = state().viewport;
    expect(worldToScreen({ x: -40, y: 0 }, viewport).x).toBeCloseTo(48);
    expect(worldToScreen({ x: 160, y: 0 }, viewport).x).toBeCloseTo(496 - 48);
    expect(worldToScreen({ x: 60, y: 30 }, viewport).y).toBeCloseTo(150);
    state().toggleElementVisible('left');
    state().toggleElementVisible('right');
    state().zoomToFit(496, 300);
    expect(state().viewport).toEqual({ panX: 0, panY: 0, zoom: 1 });
  });

  it('主题切换更新默认底色，尊重显式底色和自定义颜色', () => {
    state().updateCanvasSettings({ theme: 'dark' });
    expect(state().document.canvas.background).toBe('#111827');
    state().updateCanvasSettings({ theme: 'light' });
    expect(state().document.canvas.background).toBe('#FFFFFF');
    addRect('ink');
    state().updateCanvasSettings({ theme: 'dark' });
    expect(state().document.canvas.background).toBe('#FFFFFF');
    state().updateCanvasSettings({ theme: 'dark', background: '#ABCDEF' });
    expect(state().document.canvas.background).toBe('#ABCDEF');
    state().updateCanvasSettings({ theme: 'light' });
    expect(state().document.canvas.background).toBe('#ABCDEF');
  });

  it('拖动停顿或取消时保留已提交草稿，松手提交后才保存新坐标', async () => {
    const entries = new Map<string, string>();
    const setItem = vi.fn((key: string, value: string) => entries.set(key, value));
    vi.stubGlobal('localStorage', { getItem: (key: string) => entries.get(key), setItem });
    state = await openEditor();
    addRect('a', 0);
    state().beginTransaction();
    state().moveSelection(10, 0);
    vi.advanceTimersByTime(1000);
    expect(loadDraftFromStorage()?.elements[0].x).toBe(0);
    state().cancelTransaction();
    vi.advanceTimersByTime(500);
    expect(loadDraftFromStorage()?.elements[0].x).toBe(0);

    state().beginTransaction();
    state().moveSelection(20, 0);
    vi.advanceTimersByTime(1000);
    expect(loadDraftFromStorage()?.elements[0].x).toBe(0);
    state().commitTransaction();
    vi.advanceTimersByTime(500);
    expect(loadDraftFromStorage()?.elements[0].x).toBe(20);
  });

  it('连续修改仅在最后一次文档变更 500ms 后写入，重开编辑器恢复草稿', async () => {
    const entries = new Map<string, string>();
    const setItem = vi.fn((key: string, value: string) => entries.set(key, value));
    vi.stubGlobal('localStorage', { getItem: (key: string) => entries.get(key) ?? '{', setItem });
    state = await openEditor();
    expect(state().document.name).toBe('未命名示意图');
    addRect('a');
    addRect('b');
    state().setSelectedIds(['a', 'b']);
    state().groupSelection();
    vi.advanceTimersByTime(400);
    state().renameDocument('状态集成图');
    state().updateCanvasSettings({ gridSize: 24 });
    vi.advanceTimersByTime(499);
    expect(setItem).not.toHaveBeenCalled();
    state().clearSelection();
    vi.advanceTimersByTime(1);
    expect(setItem).toHaveBeenCalledTimes(1);
    const saved = state().document;
    expect(loadDraftFromStorage()).toEqual(saved);
    const reopened = await openEditor();
    expect(reopened().document).toEqual(saved);
    expect(reopened().history.past).toHaveLength(0);
  });
});
