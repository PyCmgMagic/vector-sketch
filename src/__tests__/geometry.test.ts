import { describe, expect, it } from 'vitest';
import {
  boundsIntersect, getElementAABB, getElementCenter, getUnionBounds,
  normalizeRectBounds, rotatePoint, screenToWorld, worldToScreen,
} from '../core/geometry/bounds';
import { normalizeFreehandPoints, pointsToSmoothSvgPath, simplifyPointsRDP } from '../core/geometry/path';
import { computeResizedElement, computeRotationAngle, scaleFreehandPoints } from '../core/geometry/transform';
import type { Bounds, ConnectorElement, Point, RectElement, ResizeHandle } from '../core/model/types';

const rect: RectElement = {
  id: 'rect', type: 'rect', name: 'Rect', groupId: null,
  x: -10, y: 15, width: 80, height: 40, rotation: 0,
  visible: true, locked: false, cornerRadius: 0,
  style: { stroke: '#000', fill: 'none', strokeWidth: 1, strokeDash: 'solid', opacity: 1 },
};

function expectNearPoint(actual: Point, expected: Point) {
  expect(Math.hypot(actual.x - expected.x, actual.y - expected.y)).toBeLessThan(1e-6);
}

describe('bounds', () => {
  it.each([0.1, 1, 2.5, 5])('converts screen and world points at zoom %s', (zoom) => {
    const viewport = { zoom, panX: -74, panY: 31 };
    const world = { x: 63, y: -89 };
    const screen = { x: -74 + 63 * zoom, y: 31 - 89 * zoom };
    expectNearPoint(worldToScreen(world, viewport), screen);
    expectNearPoint(screenToWorld(screen, viewport), world);
  });

  it('rotates clockwise about the element center', () => {
    const center = getElementCenter(rect);
    expect(center).toEqual({ x: 30, y: 35 });
    expectNearPoint(rotatePoint({ x: 50, y: 35 }, center, 90), { x: 30, y: 55 });
  });

  it('encloses all four rotated corners', () => {
    const actual = getElementAABB({ ...rect, rotation: 45 });
    const halfExtent = 60 / Math.SQRT2;
    expectNearPoint(actual, { x: 30 - halfExtent, y: 35 - halfExtent });
    expect(actual.width).toBeCloseTo(2 * halfExtent, 10);
    expect(actual.height).toBeCloseTo(2 * halfExtent, 10);
  });

  it.each(['line', 'arrow'] as const)('uses %s world endpoints in either order', (type) => {
    const connector: ConnectorElement = {
      ...rect, type, routeMode: 'straight', startBinding: null, endBinding: null,
      startHead: 'none', endHead: 'none',
      startPoint: { x: 170, y: -30 }, endPoint: { x: 150, y: 20 },
    };
    expect(getElementAABB(connector)).toEqual({ x: 150, y: -30, width: 20, height: 50 });
    const routed: ConnectorElement = {
      ...connector, routeMode: 'orthogonal', x: 126, y: -54, width: 68, height: 98,
    };
    expect(getElementAABB(routed)).toEqual({ x: 126, y: -54, width: 68, height: 98 });
    const union = getUnionBounds([{ ...rect, rotation: 90 }, connector]);
    expect(union).not.toBeNull();
    expect(union?.x).toBeCloseTo(10, 10);
    expect(union?.y).toBeCloseTo(-30, 10);
    expect(union?.width).toBeCloseTo(160, 10);
    expect(union?.height).toBeCloseTo(105, 10);
  });

  it('handles empty unions and counts touching bounds as intersecting', () => {
    expect(getUnionBounds([])).toBeNull();
    const touching = { x: 70, y: 55, width: 10, height: 10 };
    expect(boundsIntersect(rect, touching)).toBe(true);
    expect(boundsIntersect(touching, rect)).toBe(true);
    expect(boundsIntersect(rect, { ...touching, x: 70.1 })).toBe(false);
  });

  it('normalizes reverse drags, including square and centered creation', () => {
    const start = { x: 20, y: -10 };
    const end = { x: -10, y: 0 };
    expect(normalizeRectBounds(start, end)).toEqual({ x: -10, y: -10, width: 30, height: 10 });
    expect(normalizeRectBounds(start, end, { keepSquare: true }))
      .toEqual({ x: -10, y: -10, width: 30, height: 30 });
    expect(normalizeRectBounds(start, end, { fromCenter: true }))
      .toEqual({ x: -10, y: -20, width: 60, height: 20 });
    expect(normalizeRectBounds(start, end, { keepSquare: true, fromCenter: true }))
      .toEqual({ x: -10, y: -40, width: 60, height: 60 });
  });
});

// Build the oracle from the rectangle's two world-space unit axes.
const directions: [ResizeHandle, number, number][] = [
  ['nw', -1, -1], ['n', 0, -1], ['ne', 1, -1], ['e', 1, 0],
  ['se', 1, 1], ['s', 0, 1], ['sw', -1, 1], ['w', -1, 0],
];

describe.each([0, 30, 45, 90, 135])('resize at %i°', (rotation) => {
  const origin = { x: -37, y: 16, width: 96, height: 60, rotation };
  const theta = rotation * Math.PI / 180;
  const horizontal = { x: Math.cos(theta), y: Math.sin(theta) };
  const vertical = { x: -Math.sin(theta), y: Math.cos(theta) };
  function toWorldDelta(dx: number, dy: number): Point {
    return { x: dx * horizontal.x + dy * vertical.x, y: dx * horizontal.y + dy * vertical.y };
  }
  function anchor(bounds: Bounds, hx: number, hy: number): Point {
    const offset = toWorldDelta(hx * bounds.width / 2, hy * bounds.height / 2);
    return { x: bounds.x + bounds.width / 2 + offset.x, y: bounds.y + bounds.height / 2 + offset.y };
  }

  it.each(directions)('locks the opposite anchor for %s', (handle, hx, hy) => {
    const fixed = anchor(origin, -hx, -hy);
    // Include perpendicular motion when dragging a side handle.
    const delta = toWorldDelta(hx === 0 ? 11 : 34 * hx, hy === 0 ? -17 : 22 * hy);
    const grown = computeResizedElement(origin, handle, delta);
    expect(grown.width).toBeCloseTo(origin.width + Math.abs(hx) * 34, 10);
    expect(grown.height).toBeCloseTo(origin.height + Math.abs(hy) * 22, 10);
    expectNearPoint(anchor(grown, -hx, -hy), fixed);

    const pastAnchor = toWorldDelta(-200 * hx, -200 * hy);
    const clamped = computeResizedElement(origin, handle, pastAnchor);
    expect(clamped.width).toBeCloseTo(hx ? 12 : origin.width, 10);
    expect(clamped.height).toBeCloseTo(hy ? 12 : origin.height, 10);
    expectNearPoint(anchor(clamped, -hx, -hy), fixed);

    const proportional = computeResizedElement(origin, handle, delta, { keepAspect: true });
    expect(proportional.width).toBeGreaterThan(origin.width);
    expect(proportional.width / proportional.height).toBeCloseTo(origin.width / origin.height, 10);
    expectNearPoint(anchor(proportional, -hx, -hy), fixed);
    const minimum = computeResizedElement(origin, handle, pastAnchor, { keepAspect: true, minSize: 20 });
    expect(minimum.width).toBeCloseTo(32, 10);
    expect(minimum.height).toBeCloseTo(20, 10);
    expectNearPoint(anchor(minimum, -hx, -hy), fixed);
  });
});

describe('rotation and local point scaling', () => {
  it('measures angles clockwise from twelve and snaps across the zero boundary', () => {
    const center = { x: 10, y: -2 };
    for (const angle of [0, 90, 180, 270]) {
      const r = angle * Math.PI / 180;
      expect(computeRotationAngle(center, { x: 10 + Math.sin(r), y: -2 - Math.cos(r) }))
        .toBeCloseTo(angle, 10);
    }
    expect(computeRotationAngle(center, { x: 20, y: -12 }, { snapDeg: 30 })).toBe(60);
    expect(computeRotationAngle(center, { x: 9, y: -102 }, { snapDeg: 15 })).toBe(0);
  });

  it('scales each freehand axis independently, including zero extents', () => {
    expect(scaleFreehandPoints([{ x: 10, y: 5 }], 40, 10, 20, 30)).toEqual([{ x: 5, y: 15 }]);
    expect(scaleFreehandPoints([{ x: 0, y: 5 }], 0, 10, 20, 30)).toEqual([{ x: 0, y: 15 }]);
    expect(scaleFreehandPoints([{ x: 4, y: 0 }], 8, 0, 2, 10)).toEqual([{ x: 1, y: 0 }]);
  });
});

describe('freehand paths', () => {
  it.each([0, 0.35])('reduces 101 collinear or jittered samples to their endpoints (noise %s)', (noise) => {
    const points = Array.from({ length: 101 }, (_, x) => ({ x, y: x % 2 * noise }));
    expect(simplifyPointsRDP(points)).toEqual([points[0], points[100]]);
    if (noise > 0) expect(simplifyPointsRDP(points, 0.1).length).toBeGreaterThan(2);
  });

  it('measures distance to the finite segment and retains a stroke that doubles back', () => {
    const points = [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 3, y: 0 }];
    expect(simplifyPointsRDP(points)).toEqual(points);
    const closed = [points[0], points[1], points[0]];
    expect(simplifyPointsRDP(closed)).toEqual(closed);
  });

  it('emits SVG commands with the expected controls, midpoints and endpoints', () => {
    const points = [{ x: -4, y: 2 }, { x: 2, y: 8 }, { x: 8, y: 0 }, { x: 13, y: 5 }];
    expect(pointsToSmoothSvgPath([])).toBe('');
    expect(pointsToSmoothSvgPath(points.slice(0, 1))).toBe('M -4 2 L -4 2');
    expect(pointsToSmoothSvgPath(points.slice(0, 2))).toBe('M -4 2 L 2 8');
    expect(pointsToSmoothSvgPath(simplifyPointsRDP(points)))
      .toBe('M -4 2 Q 2 8 5 4 Q 8 0 10.5 2.5 L 13 5');
  });

  it('normalizes the simplified stroke while preserving its world placement', () => {
    const stroke = [{ x: -11, y: 6 }, { x: -9, y: 8 }, { x: -3, y: 14 }, { x: 7, y: 4 }];
    const original = stroke.map(point => ({ ...point }));
    expect(normalizeFreehandPoints(stroke)).toEqual({
      x: -11, y: 4, width: 18, height: 10,
      points: [{ x: 0, y: 2 }, { x: 8, y: 10 }, { x: 18, y: 0 }],
    });
    expect(stroke).toEqual(original);
    expect(normalizeFreehandPoints([])).toEqual({ x: 0, y: 0, width: 0, height: 0, points: [] });
    expect(normalizeFreehandPoints([stroke[0]])).toEqual({
      x: -11, y: 6, width: 0, height: 0, points: [{ x: 0, y: 0 }],
    });
  });
});
