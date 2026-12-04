import { describe, expect, it } from 'vitest';
import type { CanvasElement, ConnectorElement, RectElement } from '../core/model/types';
import { alignElements, distributeElements } from '../core/snap/alignDistribute';
import { computeDragSnap, snapToGrid } from '../core/snap/snapEngine';

function rect(id: string, x: number, y: number, width = 20, height = 20): RectElement {
  return {
    id, type: 'rect', name: id, x, y, width, height, rotation: 0, groupId: null,
    visible: true, locked: false, cornerRadius: 0,
    style: { stroke: '#000', fill: 'none', strokeWidth: 1, strokeDash: 'solid', opacity: 1 },
  };
}

function connector(type: ConnectorElement['type']): ConnectorElement {
  return {
    ...rect(type, 40, 80), type,
    startPoint: { x: 60, y: 80 }, endPoint: { x: 40, y: 100 },
    startBinding: null, endBinding: null, startHead: 'none', endHead: 'arrow',
    routeMode: 'straight',
  };
}

const smart = { snapEnabled: true, gridEnabled: false, gridSize: 20, zoom: 1 };

describe('grid and drag snapping', () => {
  it('rounds positive, negative and fractional coordinates and ignores invalid grid sizes', () => {
    expect(snapToGrid(13, 20)).toBe(20);
    expect(snapToGrid(-16, 10)).toBe(-20);
    expect(snapToGrid(3.6, 0.5)).toBe(3.5);
    for (const size of [0, -5, NaN, Infinity]) expect(snapToGrid(13, size)).toBe(13);
  });

  const fractions = [0, 0.5, 1];
  for (const movingFraction of fractions) {
    it.each(fractions)('matches moving feature ' + movingFraction + ' to target feature %s', targetFraction => {
      const moving = rect('moving', 3, -5, 26, 30);
      const target = rect('target', 100, 200, 100, 120);
      const positionX = target.x + targetFraction * target.width;
      const positionY = target.y + targetFraction * target.height;
      const x = positionX - movingFraction * moving.width;
      const y = positionY - movingFraction * moving.height;
      const dx = x - moving.x;
      const dy = y - moving.y;
      const result = computeDragSnap(moving, { x: dx - 2, y: dy + 3 }, [target], smart);
      expect(result.dx).toBe(dx);
      expect(result.dy).toBe(dy);
      expect(result.guides).toEqual(expect.arrayContaining([
        { orientation: 'vertical', position: positionX, start: Math.min(y, 200) - 12,
          end: Math.max(y + 30, 320) + 12 },
        { orientation: 'horizontal', position: positionY, start: Math.min(x, 100) - 12,
          end: Math.max(x + 26, 200) + 12 },
      ]));
    });
  }

  it('chooses the closest visible feature per axis, including locked targets', () => {
    const targets = [
      rect('farther', 103, 300), { ...rect('hidden', 100, 99), visible: false },
      { ...rect('locked', 99, 600), locked: true }, rect('vertical-target', 300, 101),
    ];
    const result = computeDragSnap(rect('moving', 50, 20, 0, 0), { x: 50, y: 79 }, targets, smart);
    expect([result.dx, result.dy]).toEqual([49, 81]);
  });

  it('uses the inclusive screen tolerance and clamps the minimum zoom to 0.1', () => {
    const moving = rect('moving', 0, 0, 0, 0);
    const target = rect('target', 100, 500);
    const drag = (x: number, zoom: number) =>
      computeDragSnap(moving, { x, y: 0 }, [target], { ...smart, zoom });
    expect(drag(97, 2).dx).toBe(100);
    expect(drag(96.99, 2).guides).toEqual([]);
    expect(drag(40, 0).dx).toBe(100);
    expect(drag(39, 0).guides).toEqual([]);
  });

  it('snaps an unmatched axis to the grid using the translated origin', () => {
    const moving = rect('moving', -7, 9, 0, 0);
    const target = rect('target', 37, 200);
    const delta = { x: 42, y: 17 };
    const grid = { ...smart, gridEnabled: true };
    expect(computeDragSnap(moving, delta, [target], grid)).toEqual({
      dx: 44, dy: 11, guides: [{ orientation: 'vertical', position: 37, start: 8, end: 232 }],
    });
    expect(computeDragSnap(moving, delta, [target], { ...grid, snapEnabled: false }))
      .toEqual({ dx: 47, dy: 11, guides: [] });
    expect(computeDragSnap(moving, delta, [target], { ...smart, snapEnabled: false }))
      .toEqual({ dx: 42, dy: 17, guides: [] });
  });

  it('uses the rotated world bounding box for target feature lines', () => {
    const target = { ...rect('target', 0, 0, 100, 20), rotation: 90 };
    const result = computeDragSnap(rect('moving', 0, 0, 0, 0), { x: 38, y: -43 }, [target], smart);
    expect(result.dx).toBeCloseTo(40);
    expect(result.dy).toBeCloseTo(-40);
  });
});

describe('drag snap hysteresis', () => {
  const moving = rect('moving', 0, 0, 0, 0);
  const neighbors = [rect('left', 99, 500, 0, 0), rect('right', 101, 500, 0, 0)];
  const zoomed = { ...smart, zoom: 5, previous: undefined };

  it.each(['x', 'y'] as const)('500%% 缩放下 %s 轴微抖动不会在相邻吸附线间跳动', axis => {
    const targets = axis === 'x' ? neighbors : neighbors.map(target => ({ ...target, x: target.y, y: target.x }));
    const delta = (value: number) => axis === 'x' ? { x: value, y: 0 } : { x: 0, y: value };
    const output = axis === 'x' ? 'dx' : 'dy';
    let result = computeDragSnap(moving, delta(99.99), targets, zoomed);
    expect(result[output]).toBe(99);
    expect(result.memory?.[axis]?.targetId).toBe('left');
    // The stateless nearest line changes after just 0.1 screen px of pointer travel.
    expect(computeDragSnap(moving, delta(100.01), targets, { ...smart, zoom: 5 })[output]).toBe(101);
    for (const position of [100.01, 99.95, 100.1, 99.99]) {
      result = computeDragSnap(moving, delta(position), targets, { ...zoomed, previous: result.memory });
      expect(result[output]).toBe(99);
      expect(result.memory?.[axis]?.targetId).toBe('left');
    }
  });

  it('保持到 10 屏幕像素，超出后可吸附到 6 像素内的新候选，再离开时释放', () => {
    const first = computeDragSnap(moving, { x: 99.99, y: 0 }, neighbors, zoomed);
    const boundary = computeDragSnap(moving, { x: 101, y: 0 }, neighbors, { ...zoomed, previous: first.memory });
    expect(boundary.dx).toBe(99); // Inclusive 10 px retention, despite the closer right line.
    const switched = computeDragSnap(moving, { x: 101.01, y: 0 }, neighbors, { ...zoomed, previous: boundary.memory });
    expect(switched.dx).toBe(101);
    expect(switched.memory?.x?.targetId).toBe('right');
    const released = computeDragSnap(moving, { x: 104.1, y: 0 }, neighbors, { ...zoomed, previous: switched.memory });
    expect(released).toEqual({ dx: 104.1, dy: 0, guides: [] });
  });

  it('记住移动对象的边与目标的中线，目标位置更新后仍使用该对特征', () => {
    const box = rect('moving', 0, 0, 20, 30);
    const target = rect('target', 100, 500, 100, 30);
    const first = computeDragSnap(box, { x: 129.4, y: 0 }, [target], { ...smart, previous: null });
    expect(first.dx).toBe(130);
    expect(first.memory?.x).toEqual({ targetId: 'target', movingFraction: 1, targetFraction: 0.5 });
    const next = computeDragSnap(box, { x: 131, y: 0 }, [{ ...target, x: 102 }], { ...smart, previous: first.memory });
    expect(next.dx).toBe(132);
    expect(next.guides[0].position).toBe(152);
    expect(first.memory?.x).toEqual({ targetId: 'target', movingFraction: 1, targetFraction: 0.5 });
  });

  it('失去或隐藏目标时释放记忆；缩放变化仍使用屏幕阈值', () => {
    const first = computeDragSnap(moving, { x: 99, y: 0 }, [neighbors[0]], zoomed);
    for (const targets of [[], [{ ...neighbors[0], visible: false }]]) {
      expect(computeDragSnap(moving, { x: 100, y: 0 }, targets, { ...zoomed, previous: first.memory }))
        .toEqual({ dx: 100, dy: 0, guides: [] });
    }
    expect(computeDragSnap(moving, { x: 103, y: 0 }, neighbors, { ...smart, previous: first.memory }).dx).toBe(99);
    expect(computeDragSnap(moving, { x: 103, y: 0 }, neighbors, { ...zoomed, previous: first.memory }).memory).toBeUndefined();
  });

  it('方向约束不被另一轴记忆或网格纠偏打破，智能吸附优先于网格', () => {
    const box = rect('moving', 3, 7, 0, 0);
    const target = rect('target', 37, 43, 0, 0);
    const first = computeDragSnap(box, { x: 33, y: 35 }, [target], { ...smart, previous: null });
    expect(first.memory?.x).toBeDefined();
    expect(first.memory?.y).toBeDefined();
    const horizontal = computeDragSnap(box, { x: 33, y: 35 }, [target], {
      ...smart, gridEnabled: true, axis: 'x', previous: first.memory,
    });
    expect(horizontal.dx).toBe(34); // x=37, not the grid's x=40.
    expect(horizontal.dy).toBe(0);
    expect(horizontal.memory?.y).toBeUndefined();
    expect(horizontal.guides.map(guide => guide.orientation)).toEqual(['vertical']);
    const vertical = computeDragSnap(box, { x: 33, y: 200 }, [target], {
      ...smart, gridEnabled: true, axis: 'y', previous: horizontal.memory,
    });
    expect(vertical).toEqual({ dx: 0, dy: 193, guides: [] }); // y=200; x remains exactly 3.
  });

  it('Alt 关闭吸附立即清空记忆；重新开启必须重新满足进入阈值', () => {
    const first = computeDragSnap(moving, { x: 99, y: 0 }, [neighbors[0]], zoomed);
    const suppressed = computeDragSnap(moving, { x: 100.8, y: 7 }, [neighbors[0]], {
      ...zoomed, snapEnabled: false, gridEnabled: false, previous: first.memory,
    });
    expect(suppressed).toEqual({ dx: 100.8, dy: 7, guides: [] });
    const resumed = computeDragSnap(moving, { x: 100.8, y: 7 }, [neighbors[0]], { ...zoomed, previous: suppressed.memory });
    expect(resumed).toEqual({ dx: 100.8, dy: 7, guides: [] });
    // Grid-only callers retain their existing behavior, but cannot retain a smart lock.
    expect(computeDragSnap(moving, { x: 104, y: 7 }, [neighbors[0]], {
      ...zoomed, snapEnabled: false, gridEnabled: true, previous: first.memory,
    })).toEqual({ dx: 100, dy: 0, guides: [] });
  });
});

describe('multi-selection alignment', () => {
  const selection = [rect('a', 0, -20, 20, 30), rect('b', 70, 40, 40, 20)];
  it.each([
    ['left', 0, -20, 0, 40], ['center-h', 45, -20, 35, 40], ['right', 90, -20, 70, 40],
    ['top', 0, -20, 70, -20], ['center-v', 0, 5, 70, 10], ['bottom', 0, 30, 70, 40],
  ] as const)('aligns %s against the selection bounds', (direction, ax, ay, bx, by) => {
    const [a, b] = alignElements(selection, ['a', 'b'], direction);
    expect([a.x, a.y, b.x, b.y]).toEqual([ax, ay, bx, by]);
    expect(selection.map(el => [el.x, el.y])).toEqual([[0, -20], [70, 40]]);
  });

  it.each(['line', 'arrow'] as const)('translates both world endpoints of a %s', type => {
    const original = connector(type);
    const locked = { ...rect('reference', -10, -20), locked: true };
    const unselected = rect('other', -200, -200);
    const result = alignElements([original, locked, unselected], [type, locked.id], 'left');
    expect(result[0]).toEqual({
      ...original, x: -10, startPoint: { x: 10, y: 80 }, endPoint: { x: -10, y: 100 },
    });
    expect(result[1]).toBe(locked);
    expect(result[2]).toBe(unselected);
  });

  it('keeps locked elements in place even when their alignment would require a move', () => {
    const locked = { ...selection[1], locked: true };
    expect(alignElements([selection[0], locked], ['a', 'b'], 'left')[1]).toBe(locked);
  });

  it('aligns a rotated selection by its visible edge without changing rotation or size', () => {
    const a = { ...rect('a', 0, 0, 100, 20), rotation: 90 };
    const b = rect('b', -20, 50);
    const [moved] = alignElements([a, b], ['a', 'b'], 'left');
    expect(moved.x).toBeCloseTo(-60);
    expect(moved).toMatchObject({ y: 0, width: 100, height: 20, rotation: 90 });
  });

  it('counts unique existing selections for alignment and distribution', () => {
    expect(alignElements(selection, ['a', 'missing', 'a'], 'right')).toEqual(selection);
    expect(distributeElements(selection, ['b', 'a', 'b'], 'vertical')).toEqual(selection);
  });
});

describe('equal-gap distribution', () => {
  it('keeps endpoints and drawing order while distributing unequal widths', () => {
    const first = rect('a', -20, 5, 10);
    const last = rect('d', 100, 15, 10);
    const middle = connector('arrow');
    const otherMiddle = rect('b', 10, 10, 30);
    const elements: CanvasElement[] = [last, middle, first, otherMiddle];
    const result = distributeElements(elements, ['b', 'd', 'arrow', 'a'], 'horizontal');
    // 120 - (10 + 30 + 20) leaves 60 units for three gaps.
    expect(result[0]).toBe(last);
    expect(result[2]).toBe(first);
    expect(result[3]).toEqual(otherMiddle);
    expect(result[1]).toEqual({
      ...middle, x: 60, startPoint: { x: 80, y: 80 }, endPoint: { x: 60, y: 100 },
    });
  });

  it('handles a negative vertical gap and preserves the horizontal coordinate', () => {
    const elements = [rect('a', 5, 0, 4, 20), rect('b', 3, 3, 6, 20), rect('c', 11, 24)];
    const result = distributeElements(elements, ['a', 'b', 'c'], 'vertical');
    expect(result.map(el => [el.x, el.y])).toEqual([[5, 0], [3, 12], [11, 24]]);
  });

  it('distributes within each span bounded by locked elements', () => {
    const elements = [0, 10, 80, 90, 180].map((x, i) => ({
      ...rect(String(i), x, 0), locked: i === 2,
    }));
    const result = distributeElements(elements, elements.map(el => el.id), 'horizontal');
    expect(result.map(el => el.x)).toEqual([0, 40, 80, 130, 180]);
    expect(result[2]).toBe(elements[2]);
  });
});
