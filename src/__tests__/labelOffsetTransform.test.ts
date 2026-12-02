import { describe, expect, it } from 'vitest';
import { computeConnectorSvgPath } from '../core/connectors/router';
import { transformLabelOffset } from '../core/geometry/labelOffset';
import { transformSelection } from '../core/geometry/selectionTransform';
import { createElement } from '../core/model/factory';
import type { ConnectorElement } from '../core/model/types';

describe('手动标签的几何变换', () => {
  it('整体旋转缩放时，标签中心跟随整个子图', () => {
    const edge = createElement('arrow', { x: 100, y: 100, width: 200, height: 0,
      label: { text: '处理', fontSize: 16, fontFamily: 'sans', color: '#111111' },
      labelOffset: { x: 12, y: 20 },
    }) as ConnectorElement;
    const elements = [edge, createElement('rect', { x: 500, y: 500 })];
    const before = computeConnectorSvgPath(edge, elements).midpoint;
    const result = transformSelection(elements, elements.map(el => el.id), { pivot: { x: 0, y: 0 }, scale: 1.4, rotation: 90 });
    const next = result[0] as ConnectorElement;
    const after = computeConnectorSvgPath(next, result).midpoint;
    expect(after.x).toBeCloseTo(-before.y * 1.4, 7);
    expect(after.y).toBeCloseTo(before.x * 1.4, 7);
    expect(next.labelOffset?.x).toBeCloseTo(-28, 7);
    expect(next.labelOffset?.y).toBeCloseTo(16.8, 7);
    expect(edge.labelOffset).toEqual({ x: 12, y: 20 });
  });

  it('不为自动标签引入手动位置，反向变换可以还原偏移', () => {
    expect(transformLabelOffset(undefined, 2, 2, 90)).toBeUndefined();
    const original = { x: 33, y: -18 };
    const moved = transformLabelOffset(original, 2, 2, 37)!;
    const restored = transformLabelOffset(moved, 0.5, 0.5, -37)!;
    expect(restored.x).toBeCloseTo(original.x, 10);
    expect(restored.y).toBeCloseTo(original.y, 10);
  });
});
