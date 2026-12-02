import { describe, expect, it } from 'vitest';
import {
  findNearestAnchor, getAnchorWorldPoint, getShapeAnchors, isConnectableShape,
} from '../core/connectors/anchors';
import {
  computeConnectorBounds, computeConnectorPathPoints, pointsToPolylineSvgPath, syncBoundConnectors,
} from '../core/connectors/router';
import type {
  AnchorSide, CanvasElement, ConnectableShapeElement, ConnectorElement, Point, RectElement,
} from '../core/model/types';

const node: RectElement = {
  id: 'a', type: 'rect', name: 'A', groupId: null,
  x: 10, y: 20, width: 80, height: 40, rotation: 0,
  visible: true, locked: false, cornerRadius: 0,
  style: { stroke: 'black', fill: 'none', strokeWidth: 1, strokeDash: 'solid', opacity: 1 },
};
const target: RectElement = { ...node, id: 'b', x: 250, y: 160 };
const edge: ConnectorElement = {
  id: 'edge', type: 'arrow', name: 'edge', groupId: null,
  x: -10, y: -5, width: 25, height: 15, rotation: 0,
  visible: true, locked: false, style: node.style,
  startPoint: { x: -10, y: -5 }, endPoint: { x: 15, y: 10 },
  routeMode: 'straight', startBinding: null, endBinding: null, startHead: 'none', endHead: 'arrow',
};
const sides: AnchorSide[] = ['top', 'right', 'bottom', 'left'];
const normals: Record<AnchorSide, Point> = {
  top: { x: 0, y: -1 }, right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 },
};

function expectPoint(actual: Point, expected: Point) {
  expect(actual.x).toBeCloseTo(expected.x, 9);
  expect(actual.y).toBeCloseTo(expected.y, 9);
}

function expectOrthogonal(points: Point[]) {
  for (let i = 1; i < points.length; i++) {
    const dx = points[i].x - points[i - 1].x;
    const dy = points[i].y - points[i - 1].y;
    expect(Number.isFinite(dx) && Number.isFinite(dy)).toBe(true);
    expect(dx === 0 || dy === 0).toBe(true);
    expect(dx !== 0 || dy !== 0).toBe(true);
    if (i >= 2) {
      const previousDx = points[i - 1].x - points[i - 2].x;
      const previousDy = points[i - 1].y - points[i - 2].y;
      expect(dx * previousDx + dy * previousDy).toBeGreaterThanOrEqual(0);
    }
  }
}

function expectStub(anchor: Point, neighbor: Point, normal: Point) {
  const dx = neighbor.x - anchor.x;
  const dy = neighbor.y - anchor.y;
  expect(dx * normal.y - dy * normal.x).toBeCloseTo(0);
  // A longer straight run can contain a 24-unit stub after collinear points are merged.
  expect(dx * normal.x + dy * normal.y).toBeGreaterThanOrEqual(24 - 1e-9);
}

describe('shape anchors', () => {
  const shapes: ConnectableShapeElement[] = [
    node, { ...node, type: 'ellipse' }, { ...node, type: 'diamond' },
  ];
  it.each(shapes)('rotates all four $type anchors around the shape center', (base) => {
    const shape = { ...base, rotation: 90 };
    const expected: Record<AnchorSide, Point> = {
      top: { x: 70, y: 40 }, right: { x: 50, y: 80 },
      bottom: { x: 30, y: 40 }, left: { x: 50, y: 0 },
    };
    expect(isConnectableShape(shape)).toBe(true);
    const anchors = getShapeAnchors(shape);
    expect(anchors.map((anchor) => anchor.side).sort()).toEqual([...sides].sort());
    for (const anchor of anchors) {
      expect(anchor.elementId).toBe(shape.id);
      expectPoint(anchor, expected[anchor.side]);
      expectPoint(getAnchorWorldPoint(shape, anchor.side), expected[anchor.side]);
    }
  });

  it('picks a rotated anchor at its fractional world coordinates', () => {
    const shape = { ...node, rotation: -30 };
    const top = { x: 40, y: 40 - 10 * Math.sqrt(3) };
    expectPoint(getAnchorWorldPoint(shape, 'top'), top);
    expect(findNearestAnchor(top, [shape], 0.0001)).toMatchObject({ elementId: 'a', side: 'top' });
  });

  it('recognizes only rectangle, ellipse and diamond as connectable', () => {
    const others: CanvasElement[] = [
      edge, { ...edge, type: 'line' }, { ...node, type: 'freehand', points: [] },
      {
        ...node, type: 'text', text: 'A', color: 'black', fontSize: 12,
        fontFamily: 'sans', fontWeight: 'normal', textAlign: 'left',
      },
    ];
    expect(others.some(isConnectableShape)).toBe(false);
    expect(findNearestAnchor({ x: 50, y: 20 }, others, 100)).toBeNull();
  });

  it('finds the nearest eligible anchor by Euclidean distance, including the radius boundary', () => {
    const pointer = { x: 53, y: 24 };
    const closer = { ...node, id: 'closer', x: 13, y: 24 };
    const hidden = { ...closer, id: 'hidden', visible: false };
    const candidates = [hidden, closer, { ...node, locked: true }];
    expect(findNearestAnchor(pointer, [node, closer], 8)).toMatchObject({ elementId: 'closer' });
    expect(findNearestAnchor(pointer, candidates, 0)).toMatchObject({ elementId: 'closer' });
    expect(findNearestAnchor(pointer, candidates, 5, ['closer'])).toEqual({
      elementId: 'a', side: 'top', x: 50, y: 20,
    });
    expect(findNearestAnchor(pointer, candidates, 4.99, ['closer'])).toBeNull();
    expect(findNearestAnchor(pointer, [], 100)).toBeNull();
  });
});

describe('connector paths', () => {
  it('resolves bound straight endpoints and preserves free endpoints', () => {
    expect(computeConnectorPathPoints(edge, [])).toEqual([edge.startPoint, edge.endPoint]);
    const line: ConnectorElement = {
      ...edge, type: 'line', endBinding: { elementId: node.id, side: 'left' },
    };
    expect(computeConnectorPathPoints(line, [node])).toEqual([line.startPoint, { x: 10, y: 40 }]);
    expect(computeConnectorPathPoints(line, [])).toEqual([line.startPoint, line.endPoint]);
  });

  const sidePairs = sides.flatMap((start) => sides.map((end) => ({ start, end })));
  it.each(sidePairs)('routes from $start to $end with outward stubs', ({ start, end }) => {
    const points = computeConnectorPathPoints({
      ...edge, routeMode: 'orthogonal',
      startBinding: { elementId: node.id, side: start },
      endBinding: { elementId: target.id, side: end },
    }, [node, target]);
    expectPoint(points[0], getAnchorWorldPoint(node, start));
    expectPoint(points[points.length - 1], getAnchorWorldPoint(target, end));
    expect(points.length).toBeLessThanOrEqual(6);
    expectOrthogonal(points);
    expectStub(points[0], points[1], normals[start]);
    expectStub(points[points.length - 1], points[points.length - 2], normals[end]);
  });

  it.each([
    { rotation: 90, top: { x: 70, y: 40 }, normal: normals.right },
    { rotation: 60, top: { x: 50 + 10 * Math.sqrt(3), y: 30 }, normal: normals.right },
    { rotation: -60, top: { x: 50 - 10 * Math.sqrt(3), y: 30 }, normal: normals.left },
  ])('uses the nearest outward axis after a $rotation° rotation', ({ rotation, top, normal }) => {
    const rotated = { ...node, rotation };
    const points = computeConnectorPathPoints({
      ...edge, routeMode: 'orthogonal', startBinding: { elementId: node.id, side: 'top' },
    }, [rotated]);
    expectPoint(points[0], top);
    expectStub(points[0], points[1], normal);
    expectPoint(points[points.length - 1], edge.endPoint);
    expectOrthogonal(points);
  });

  it('routes a pair of free endpoints on the same horizontal line', () => {
    const horizontal: ConnectorElement = {
      ...edge, routeMode: 'orthogonal', endPoint: { x: 120, y: edge.startPoint.y },
    };
    const points = computeConnectorPathPoints(horizontal, []);
    expectPoint(points[0], horizontal.startPoint);
    expectPoint(points[points.length - 1], horizontal.endPoint);
    expectOrthogonal(points);
  });

  it.each([8, 40])('connects facing aligned ports directly across a %i-unit gap', gap => {
    const right = node.x + node.width;
    const nearTarget = { ...target, x: right + gap, y: node.y };
    const points = computeConnectorPathPoints({
      ...edge, routeMode: 'orthogonal',
      startBinding: { elementId: node.id, side: 'right' },
      endBinding: { elementId: nearTarget.id, side: 'left' },
    }, [node, nearTarget]);
    expect(points).toEqual([{ x: right, y: 40 }, { x: right + gap, y: 40 }]);
  });

  it('joins two aligned top stubs exactly 24 units above the anchors', () => {
    const sameRow = { ...target, y: node.y };
    const points = computeConnectorPathPoints({
      ...edge, routeMode: 'orthogonal',
      startBinding: { elementId: node.id, side: 'top' },
      endBinding: { elementId: sameRow.id, side: 'top' },
    }, [node, sameRow]);
    expect(points).toEqual([
      { x: 50, y: 20 }, { x: 50, y: -4 }, { x: 290, y: -4 }, { x: 290, y: 20 },
    ]);
  });

  it('avoids backtracking when collinear anchors face away from one another', () => {
    const sameRow = { ...target, y: node.y };
    const points = computeConnectorPathPoints({
      ...edge, routeMode: 'orthogonal',
      startBinding: { elementId: node.id, side: 'left' },
      endBinding: { elementId: sameRow.id, side: 'right' },
    }, [node, sameRow]);
    expectOrthogonal(points);
    expectStub({ x: 10, y: 40 }, points[1], normals.left);
    expectStub({ x: 330, y: 40 }, points[points.length - 2], normals.right);
  });

  it('serializes open polylines and measures extrema across every bend', () => {
    const points = [{ x: -5.5, y: 2 }, { x: -5.5, y: -12 }, { x: 10, y: -12 }];
    const tokens = pointsToPolylineSvgPath(points).replace(/([ML])/g, ' $1 ').trim().split(/[\s,]+/);
    expect(tokens).toEqual(['M', '-5.5', '2', 'L', '-5.5', '-12', 'L', '10', '-12']);
    expect(computeConnectorBounds(points)).toEqual({ x: -5.5, y: -12, width: 15.5, height: 14 });
    expect(pointsToPolylineSvgPath([])).toBe('');
    expect(computeConnectorBounds([])).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    expect(computeConnectorBounds([points[0]])).toEqual({ x: -5.5, y: 2, width: 0, height: 0 });
  });
});

describe('bound connector synchronization', () => {
  const attached: ConnectorElement = {
    ...edge, routeMode: 'orthogonal',
    startBinding: { elementId: node.id, side: 'top' },
    endBinding: { elementId: target.id, side: 'top' },
  };

  it('updates endpoints and bounds after moving, resizing and rotating a bound node', () => {
    const changed = { ...node, x: -30, y: -20, width: 100, height: 60, rotation: 180 };
    const path = computeConnectorPathPoints(attached, [changed, target]);
    const xs = path.map((point) => point.x);
    const ys = path.map((point) => point.y);
    const input = [changed, attached, target];
    const before = structuredClone(input);
    const updated = syncBoundConnectors(input, new Set([changed.id]));
    expect(input).toEqual(before);
    expect(updated.map((el) => el.id)).toEqual(input.map((el) => el.id));
    expect(updated[1]).toMatchObject({
      x: Math.min(...xs), y: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys),
      startPoint: { x: expect.closeTo(20, 9), y: 40 }, endPoint: { x: 290, y: 160 },
      startBinding: attached.startBinding, endBinding: attached.endBinding,
    });
  });

  it('leaves unrelated connectors untouched during an incremental update', () => {
    const previous = [attached, node, target, { ...edge, id: 'other' }];
    expect(syncBoundConnectors([attached, node, target], new Set(['other']), previous)).toEqual([attached, node, target]);
  });

  it('detaches only the deleted endpoint and keeps its last world coordinates', () => {
    const initial = syncBoundConnectors([attached, node, target]);
    const withoutTarget = initial.filter((el) => el.id !== target.id);
    const updated = syncBoundConnectors(withoutTarget, new Set([target.id]));
    expect(updated[0]).toMatchObject({
      startBinding: attached.startBinding, startPoint: { x: 50, y: 20 },
      endBinding: null, endPoint: { x: 290, y: 160 },
    });
    expect(syncBoundConnectors([updated[0]])[0]).toMatchObject({
      startBinding: null, startPoint: { x: 50, y: 20 },
      endBinding: null, endPoint: { x: 290, y: 160 },
    });
  });
});

describe('orthogonal obstacle routing', () => {
  const horizontal: ConnectorElement = {
    ...edge, routeMode: 'orthogonal', startPoint: { x: 0, y: 80 }, endPoint: { x: 320, y: 80 },
  };
  const blocker = { ...node, id: 'block', x: 120, y: 50, width: 64, height: 60 };
  function avoids(points: Point[], box: { left: number; top: number; right: number; bottom: number }) {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      expect(a.x === b.x
        ? a.x <= box.left || a.x >= box.right || Math.max(a.y, b.y) <= box.top || Math.min(a.y, b.y) >= box.bottom
        : a.y <= box.top || a.y >= box.bottom || Math.max(a.x, b.x) <= box.left || Math.min(a.x, b.x) >= box.right
      ).toBe(true);
    }
  }

  it('finds a clear axis-aligned channel in either direction, with an array or map lookup', () => {
    const lower = { ...blocker, id: 'lower', x: 52, y: 20, height: 60 };
    const upper = { ...blocker, id: 'upper', x: 190, y: 80, height: 60 };
    const obstacles = [blocker, lower, upper];
    const lookup = new Map(obstacles.map(el => [el.id, el]));
    for (const [startPoint, endPoint] of [[horizontal.startPoint, horizontal.endPoint], [horizontal.endPoint, horizontal.startPoint]]) {
      const arrow = { ...horizontal, startPoint, endPoint };
      const path = computeConnectorPathPoints(arrow, lookup);
      expect(path).toEqual(computeConnectorPathPoints(arrow, obstacles));
      expect(path[0]).toEqual(startPoint);
      expect(path.at(-1)).toEqual(endPoint);
      expectOrthogonal(path);
      for (const el of obstacles) avoids(path, { left: el.x, top: el.y, right: el.x + el.width, bottom: el.y + el.height });
    }
  });

  it('clears the rotated envelope and preserves the path through a container or hidden block', () => {
    const rotated = { ...blocker, x: 104, y: 0, width: 100, height: 16, rotation: 90 };
    const vertical = { ...horizontal, startPoint: { x: 200, y: 45 }, endPoint: { x: 0, y: 45 } };
    const routed = computeConnectorPathPoints(vertical, [rotated]);
    avoids(routed, { left: 146, right: 162, top: -42, bottom: 58 });
    const frame = { ...blocker, type: 'frame' as const, x: -30, y: -30, width: 420, height: 240 };
    expect(computeConnectorPathPoints(horizontal, [frame, { ...blocker, visible: false }]))
      .toEqual([horizontal.startPoint, horizontal.endPoint]);
  });

  it('rejoins the original row or column immediately after a single obstacle', () => {
    const margin = 10 + blocker.style.strokeWidth / 2;
    const path = computeConnectorPathPoints(horizontal, [blocker]);
    expect(path.map(p => p.x)).toEqual([0, 120 - margin, 120 - margin, 184 + margin, 184 + margin, 320]);
    const vertical = { ...horizontal, startPoint: { x: 152, y: 170 }, endPoint: { x: 152, y: 0 } };
    const verticalPath = computeConnectorPathPoints(vertical, [blocker]);
    expect(verticalPath.map(p => p.y)).toEqual([170, 110 + margin, 110 + margin, 50 - margin, 50 - margin, 0]);
  });

  it('turns through the real gap when clearance overlaps a bound port', () => {
    const source = { ...node, x: 0, y: 60, width: 100 };
    const near = { ...blocker, x: 104 };
    const arrow = { ...horizontal, startPoint: { x: 100, y: 80 }, startBinding: { elementId: source.id, side: 'right' as const } };
    const path = computeConnectorPathPoints(arrow, [source, near]);
    expectOrthogonal(path);
    expect(path[0]).toEqual(arrow.startPoint);
    expect(path[1].x).toBeGreaterThan(100);
    expect(path[1].x).toBeLessThanOrEqual(104);
    avoids(path, { left: 104, right: 168, top: 50, bottom: 110 });
    avoids(path, { left: 0, right: 100, top: 60, bottom: 100 });
  });

  it('keeps the same side of a symmetric obstacle after a subpixel drag rounds off', () => {
    const routeAt = (y: number) => computeConnectorBounds(computeConnectorPathPoints(horizontal, [{ ...blocker, y }]));
    expect(routeAt(50).y < 80).toBe(routeAt(50.0000015).y < 80);
    expect(routeAt(50).y < 80).toBe(routeAt(49.9999985).y < 80);
  });

  it('updates cached bounds when a third node enters, moves out of, or is deleted from the route', () => {
    const clear = [horizontal, { ...blocker, y: 200 }];
    const withObstacle = syncBoundConnectors([horizontal, blocker], new Set([blocker.id]), clear);
    const routed = computeConnectorPathPoints(horizontal, withObstacle);
    expect(withObstacle[0]).toMatchObject(computeConnectorBounds(routed));
    expect((withObstacle[0] as ConnectorElement).height).toBeGreaterThan(0);
    for (const clearScene of [[withObstacle[0]], [withObstacle[0], { ...blocker, y: 200 }]]) {
      expect(syncBoundConnectors(clearScene, new Set([blocker.id]))[0]).toMatchObject({
        x: 0, y: 80, width: 320, height: 0,
      });
    }
  });
});
