import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAnchorWorldPoint } from '../core/connectors/anchors';
import { createDefaultDocument, createElement } from '../core/model/factory';
import { convertShapeType, SHAPE_CONVERSIONS, type ConvertibleShapeType } from '../core/model/shapeConversion';
import type { CanvasElement, ConnectorElement } from '../core/model/types';
import { validateDocument } from '../core/model/validator';
import type { EditorStoreState } from '../store/editorStoreTypes';

const node = (id: string, type: ConvertibleShapeType = 'rect') => createElement(type, {
  id, name: '自定义节点', x: 123.25, y: -12.75, width: 180.5, height: 90.25, rotation: 37,
  label: { text: '处理\n请求', fontFamily: 'mono', fontSize: 20, color: '#123456', padding: 8, maxWidth: 160 },
});

describe('节点类型转换的几何与内容边界', () => {
  it('六种轮廓互相转换，保留身份、内容、布局、样式与扩展，清理旧类型参数', () => {
    for (const from of SHAPE_CONVERSIONS) {
      for (const to of SHAPE_CONVERSIONS) {
        const original = { ...node('a', from.type), groupId: 'g', frameId: 'frame', extension: { source: '课程笔记' },
          style: { stroke: '#334455', fill: '#F0F0F0', strokeWidth: 4, strokeDash: 'dotted' as const, opacity: 0.7, shadow: true } };
        const result = convertShapeType(original, to.type);
        if (from.type === to.type) { expect(result).toBe(original); continue; }
        expect(result.type).toBe(to.type);
        for (const field of ['id', 'name', 'x', 'y', 'width', 'height', 'rotation', 'groupId', 'frameId', 'label', 'style', 'extension']) {
          expect(result[field as keyof CanvasElement], `${from.type}→${to.type}/${field}`)
            .toEqual(original[field as keyof typeof original]);
        }
        if (to.type === 'rect') expect(result).toHaveProperty('cornerRadius', 0);
        else expect(result).not.toHaveProperty('cornerRadius');
        if (to.type === 'parallelogram') expect(result).toHaveProperty('skewRatio', 0.16);
        else expect(result).not.toHaveProperty('skewRatio');
      }
    }
  });

  it('拒绝锁定、隐藏、非节点及无效目标，不把容器语义降为普通图形', () => {
    const excluded: CanvasElement[] = [
      { ...node('locked'), locked: true }, { ...node('hidden'), visible: false },
      ...(['frame', 'line', 'arrow', 'freehand', 'text'] as const).map(type => createElement(type, { x: 0, y: 0 })),
      createElement('image', { x: 0, y: 0, src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jA1cAAAAASUVORK5CYII=' }),
    ];
    for (const element of excluded) expect(convertShapeType(element, 'ellipse')).toBe(element);
    const original = node('a');
    expect(convertShapeType(original, 'frame' as ConvertibleShapeType)).toBe(original);
  });
});

describe('节点转换动作与文件兼容', () => {
  let state: () => EditorStoreState;
  let commands: typeof import('../commands/shapeCommands');
  beforeEach(async () => {
    vi.resetModules(); vi.stubGlobal('localStorage', undefined); vi.stubGlobal('sessionStorage', undefined);
    state = (await import('../store/useEditorStore')).useEditorStore.getState;
    commands = await import('../commands/shapeCommands');
  });
  afterEach(() => vi.unstubAllGlobals());

  function load() {
    const a = { ...node('a'), frameId: 'frame' }, b = { ...node('b', 'diamond'), x: 450, frameId: 'frame' };
    const edge = createElement('arrow', { id: 'edge', x: 0, y: 0, routeMode: 'orthogonal',
      startBinding: { elementId: 'a', side: 'bottom' }, endBinding: { elementId: 'b', side: 'left' },
      label: { text: '下一步', fontFamily: 'sans', fontSize: 16, color: '#112233' }, labelOffset: { x: 2, y: 5 } });
    const frame = createElement('frame', { id: 'frame', x: 0, y: -80, width: 800, height: 400 });
    state().loadDocument({ ...createDefaultDocument(), elements: [frame, a, b, edge,
      { ...node('locked'), locked: true }, { ...node('hidden'), visible: false },
      createElement('text', { id: 'text', x: 30, y: 50, text: '注释' })] }, { silent: true });
    return state().document;
  }

  it('混合选区只转换可编辑节点，保持连线绑定与单次撤销，同类型不会增加历史', () => {
    const original = load();
    state().setSelectedIds(original.elements.map(element => element.id));
    expect(commands.convertSelectedShapes('document')).toBe(true);
    const converted = state().document;
    const a = converted.elements.find(element => element.id === 'a')!;
    const edge = converted.elements.find(element => element.id === 'edge') as ConnectorElement;
    expect(a.type).toBe('document');
    expect(converted.elements.find(element => element.id === 'b')?.type).toBe('document');
    for (const id of ['frame', 'locked', 'hidden', 'text']) {
      expect(converted.elements.find(element => element.id === id)).toBe(original.elements.find(element => element.id === id));
    }
    expect(edge.startBinding).toEqual({ elementId: 'a', side: 'bottom' });
    expect(edge.endBinding).toEqual({ elementId: 'b', side: 'left' });
    if (a.type !== 'document') throw new Error('Expected converted document');
    expect(edge.startPoint).toEqual(getAnchorWorldPoint(a, 'bottom'));
    expect(edge.labelOffset).toEqual({ x: 2, y: 5 });
    expect(state().history.past).toHaveLength(1);
    expect(commands.convertSelectedShapes('document')).toBe(false);
    expect(state().history.past).toHaveLength(1);
    state().undo(); expect(state().document.elements).toEqual(original.elements);
    state().redo(); expect(state().document.elements).toEqual(converted.elements);
    expect(validateDocument(JSON.parse(JSON.stringify(converted))).ok).toBe(true);
  });

  it('编辑文字与未结束手势期间禁用；动作执行时采用最新选区', () => {
    const original = load();
    state().setSelectedIds(['a']); state().setEditingElementId('a');
    expect(commands.canConvertSelectedShapes('ellipse')).toBe(false);
    expect(commands.convertSelectedShapes('ellipse')).toBe(false);
    state().setEditingElementId(null); state().beginTransaction();
    expect(commands.convertSelectedShapes('ellipse')).toBe(false);
    state().cancelTransaction(); state().setSelectedIds(['b']);
    expect(commands.convertSelectedShapes('ellipse')).toBe(true);
    expect(state().document.elements.find(element => element.id === 'a')).toEqual(original.elements.find(element => element.id === 'a'));
    expect(state().document.elements.find(element => element.id === 'b')?.type).toBe('ellipse');
    state().setSelectedIds(['frame']); expect(commands.canConvertSelectedShapes('ellipse')).toBe(false);
  });

  it('命令目录提供六种转换，复用选区与事务保护', async () => {
    const { queryEditorCommands, canExecuteEditorCommand, executeEditorCommand } = await import('../commands/editorCommands');
    load(); state().setSelectedIds(['a']);
    expect(queryEditorCommands('convert shape').map(command => command.id))
      .toEqual(SHAPE_CONVERSIONS.map(shape => `convert-shape-${shape.type}`));
    expect(canExecuteEditorCommand('convert-shape-rect')).toBe(false);
    for (const shape of SHAPE_CONVERSIONS.slice(1)) {
      expect(executeEditorCommand(`convert-shape-${shape.type}`)).toBe(true);
      expect(state().document.elements.find(element => element.id === 'a')?.type).toBe(shape.type);
    }
    state().beginTransaction(); expect(executeEditorCommand('convert-shape-rect')).toBe(false);
    state().cancelTransaction(); state().setSelectedIds(['locked', 'hidden', 'frame']);
    expect(executeEditorCommand('convert-shape-rect')).toBe(false);
  });
});
