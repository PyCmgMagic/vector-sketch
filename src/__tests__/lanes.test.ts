import { describe, expect, it } from 'vitest';
import { LaneAllocator, type LaneInput } from '../core/connectors/lanes';
import { obstacleBox, segmentCrossesObstacle, type Obstacle } from '../core/connectors/obstacleRouting';
import { textLayout } from '../components/Canvas/textLayout';
import { computeConnectorBounds, computeConnectorPathPoints, computeConnectorSvgPath, syncBoundConnectors } from '../core/connectors/router';
import { generateCleanSvg } from '../core/io/exportSvg';
import { createDefaultDocument, createElement } from '../core/model/factory';
import type { ConnectorElement, Point } from '../core/model/types';

const p = (x: number, y: number) => ({ x, y });
function wire(id: string, points = [p(0, 0), p(200, 0)]): LaneInput {
  const start = points[0], end = points.at(-1)!;
  const edge = createElement('arrow', { id, x: start.x, y: start.y, startPoint: start, endPoint: end,
    routeMode: 'orthogonal' }) as ConnectorElement;
  return { edge, points, start: { point: start, stub: start }, end: { point: end, stub: end } };
}

function allocateOrthogonalLanes(inputs: LaneInput[], obstacles: Obstacle[]) {
  const allocator = new LaneAllocator(obstacles);
  const routes = new Map<string, Point[]>();
  for (const input of [...inputs].sort((a, b) => a.edge.id.localeCompare(b.edge.id))) {
    const points = allocator.route(input);
    routes.set(input.edge.id, points);
    allocator.reserve(input.edge, points);
  }
  return routes;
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

describe('scene lanes and labels', () => {
  it('avoids overlap using the wrapped label height and exports the same routed capsules', () => {
    const doc = createDefaultDocument();
    const edges = ['a', 'b', 'c'].map(id => ({ ...wire(id).edge,
      label: { text: '这是一段很长的接口说明用于检查换行后的标签避让', color: '#111111',
        fontSize: 18, fontFamily: 'sans' as const, maxWidth: 90 } }));
    doc.elements = edges;
    const boxes = edges.map(edge => {
      const route = computeConnectorSvgPath(edge, edges);
      const layout = textLayout(edge, route.midpoint);
      expect(layout.lines.length).toBeGreaterThan(2);
      expect(layout.box.width).toBeLessThanOrEqual(106);
      const svg = generateCleanSvg(doc, [edge.id], { scope: 'selection', background: 'white', padding: 4 });
      expect(svg).toContain(`d="${route.d}"`);
      const { x, y, width, height } = layout.box;
      expect(svg).toContain(`<rect x="${Number(x.toFixed(6))}" y="${Number(y.toFixed(6))}" width="${Number(width.toFixed(6))}" height="${Number(height.toFixed(6))}"`);
      return layout.box;
    });
    for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) {
      expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
    }
  });

  it('recomputes label placement after a wrapping-width edit while preserving cached route geometry', () => {
    const label = { text: '用于课程设计的接口说明用于检查换行变化', color: '#111111', fontSize: 18,
      fontFamily: 'sans' as const, maxWidth: 240 };
    const previous = ['a', 'b'].map(id => ({ ...wire(id).edge, label: { ...label } }));
    const oldLayout = previous.map(edge => textLayout(edge, computeConnectorSvgPath(edge, previous).midpoint));
    const oldPath = computeConnectorPathPoints(previous[0], previous);
    const updated = syncBoundConnectors(previous.map(edge => ({ ...edge, label: { ...label, maxWidth: 54 } })),
      new Set(['a', 'b']), previous) as ConnectorElement[];
    const newLayout = updated.map(edge => textLayout(edge, computeConnectorSvgPath(edge, updated).midpoint));
    expect(computeConnectorPathPoints(updated[0], updated)).toBe(oldPath);
    expect(newLayout[0].box.height).toBeGreaterThan(oldLayout[0].box.height);
    const [a, b] = newLayout.map(layout => layout.box);
    expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
  });

  it('lays out three label capsules independently and preserves their tracks in selected SVG export', () => {
    const doc = createDefaultDocument();
    const edges = ['a', 'b', 'c'].map(id => ({ ...wire(id).edge,
      label: { text: 'Service ' + id, color: '#111111', fontSize: 14, fontFamily: 'sans' as const } }));
    doc.elements = edges;
    const boxes = edges.map(edge => {
      const { d, midpoint } = computeConnectorSvgPath(edge, edges);
      const box = textLayout(edge, midpoint).box;
      const svg = generateCleanSvg(doc, [edge.id], { scope: 'selection', background: 'white', padding: 4 });
      expect(svg).toContain('d="' + d + '"');
      expect(svg).toContain('<rect x="' + Number(box.x.toFixed(6)) + '" y="' + Number(box.y.toFixed(6)) + '"');
      return box;
    });
    for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) {
      expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
    }
  });

  it('updates bounds of a neighboring lane when a wire is added, hidden or deleted', () => {
    const a = wire('a').edge, b = wire('b').edge;
    const together = syncBoundConnectors([a, b], new Set(['a']), [b]);
    const shifted = together[1] as ConnectorElement;
    expect(shifted.height).toBeGreaterThanOrEqual(8);
    expect(shifted).toMatchObject(computeConnectorBounds(computeConnectorPathPoints(shifted, together)));
    expect(syncBoundConnectors([{ ...a, visible: false }, shifted], new Set(['a']), together)[1].height).toBe(0);
    expect(syncBoundConnectors([shifted], new Set(['a']), together)[0].height).toBe(0);
    expect(syncBoundConnectors([shifted], new Set(['a']))[0].height).toBe(0);
  });
});
