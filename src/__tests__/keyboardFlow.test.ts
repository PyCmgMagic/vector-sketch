import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findDirectionalNode } from '../core/flow/keyboardFlow';
import { createDefaultDocument, createElement } from '../core/model/factory';
import type { AnchorSide, CanvasElement, ConnectorElement, ElementType, RectElement } from '../core/model/types';
import type { EditorStoreState } from '../store/editorStoreTypes';

const node = (id: string, x = 0, y = 0, patch: Partial<CanvasElement> = {}) =>
  createElement('rect', { id, name: id, x, y, width: 80, height: 40, ...patch }) as RectElement;
const edge = (id: string, from: string, to: string, visible = true) => createElement('arrow', {
  id, x: 0, y: 0, visible,
  startBinding: { elementId: from, side: 'right' }, endBinding: { elementId: to, side: 'left' },
});
const document = (...elements: CanvasElement[]) => ({ ...createDefaultDocument(), elements });

describe('按方向查询流程节点', () => {
  it.each<AnchorSide>(['top', 'right', 'bottom', 'left'])('使用世界坐标向 %s 查找，不返回后方节点或同中心节点', side => {
    const elements = [node('source'), node('right', 200), node('left', -200),
      node('bottom', 0, 200), node('top', 0, -200), node('same-center')];
    expect(findDirectionalNode(elements, 'source', side)).toBe(side);
    expect(findDirectionalNode([node('source'), node('same-center')], 'source', side)).toBeNull();
  });

  it('优先方向内的真实绑定邻居，包括指向当前节点的边', () => {
    const elements = [node('source'), node('near', 120), node('neighbor', 450, 120),
      node('behind', -100), edge('incoming', 'neighbor', 'source'), edge('backwards', 'source', 'behind')];
    expect(findDirectionalNode(elements, 'source', 'right')).toBe('neighbor');
    expect(findDirectionalNode(elements, 'source', 'left')).toBe('behind');
  });

  it('隐藏边不提供邻居优先级，未绑定端点不凭位置推断连接', () => {
    const elements = [node('source'), node('near', 120), node('far', 450), edge('hidden', 'source', 'far', false),
      createElement('arrow', { id: 'unbound', x: 80, y: 20, width: 450, height: 0 })];
    expect(findDirectionalNode(elements, 'source', 'right')).toBe('near');
  });

  it('角度与距离共同决定目标，同分使用文档顺序', () => {
    const source = node('source');
    const near = node('near-diagonal', 100, 40);
    const far = node('far-aligned', 900);
    expect(findDirectionalNode([source, far, near], source.id, 'right')).toBe(near.id);
    const above = node('above', 100, -40), below = node('below', 100, 40);
    expect(findDirectionalNode([source, above, below], source.id, 'right')).toBe('above');
    expect(findDirectionalNode([source, below, above], source.id, 'right')).toBe('below');
  });

  it('锁定节点可导航，隐藏节点、容器及文本不是候选', () => {
    const source = node('source', 0, 0, { locked: true });
    const elements = [source, node('hidden', 90, 0, { visible: false }),
      createElement('frame', { id: 'frame', x: 60, y: 0, width: 80, height: 40 }),
      createElement('text', { id: 'text', x: 70, y: 0, width: 80, height: 40 }),
      node('locked', 200, 0, { locked: true })];
    expect(findDirectionalNode(elements, 'source', 'right')).toBe('locked');
    expect(findDirectionalNode(elements, 'frame', 'right')).toBeNull();
    expect(findDirectionalNode(elements, 'text', 'right')).toBeNull();
    expect(findDirectionalNode(elements, 'hidden', 'right')).toBeNull();
    expect(findDirectionalNode(elements, 'missing', 'right')).toBeNull();
    expect(findDirectionalNode([source], source.id, 'right')).toBeNull();
  });
});

describe('流程命令与既有编辑事务', () => {
  let state: () => EditorStoreState;
  let commands: typeof import('../commands/flowCommands');
  beforeEach(async () => {
    vi.useFakeTimers(); vi.resetModules(); vi.stubGlobal('localStorage', undefined);
    state = (await import('../store/useEditorStore')).useEditorStore.getState;
    commands = await import('../commands/flowCommands');
  });
  afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('延伸复用节点样式和容器归属，创建正确绑定，整步撤销与重做', () => {
    const parent = createElement('frame', { id: 'frame', x: -50, y: -50, width: 700, height: 400 });
    const source = node('source', 0, 0, { frameId: parent.id,
      label: { text: '处理模块', fontSize: 20, fontFamily: 'serif', color: '#112233' } });
    state().loadDocument(document(parent, source), { silent: true });
    state().setSelectedIds([source.id]);
    const original = state().document;
    expect(commands.canExtendFlow('right')).toBe(true);
    const id = commands.extendFlow('right');
    expect(id).not.toBeNull();
    const added = state().document.elements.find(element => element.id === id)!;
    const connector = state().document.elements.find(element => element.type === 'arrow') as ConnectorElement;
    expect(added).toMatchObject({ type: 'rect', style: source.style, label: source.label, frameId: parent.id, groupId: null });
    expect(added.x).toBeGreaterThan(source.x + source.width);
    expect(connector).toMatchObject({ frameId: parent.id,
      startBinding: { elementId: source.id, side: 'right' }, endBinding: { elementId: id, side: 'left' } });
    expect(state().selectedIds).toEqual([id]);
    expect(state().history.past).toHaveLength(1);
    state().undo(); expect(state().document.elements).toEqual(original.elements);
    state().redo(); expect(state().document.elements.find(element => element.id === id)).toEqual(added);
  });

  it.each<AnchorSide>(['top', 'right', 'bottom', 'left'])('命令向 %s 延伸并绑定对应端口', side => {
    const source = node('source');
    state().loadDocument(document(source), { silent: true }); state().setSelectedIds([source.id]);
    const id = commands.extendFlow(side);
    const connector = state().document.elements.find(element => element.type === 'arrow') as ConnectorElement;
    expect(connector.startBinding).toEqual({ elementId: source.id, side });
    expect(connector.endBinding?.elementId).toBe(id);
    expect(state().history.past).toHaveLength(1);
  });

  it('多选、隐藏、锁定与非流程节点不能延伸，拒绝进行中的编辑或手势', () => {
    for (const source of [node('source', 0, 0, { locked: true }), node('source', 0, 0, { visible: false }),
      createElement('frame', { id: 'source', x: 0, y: 0 }), createElement('text', { id: 'source', x: 0, y: 0 })]) {
      state().loadDocument(document(source), { silent: true }); state().setSelectedIds(['source']);
      const before = state().document;
      expect(commands.canExtendFlow('right')).toBe(false);
      expect(commands.extendFlow('right')).toBeNull();
      expect(state().document).toBe(before);
    }
    state().loadDocument(document(node('source'), node('other', 200)), { silent: true });
    state().setSelectedIds(['source', 'other']); expect(commands.extendFlow('right')).toBeNull();
    state().setSelectedIds(['source']); state().beginTransaction();
    expect(commands.canExtendFlow('right')).toBe(false); expect(commands.extendFlow('right')).toBeNull();
    expect(commands.canNavigateFlow('right')).toBe(false);
    expect(commands.navigateFlow('right')).toBeNull(); expect(commands.editSelectedLabel()).toBe(false);
    state().cancelTransaction(); state().setEditingElementId('source');
    expect(commands.canExtendFlow('right')).toBe(false); expect(commands.extendFlow('right')).toBeNull();
  });

  it('导航选中锁定对象且不改文档、历史或锁定状态', () => {
    state().loadDocument(document(node('source'), node('locked', 200, 0, { locked: true })), { silent: true });
    state().setSelectedIds(['source']);
    const before = state().document, history = state().history;
    expect(commands.canNavigateFlow('right')).toBe(true);
    expect(commands.navigateFlow('right')).toBe('locked');
    expect(state().selectedIds).toEqual(['locked']);
    expect(state().document).toBe(before); expect(state().history).toBe(history);
    expect(commands.canExtendFlow('right')).toBe(false);
    expect(commands.navigateFlow('left')).toBe('source');
    expect(commands.canNavigateFlow('top')).toBe(false); expect(commands.navigateFlow('top')).toBeNull();
    expect(state().selectedIds).toEqual(['source']);
  });

  it('文字编辑支持空形状和连线标签及 Frame 标题，不提前修改文档', () => {
    for (const type of ['text', 'rect', 'frame', 'ellipse', 'document', 'cylinder', 'parallelogram', 'diamond', 'line', 'arrow'] as ElementType[]) {
      const source = createElement(type, { id: 'source', x: 0, y: 0 });
      state().loadDocument(document(source), { silent: true }); state().setSelectedIds([source.id]);
      const before = state().document;
      expect(commands.canEditSelectedLabel()).toBe(true); expect(commands.editSelectedLabel()).toBe(true);
      expect(state().editingElementId).toBe(source.id); expect(state().document).toBe(before);
      expect(state().history.past).toHaveLength(0);
    }
    const arrow = createElement('arrow', { id: 'arrow', x: 0, y: 0 });
    const labeled = { ...arrow, label: { text: 'yes', fontSize: 18, fontFamily: 'sans' as const, color: '#111111' } };
    state().loadDocument(document(labeled), { silent: true }); state().setSelectedIds(['arrow']);
    expect(commands.editSelectedLabel()).toBe(true);
    for (const patch of [{ locked: true }, { visible: false }]) {
      state().loadDocument(document({ ...labeled, ...patch }), { silent: true }); state().setSelectedIds(['arrow']);
      expect(commands.canEditSelectedLabel()).toBe(false); expect(commands.editSelectedLabel()).toBe(false);
    }
  });
});
