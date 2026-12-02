import { beforeEach, describe, expect, it } from 'vitest';
import { getAnchorWorldPoint, isConnectableShape } from '../core/connectors/anchors';
import { createDefaultDocument, createDefaultStyle, createElement } from '../core/model/factory';
import type { AnchorSide, ConnectableShapeElement } from '../core/model/types';
import { validateDocument } from '../core/model/validator';
import { useEditorStore } from '../store/useEditorStore';

const state = useEditorStore.getState;

beforeEach(() => {
  useEditorStore.setState(useEditorStore.getInitialState());
});

describe('锚点延伸', () => {
  const shapes: ConnectableShapeElement['type'][] = [
    'rect', 'ellipse', 'diamond', 'cylinder', 'parallelogram', 'document', 'frame',
  ];
  it.each(shapes)('%s 延伸后复制样式、规整坐标、绑定箭头并支持一次撤销与重做', type => {
    const source = createElement(type, {
      id: 'source', x: 10.4, y: -2.8, width: 72, height: 40, rotation: 90,
      label: { text: '节点', color: '#253455', fontSize: 14, fontFamily: 'sans' },
      style: createDefaultStyle({ shadow: true, stroke: '#296479' }),
    });
    if (!isConnectableShape(source)) throw new Error(type);
    state().addElement(source);
    const depth = state().history.past.length;
    const id = state().extendFromAnchor(source.id, 'right');
    const { elements } = state().document;
    const node = elements.find(el => el.id === id);
    if (!node || !isConnectableShape(node)) throw new Error('缺少延伸节点');
    expect(node).toMatchObject({ ...source, x: 150, y: -3, id });
    expect(node.style).not.toBe(source.style);
    expect(node.label).not.toBe(source.label);
    expect(elements.find(el => el.type === 'arrow')).toMatchObject({
      startBinding: { elementId: 'source', side: 'right' }, startPoint: getAnchorWorldPoint(source, 'right'),
      endBinding: { elementId: id, side: 'left' }, endPoint: getAnchorWorldPoint(node, 'left'),
      routeMode: 'orthogonal', endHead: 'arrow',
    });
    expect(state().selectedIds).toEqual([id]);
    expect(validateDocument(state().document).ok).toBe(true);
    expect(state().history.past).toHaveLength(depth + 1);
    state().undo();
    expect(state().document.elements).toEqual([source]);
    state().redo();
    expect(state().document.elements).toEqual(elements);
  });

  const placements: [AnchorSide, AnchorSide, number, number][] = [
    ['left', 'right', -140, 0], ['right', 'left', 140, 0],
    ['top', 'bottom', 0, -140], ['bottom', 'top', 0, 140],
  ];
  it.each(placements)('向 %s 延伸，中心距 32px 时保持位置，再次延伸沿垂线移动 48px', (side, opposite, x, y) => {
    state().addElement(createElement('rect', { id: 'origin', x: 0, y: 0, width: 20, height: 20 }));
    state().addElement(createElement('text', { x: x + 32, y, width: 20, height: 20 }));
    const first = state().extendFromAnchor('origin', side);
    expect(state().document.elements.find(el => el.id === first)).toMatchObject({ x, y });
    const next = state().extendFromAnchor('origin', side);
    expect(state().document.elements.find(el => el.id === next)).toMatchObject({
      x: x + (x === 0 ? 96 : 0), y: y + (y === 0 ? 48 : 0),
    });
    const arrows = state().document.elements.filter(el => el.type === 'arrow');
    expect(arrows.at(-1)).toMatchObject({ endBinding: { elementId: next, side: opposite } });
  });

  it('无效源、连线、文字与锁定图形都保留文档、选区和历史', () => {
    state().addElement(createElement('document', { x: 0, y: 0, id: 'locked', locked: true }));
    state().addElement(createElement('line', { x: 0, y: 0, id: 'line' }));
    state().addElement(createElement('text', { x: 0, y: 0, id: 'text' }));
    const original = state();
    for (const id of ['absent', 'line', 'text', 'locked']) {
      expect(state().extendFromAnchor(id, 'right')).toBeNull();
      expect(state()).toBe(original);
    }
  });

  it('延伸前的拖拽事务与新增节点分别撤销', () => {
    state().addElement(createElement('ellipse', { x: 0, y: 0, id: 'source' }));
    state().beginTransaction();
    state().moveSelection(10, 0);
    state().extendFromAnchor('source', 'right');
    state().undo();
    expect(state().document.elements).toMatchObject([{ id: 'source', x: 10 }]);
    state().undo();
    expect(state().document.elements).toMatchObject([{ id: 'source', x: 0 }]);
  });
});

describe('模板替换历史与工作栏', () => {
  function templateDocument() {
    const doc = createDefaultDocument('新模板');
    doc.elements.push(createElement('rect', { x: 0, y: 0, id: 'template' }));
    return doc;
  }

  it.each(['模板', '空白项目'] as const)('载入%s后可撤销并重做，保留各自的文档设置', kind => {
    state().renameDocument('原文档');
    state().updateCanvasSettings({ background: '#BBDDEE', gridSize: 12 });
    for (const id of ['a', 'b']) {
      state().addElement(createElement('rect', { x: 0, y: 0, id }));
    }
    state().setSelectedIds(['a', 'b']);
    state().groupSelection();
    const original = state().document;
    const depth = state().history.past.length;
    const opened = kind === '模板' ? templateDocument() : createDefaultDocument('空白项目');
    state().loadDocument(opened);
    expect(state().history.past).toHaveLength(depth + 1);
    state().undo();
    expect(state().document).toMatchObject({
      name: original.name, canvas: original.canvas, elements: original.elements, groups: original.groups,
    });
    state().undo();
    expect(state().document.groups).toEqual({});
    expect(state().document.name).toBe(original.name);
    state().redo();
    state().redo();
    expect(state().document).toMatchObject({
      name: opened.name, canvas: opened.canvas, elements: opened.elements, groups: opened.groups,
    });
  });

  it('静默载入清空历史且不产生提示', () => {
    state().addElement(createElement('rect', { x: 0, y: 0 }));
    state().loadDocument(templateDocument(), { silent: true });
    expect(state().history.past).toEqual([]);
    expect(state().toasts).toEqual([]);
    state().undo();
    expect(state().document.name).toBe('新模板');
  });

  it('默认图层标签，切换组件库保持当前画布及其历史', () => {
    const before = state();
    expect(before.leftPanelTab).toBe('layers');
    state().setLeftPanelTab('library');
    expect(state().leftPanelTab).toBe('library');
    expect(state().history).toBe(before.history);
    expect(state().document).toBe(before.document);
  });
});
