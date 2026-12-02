import { describe, expect, it } from 'vitest';
import { allocateOrthogonalLanes, type LaneInput } from '../core/connectors/lanes';
import { obstacleBox, segmentCrossesObstacle } from '../core/connectors/obstacleRouting';
import { createElement } from '../core/model/factory';
import type { ConnectorElement, Point } from '../core/model/types';

const p = (x: number, y: number) => ({ x, y });
function wire(id: string, points = [p(0, 0), p(200, 0)]): LaneInput {
  const start = points[0], end = points.at(-1)!;
  const edge = createElement('arrow', { id, x: start.x, y: start.y, startPoint: start, endPoint: end,
    routeMode: 'orthogonal' }) as ConnectorElement;
  return { edge, points, start: { point: start, stub: start }, end: { point: end, stub: end } };
}

function trunk(points: Point[], horizontal = true): number {
  const axis = horizontal ? 'x' : 'y', cross = horizontal ? 'y' : 'x';
  const runs = points.slice(1).map((b, i) => ({ a: points[i], b })).filter(({ a, b }) => a[cross] === b[cross]);
  runs.sort((u, v) => Math.abs(v.b[axis] - v.a[axis]) - Math.abs(u.b[axis] - u.a[axis]));
  return runs[0].a[cross];
}

describe('orthogonal lanes', () => {
  it('leaves a single path, even its explicit port stubs, unchanged', () => {
    const a = wire('a', [p(0, 0), p(24, 0), p(24, 80), p(128, 80)]);
    expect(allocateOrthogonalLanes([a], []).get('a')).toBe(a.points);
  });

  it.each([2, 3])('separates %i horizontal trunks by at least 8 while keeping every endpoint', n => {
    const edges = Array.from({ length: n }, (_, i) => wire(String(i)));
    const routes = allocateOrthogonalLanes(edges, []);
    const ys = [...routes.values()].map(path => trunk(path)).sort((a, b) => a - b);
    for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(8);
    for (const path of routes.values()) {
      expect(path[0]).toEqual(p(0, 0));
      expect(path.at(-1)).toEqual(p(200, 0));
    }
  });

  it('separates partial overlaps in opposite vertical directions, independently of scene order', () => {
    const a = wire('a', [p(10, 0), p(10, 180)]), b = wire('b', [p(10, 130), p(10, 30)]);
    const routes = allocateOrthogonalLanes([b, a], []);
    expect(routes).toEqual(allocateOrthogonalLanes([a, b], []));
    expect(Math.abs(trunk(routes.get('a')!, false) - trunk(routes.get('b')!, false))).toBeGreaterThanOrEqual(8);
    expect(routes.get('b')?.[0]).toEqual(p(10, 130));
    expect(routes.get('b')?.at(-1)).toEqual(p(10, 30));
  });

  it('uses the open side when a node blocks the nearest lane', () => {
    const wall = obstacleBox('node', { x: 20, y: -32, width: 160, height: 30 }, 0);
    const routes = allocateOrthogonalLanes([wire('a'), wire('b')], [wall]);
    const path = routes.get('b')!;
    expect(trunk(path)).toBeGreaterThanOrEqual(8);
    expect(path.some((b, i) => i > 0 && segmentCrossesObstacle(wall, path[i - 1], b))).toBe(false);
  });

  it('keeps ordinary crossings and disjoint pieces of the same row unchanged', () => {
    const edges = [wire('a'), wire('b', [p(100, -80), p(100, 80)]), wire('c', [p(201, 0), p(300, 0)])];
    const routes = allocateOrthogonalLanes(edges, []);
    for (const { edge, points } of edges) expect(routes.get(edge.id)).toBe(points);
  });
});
