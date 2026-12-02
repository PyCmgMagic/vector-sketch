import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeConnectorPathPoints, computeConnectorSvgPath, syncBoundConnectors } from '../core/connectors/router';
import * as obstacleRouting from '../core/connectors/obstacleRouting';
import { generateCleanSvg } from '../core/io/exportSvg';
import { toGrayscaleDocument } from '../core/io/grayscale';
import { createDefaultDocument, createElement } from '../core/model/factory';
import type { CanvasElement, ConnectorElement } from '../core/model/types';

function edge(id: string, y: number, patch: Partial<ConnectorElement> = {}) {
  return createElement('arrow', { id, x: 0, y, startPoint: { x: 0, y },
    endPoint: { x: 240, y }, routeMode: 'orthogonal', ...patch }) as ConnectorElement;
}

function routes(elements: CanvasElement[]) {
  return elements.flatMap(el => el.type === 'arrow' || el.type === 'line' ? [computeConnectorPathPoints(el, elements)] : []);
}

const wall = (x: number, y: number) => createElement('rect', { id: 'wall', x, y, width: 45, height: 40 });
const change = (before: CanvasElement[], after: CanvasElement[], id: string) =>
  syncBoundConnectors(after, new Set([id]), before);

afterEach(() => vi.restoreAllMocks());

describe('incremental route layout', () => {
  it('reuses distant paths through a node moving into and out of a previously clear corridor', () => {
    const before = syncBoundConnectors([edge('near', 0), edge('far', 700), wall(100, 220)]);
    const original = routes(before);
    const avoid = vi.spyOn(obstacleRouting, 'avoidObstacles');
    const blocked = change(before, [...before.slice(0, 2), wall(100, -20)], 'wall');
    const detours = routes(blocked);
    expect(avoid).toHaveBeenCalledTimes(1);
    expect(detours[1]).toBe(original[1]);
    expect(detours[0].length).toBeGreaterThan(2);
    avoid.mockClear();
    const removed = change(blocked, blocked.slice(0, 2), 'wall');
    expect(routes(removed)).toEqual(original);
    expect(avoid).toHaveBeenCalledTimes(1);
  });

  it('reconsiders a formerly blocked alternative, while unrelated edits do no route work', () => {
    const avoid = vi.spyOn(obstacleRouting, 'avoidObstacles');
    const blocker = wall(100, -20);
    const extra = { ...wall(90, -60), id: 'upper' };
    const before = syncBoundConnectors([edge('line', 0), blocker, extra]);
    const original = routes(before);
    expect(original[0].some(p => p.y > 0)).toBe(true);
    avoid.mockClear();
    const far = wall(700, 600);
    const added = change(before, [...before, { ...far, id: 'distant' }], 'distant');
    expect(routes(added)[0]).toBe(original[0]);
    expect(avoid).not.toHaveBeenCalled();
    const removed = change(added, added.filter(el => el.id !== 'upper'), 'upper');
    expect(routes(removed)[0].some(p => p.y < 0)).toBe(true);
    expect(routes(removed)).toEqual(routes([...removed]));
  });

  it('propagates freed lanes to later wires and preserves a distant wire by reference', () => {
    const before = syncBoundConnectors([edge('a', 0), edge('b', 0), edge('c', 0), edge('far', 900)]);
    const original = routes(before);
    const moved = change(before, [edge('a', 200), ...before.slice(1)], 'a');
    const changed = routes(moved);
    expect(changed[1]).not.toEqual(original[1]);
    expect(changed[2]).not.toEqual(original[2]);
    expect(changed[3]).toBe(original[3]);
    expect(changed).toEqual(routes([...moved]));
    const removed = change(before, before.slice(1), 'a');
    expect(routes(removed)).toEqual(routes([...removed]));
  });

  it('moves anchored endpoints on all route modes and keeps an unrelated curved path cached', () => {
    const source = wall(-60, 0);
    const bound = { startBinding: { elementId: source.id, side: 'right' } } as const;
    const before = syncBoundConnectors([edge('a', 0, bound), edge('b', 35, { ...bound, routeMode: 'curved' }),
      edge('c', 90, { ...bound, routeMode: 'straight' }), edge('far', 700, { routeMode: 'curved' }), source]);
    const original = routes(before);
    const moved = change(before, [...before.slice(0, 4), { ...source, x: -150 }], source.id);
    const changed = routes(moved);
    for (const i of [0, 1, 2]) expect(changed[i][0].x).toBe(-105);
    expect(changed[3]).toBe(original[3]);
    expect(changed).toEqual(routes([...moved]));
  });
  it('reuses the editor paths for the minimap and color or grayscale SVG exports', () => {
    const doc = createDefaultDocument();
    doc.elements = syncBoundConnectors([edge('a', 0), edge('b', 0)]);
    const [a, b] = doc.elements as ConnectorElement[];
    const route = computeConnectorSvgPath(b, doc.elements);
    const avoid = vi.spyOn(obstacleRouting, 'avoidObstacles');
    const gray = toGrayscaleDocument(doc);
    expect(computeConnectorSvgPath(gray.elements[1] as ConnectorElement, gray.elements)).toBe(route);
    for (const colorMode of ['color', 'grayscale'] as const) {
      expect(generateCleanSvg(doc, [b.id], { scope: 'selection', background: 'white', padding: 0, colorMode }))
        .toContain('d="' + route.d + '"');
    }
    expect(computeConnectorSvgPath(a, doc.elements)).not.toBe(route);
    expect(avoid).not.toHaveBeenCalled();
    const grayLookup = new Map(gray.elements.map(el => [el.id, el]));
    expect(computeConnectorSvgPath(gray.elements[1] as ConnectorElement, grayLookup)).toEqual(route);
  });

});
