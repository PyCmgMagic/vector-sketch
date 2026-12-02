import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeConnectorLabelBase, computeConnectorPathPoints, computeConnectorSvgPath, syncBoundConnectors } from '../core/connectors/router';
import { createDefaultDocument, createElement } from '../core/model/factory';
import type { CanvasElement, ConnectorElement, Point, RouteMode } from '../core/model/types';
import { layoutElementText } from '../core/text/layout';
import { generateCleanSvg } from '../core/io/exportSvg';
import { toGrayscaleDocument } from '../core/io/grayscale';

const label = { text: '处理结果', color: '#123456', fontSize: 16, fontFamily: 'sans' as const };
function edge(id: string, routeMode: RouteMode = 'orthogonal', patch: Partial<ConnectorElement> = {}): ConnectorElement {
  return createElement('arrow', { id, x: 0, y: 0, width: 300, height: 0,
    startPoint: { x: 0, y: 0 }, endPoint: { x: 300, y: 0 }, label, routeMode, ...patch }) as ConnectorElement;
}
const difference = (after: Point, before: Point) => ({ x: after.x - before.x, y: after.y - before.y });
const separated = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
  a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
const box = (connector: ConnectorElement, elements: CanvasElement[]) =>
  layoutElementText(connector, computeConnectorSvgPath(connector, elements).midpoint).box;

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('连线标签手动位置', () => {
  it.each(['straight', 'orthogonal', 'curved'] as const)('%s 仅移动标签，不改路径和端点', mode => {
    const original = edge('edge', mode, { endPoint: { x: 300, y: 80 } });
    const before = computeConnectorSvgPath(original, [original]);
    const shifted = { ...original, labelOffset: { x: 35, y: -48 } };
    const elements = [shifted];
    const after = computeConnectorSvgPath(shifted, elements);
    expect(after.d).toBe(before.d);
    expect(difference(after.midpoint, before.midpoint)).toEqual(shifted.labelOffset);
    expect(shifted.startPoint).toBe(original.startPoint);
    expect(shifted.endPoint).toBe(original.endPoint);
    expect(computeConnectorSvgPath(shifted, elements)).toBe(after);
  });

  it('自动标签避让手动标签，连续拖动没有自动基准反馈跳动', () => {
    const original = [edge('a'), edge('b'), edge('c')];
    const baseline = computeConnectorSvgPath(original[0], original).midpoint;
    for (const offset of [{ x: 0, y: 30 }, { x: 4, y: 35 }, { x: 20, y: 40 }]) {
      const manual = { ...original[0], labelOffset: offset };
      const elements = [manual, ...original.slice(1)];
      expect(difference(computeConnectorSvgPath(manual, elements).midpoint, baseline)).toEqual(offset);
      const boxes = elements.map(item => box(item, elements));
      for (let i = 0; i < boxes.length; i++) for (const other of boxes.slice(i + 1)) expect(separated(boxes[i], other)).toBe(true);
    }
  });

  it('正交标签避让其他模式的手动标签，隐藏标签不占位置', () => {
    const automatic = edge('orthogonal');
    const manual = edge('straight', 'straight', {
      startPoint: { x: 0, y: -30 }, endPoint: { x: 300, y: -30 }, labelOffset: { x: 0, y: 30 },
    });
    const elements = [automatic, manual];
    expect(separated(box(automatic, elements), box(manual, elements))).toBe(true);
    const hidden = { ...manual, visible: false };
    expect(computeConnectorSvgPath(automatic, [automatic, hidden]).midpoint)
      .toEqual(computeConnectorSvgPath(automatic, [automatic]).midpoint);
  });

  it('第二个自动避让标签开始手动移动时，以可见位置衔接而不跳回基准', () => {
    const original = [edge('a'), edge('b'), edge('c')];
    const baseA = computeConnectorLabelBase(original[0], original);
    const baseB = computeConnectorLabelBase(original[1], original);
    const manualA = { ...original[0], labelOffset: difference(baseB, baseA) };
    const scene = [manualA, ...original.slice(1)];
    const shownB = computeConnectorSvgPath(scene[1], scene).midpoint;
    expect(shownB).not.toEqual(baseB);
    const effectiveOffset = difference(shownB, computeConnectorLabelBase(scene[1], scene));
    const movedB = { ...scene[1], labelOffset: { x: effectiveOffset.x + 10, y: effectiveOffset.y + 5 } };
    const after = computeConnectorSvgPath(movedB, [manualA, movedB, scene[2]]).midpoint;
    expect(difference(after, shownB)).toEqual({ x: 10, y: 5 });
  });

  it('改偏移使标签缓存刷新，但场景分道路由保持引用', () => {
    const original = syncBoundConnectors([edge('a'), edge('b')]);
    const first = original[0] as ConnectorElement;
    const paths = original.map(item => computeConnectorPathPoints(item as ConnectorElement, original));
    const originalCenter = computeConnectorSvgPath(first, original).midpoint;
    const shifted = { ...first, labelOffset: { x: 22, y: -45 } };
    const updated = syncBoundConnectors([shifted, original[1]], new Set(['a']), original);
    expect(computeConnectorPathPoints(updated[0] as ConnectorElement, updated)).toBe(paths[0]);
    expect(computeConnectorPathPoints(updated[1] as ConnectorElement, updated)).toBe(paths[1]);
    expect(difference(computeConnectorSvgPath(updated[0] as ConnectorElement, updated).midpoint, originalCenter))
      .toEqual(shifted.labelOffset);
    const draft = { ...shifted, labelOffset: { x: 99, y: 10 } };
    // A draft with the same ID is not the document element; it must not read
    // a stale object cached for that ID in the same scene.
    expect(computeConnectorSvgPath(draft, updated).midpoint).not.toEqual(computeConnectorSvgPath(shifted, updated).midpoint);
  });

  it('节点移动后保留相对偏移，画布与彩色/灰度SVG共用位置', () => {
    const source = createElement('rect', { id: 'source', x: 0, y: 0, width: 100, height: 60 });
    const target = createElement('rect', { id: 'target', x: 400, y: 0, width: 100, height: 60 });
    const connector = edge('edge', 'orthogonal', {
      startBinding: { elementId: source.id, side: 'right' }, endBinding: { elementId: target.id, side: 'left' },
      labelOffset: { x: 13, y: -50 },
    });
    const before = syncBoundConnectors([source, target, connector]);
    const elements = syncBoundConnectors([{ ...source, y: 120 }, ...before.slice(1)], new Set([source.id]), before);
    const moved = elements[2] as ConnectorElement;
    const noOffset = { ...moved, labelOffset: undefined };
    const autoCenter = computeConnectorSvgPath(noOffset, [...elements.slice(0, 2), noOffset]).midpoint;
    expect(difference(computeConnectorSvgPath(moved, elements).midpoint, autoCenter)).toEqual(connector.labelOffset);
    const document = { ...createDefaultDocument(), elements };
    const capsule = box(moved, elements);
    const position = `<rect x="${Number(capsule.x.toFixed(6))}" y="${Number(capsule.y.toFixed(6))}"`;
    for (const colorMode of ['color', 'grayscale'] as const) {
      const svg = generateCleanSvg(document, [moved.id], { scope: 'selection', padding: 0, background: 'white', colorMode });
      expect(svg).toContain(position);
      expect(svg).toContain(`d="${computeConnectorSvgPath(moved, elements).d}"`);
    }
    const gray = toGrayscaleDocument(document);
    expect(computeConnectorSvgPath(gray.elements[2] as ConnectorElement, gray.elements))
      .toBe(computeConnectorSvgPath(moved, elements));
  });

  it('多帧标签编辑是一笔可撤销事务，恢复自动位置也可撤销', async () => {
    vi.useFakeTimers(); vi.stubGlobal('localStorage', undefined); vi.resetModules();
    const { useEditorStore } = await import('../store/useEditorStore');
    const state = useEditorStore.getState;
    state().addElement(edge('edge'));
    const previousHistory = state().history.past.length;
    state().beginTransaction();
    for (const y of [5, 15, 30]) state().updateElements(['edge'], item => ({ ...item, labelOffset: { x: 12, y } }));
    state().commitTransaction();
    expect(state().history.past.length).toBe(previousHistory + 1);
    expect((state().document.elements[0] as ConnectorElement).labelOffset).toEqual({ x: 12, y: 30 });
    state().undo(); expect((state().document.elements[0] as ConnectorElement).labelOffset).toBeUndefined();
    state().redo();
    state().updateElements(['edge'], item => {
      const next = { ...item } as ConnectorElement; delete next.labelOffset; return next;
    });
    expect((state().document.elements[0] as ConnectorElement).labelOffset).toBeUndefined();
    state().undo(); expect((state().document.elements[0] as ConnectorElement).labelOffset).toEqual({ x: 12, y: 30 });
  });
});
