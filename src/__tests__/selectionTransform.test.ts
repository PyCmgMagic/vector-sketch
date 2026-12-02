import { beforeEach, describe, expect, it } from 'vitest';
import { getAnchorWorldPoint, isConnectableShape } from '../core/connectors/anchors';
import { getElementCenter, getUnionBounds, rotatePoint } from '../core/geometry/bounds';
import { resizeSelection, transformSelection } from '../core/geometry/selectionTransform';
import { createDefaultDocument, createElement } from '../core/model/factory';
import type { CanvasElement, Point } from '../core/model/types';
import { validateDocument } from '../core/model/validator';
import { useEditorStore } from '../store/useEditorStore';

const state = useEditorStore.getState;
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jA1cAAAAASUVORK5CYII=';
const near = (actual: Point, expected: Point) => {
  expect(actual.x).toBeCloseTo(expected.x, 8);
  expect(actual.y).toBeCloseTo(expected.y, 8);
};
beforeEach(() => useEditorStore.setState(useEditorStore.getInitialState()));

describe('整体等比缩放与旋转', () => {
  it.each(['nw', 'ne', 'se', 'sw'] as const)('%s 拖动固定对角，保持旋转图形的每个角与组内相对位置', handle => {
    const elements = [
      createElement('rect', { x: -40, y: 20, width: 140, height: 45, rotation: 37 }),
      createElement('ellipse', { x: 240, y: 180, width: 70, height: 110, rotation: 123 }),
    ];
    const bounds = getUnionBounds(elements)!;
    const delta = { x: handle.includes('w') ? -85 : 85, y: handle.includes('n') ? -30 : 30 };
    const { transform, bounds: nextBounds } = resizeSelection(bounds, handle, delta);
    const result = transformSelection(elements, elements.map(el => el.id), transform);
    const scale = nextBounds.width / bounds.width;
    expect(scale).toBeGreaterThan(1);
    expect(nextBounds.height / bounds.height).toBeCloseTo(scale, 10);
    near({ x: nextBounds.x + (handle.includes('w') ? nextBounds.width : 0),
      y: nextBounds.y + (handle.includes('n') ? nextBounds.height : 0) }, transform.pivot);
    elements.forEach((original, index) => {
      expect(result[index].rotation).toBe(original.rotation);
      for (const x of [original.x, original.x + original.width]) {
        for (const y of [original.y, original.y + original.height]) {
          const world = rotatePoint({ x, y }, getElementCenter(original), original.rotation);
          const expected = { x: transform.pivot.x + (world.x - transform.pivot.x) * scale,
            y: transform.pivot.y + (world.y - transform.pivot.y) * scale };
          const mapped = { x: result[index].x + (x === original.x ? 0 : result[index].width),
            y: result[index].y + (y === original.y ? 0 : result[index].height) };
          near(rotatePoint(mapped, getElementCenter(result[index]), result[index].rotation), expected);
        }
      }
    });
  });

  it('旋转混合选区以整体中心为轴，手绘局部点、文字和图片保持正确比例', () => {
    const elements = [
      createElement('freehand', { x: 10, y: 20, width: 80, height: 50, rotation: 32,
        points: [{ x: 0, y: 0 }, { x: 25, y: 50 }, { x: 80, y: 12 }] }),
      createElement('text', { x: 120, y: 50, width: 120, height: 40, fontSize: 20, rotation: 17 }),
      createElement('image', { src: png, x: 20, y: 140, width: 160, height: 90, originalWidth: 1920, originalHeight: 1080 }),
    ];
    const before = structuredClone(elements);
    const pivot = getElementCenter(getUnionBounds(elements)!);
    const result = transformSelection(elements, elements.map(el => el.id), { pivot, scale: 1.8, rotation: 73 });
    elements.forEach((original, index) => {
      const turned = rotatePoint(getElementCenter(original), pivot, 73);
      near(getElementCenter(result[index]), { x: pivot.x + (turned.x - pivot.x) * 1.8,
        y: pivot.y + (turned.y - pivot.y) * 1.8 });
      expect(result[index].width / result[index].height).toBeCloseTo(original.width / original.height, 10);
      expect(result[index].rotation).toBe((original.rotation + 73) % 360);
    });
    expect(result[0]).toMatchObject({ points: [{ x: 0, y: 0 }, { x: 45, y: 90 }, { x: 144, y: 21.6 }] });
    expect(result[1]).toMatchObject({ fontSize: 36 });
    expect(result[2]).toMatchObject({ src: png, originalWidth: 1920, originalHeight: 1080 });
    expect(elements).toEqual(before);
    expect(validateDocument({ ...createDefaultDocument(), elements: result }).ok).toBe(true);
  });

  it('缩放节点标签、圆角和标签宽度，保持合法的既有线宽', () => {
    const node = createElement('rect', { x: 0, y: 0, cornerRadius: 6,
      label: { text: '节点', fontSize: 16, fontFamily: 'sans', color: '#000000' } });
    const [result] = transformSelection([node], [node.id], { pivot: { x: 0, y: 0 }, scale: 2 });
    expect(result).toMatchObject({ cornerRadius: 12, style: node.style,
      label: { fontSize: 32, padding: 24, maxWidth: 480 } });
  });

  it('忽略锁定、隐藏和未选元素，并在零变换时保留对象引用', () => {
    const elements = [
      createElement('rect', { x: 0, y: 0, locked: true }),
      createElement('rect', { x: 100, y: 0, visible: false }),
      createElement('rect', { x: 200, y: 0 }),
      createElement('rect', { x: 300, y: 0 }),
    ];
    const ids = elements.slice(0, 3).map(el => el.id);
    const result = transformSelection(elements, ids, { pivot: { x: 0, y: 0 }, rotation: 30 });
    for (const index of [0, 1, 3]) expect(result[index]).toBe(elements[index]);
    expect(result[2]).not.toBe(elements[2]);
    expect(transformSelection(elements, ids, { pivot: { x: 0, y: 0 } })).toEqual(elements);
  });

  it('水平线选区等比缩放不凭空增加高度，越过固定点也不翻转', () => {
    const bounds = { x: 10, y: 20, width: 100, height: 0 };
    expect(resizeSelection(bounds, 'se', { x: 100, y: 50 }).bounds)
      .toEqual({ x: 10, y: 20, width: 200, height: 0 });
    expect(resizeSelection(bounds, 'nw', { x: 200, y: 50 }).bounds)
      .toEqual({ x: 98, y: 20, width: 12, height: 0 });
    expect(resizeSelection({ x: 0, y: 0, width: 0, height: 0 }, 'se', { x: 100, y: 100 }).transform.scale).toBe(1);
  });
});

describe('整体变换与绑定、撤销', () => {
  function scene() {
    const elements = [
      createElement('rect', { id: 'a', x: 0, y: 0, width: 100, height: 60 }),
      createElement('rect', { id: 'b', x: 220, y: 80, width: 100, height: 60, rotation: 30 }),
      createElement('rect', { id: 'external', x: 600, y: 0, width: 100, height: 60, locked: true }),
      createElement('arrow', { id: 'internal', x: 0, y: 0, routeMode: 'orthogonal',
        startBinding: { elementId: 'a', side: 'right' }, endBinding: { elementId: 'b', side: 'left' } }),
      createElement('arrow', { id: 'bridge', x: 0, y: 0,
        startBinding: { elementId: 'b', side: 'right' }, endBinding: { elementId: 'external', side: 'left' } }),
      createElement('arrow', { id: 'unselected', x: 0, y: 0,
        startBinding: { elementId: 'a', side: 'bottom' }, endBinding: { elementId: 'external', side: 'bottom' } }),
      createElement('line', { id: 'free', x: 20, y: 250, width: 100, height: 40 }),
    ];
    state().loadDocument({ ...createDefaultDocument(), elements }, { silent: true });
    return state().document.elements;
  }
  function apply(origins: CanvasElement[], ids: string[], scale: number, rotation: number) {
    const transformed = new Map(transformSelection(origins, ids, { pivot: { x: 0, y: 0 }, scale, rotation }).map(el => [el.id, el]));
    state().updateElements(ids, el => transformed.get(el.id)!, { recordHistory: false });
  }
  function expectBindings() {
    const elements = state().document.elements;
    for (const element of elements) {
      if (element.type !== 'line' && element.type !== 'arrow') continue;
      for (const end of ['start', 'end'] as const) {
        const binding = element[`${end}Binding`];
        if (!binding) continue;
        const node = elements.find(el => el.id === binding.elementId)!;
        if (!isConnectableShape(node)) throw new Error('无效锚点');
        near(element[`${end}Point`], getAnchorWorldPoint(node, binding.side));
      }
    }
  }

  it('内外部绑定均不脱落，未选连接线跟随节点，多帧手势只撤销一步', () => {
    const origins = scene();
    const ids = ['a', 'b', 'internal', 'bridge', 'free', 'external'];
    const originalExternal = origins.find(el => el.id === 'external');
    state().beginTransaction();
    for (const scale of [1.1, 1.4, 1.7]) apply(origins, ids, scale, 60);
    state().commitTransaction();
    expectBindings();
    expect(state().document.elements.find(el => el.id === 'external')).toBe(originalExternal);
    const transformed = state().document.elements;
    expect(transformed.find(el => el.id === 'bridge')).toMatchObject({ endBinding: { elementId: 'external', side: 'left' } });
    expect(transformed.find(el => el.id === 'unselected')).not.toEqual(origins.find(el => el.id === 'unselected'));
    const free = transformed.find(el => el.id === 'free');
    if (free?.type !== 'line') throw new Error('缺少自由线');
    near(free.startPoint, rotatePoint({ x: 34, y: 425 }, { x: 0, y: 0 }, 60));
    expect(state().history.past).toHaveLength(1);
    expect(validateDocument(state().document).ok).toBe(true);
    state().undo();
    expect(state().document.elements).toEqual(origins);
    state().redo();
    expect(state().document.elements).toEqual(transformed);
  });

  it('取消整体变换回到原布局与连线，不污染历史', () => {
    const origins = scene();
    state().beginTransaction();
    apply(origins, ['a', 'b', 'internal', 'bridge'], 0.6, -90);
    state().cancelTransaction();
    expect(state().document.elements).toEqual(origins);
    expect(state().history.past).toEqual([]);
  });
});
