import { describe, expect, it } from 'vitest';
import { getShapeAnchors, isConnectableShape } from '../core/connectors/anchors';
import { computeConnectorSvgPath, syncBoundConnectors } from '../core/connectors/router';
import { getElementAABB, roundCoord } from '../core/geometry/bounds';
import { generateCleanSvg } from '../core/io/exportSvg';
import { createDefaultDocument, createDefaultStyle } from '../core/model/factory';
import type { CanvasElement, ConnectorElement, RectElement, ShapeLabel } from '../core/model/types';

const node: RectElement = {
  type: 'rect', id: 'source', name: '数据', x: 0, y: 0, width: 100, height: 80, rotation: 0,
  visible: true, locked: false, groupId: null, style: createDefaultStyle(), cornerRadius: 0,
};
const arrow: ConnectorElement = {
  ...node, type: 'arrow', id: 'edge', startPoint: { x: 0, y: 0 }, endPoint: { x: 60, y: 80 },
  startBinding: null, endBinding: null, startHead: 'none', endHead: 'arrow', routeMode: 'curved',
};
const label: ShapeLabel = { text: '报告', fontFamily: 'sans', fontSize: 16, color: '#0F172A' };

function exportSvg(elements: CanvasElement[], selection?: string[]) {
  const doc = createDefaultDocument();
  doc.canvas.background = '#eff6ff';
  doc.elements = elements;
  return generateCleanSvg(doc, selection ?? [], {
    scope: selection ? 'selection' : 'all', background: 'transparent', padding: 0,
  });
}

describe('V2 connector geometry', () => {
  it.each(['cylinder', 'document', 'frame', 'parallelogram'] as const)('provides bounds and anchors for %s', type => {
    const shape = { ...node, type };
    expect(isConnectableShape(shape)).toBe(true);
    expect(getShapeAnchors(shape)).toHaveLength(4);
    expect(getElementAABB(shape)).toEqual({ x: 0, y: 0, width: 100, height: 80 });
  });

  it('rounds coordinates using Math.round including negative ties', () => {
    expect([-3.5, 5.49, 5.5].map(roundCoord)).toEqual([-3, 5, 6]);
  });

  it('uses the dominant free axis, and clamps short and long handles', () => {
    expect(computeConnectorSvgPath(arrow, [])).toEqual({
      d: 'M 0 0 C 0 48 60 32 60 80', midpoint: { x: 30, y: 40 },
    });
    const long = { ...arrow, endPoint: { x: -500, y: 0 } };
    expect(computeConnectorSvgPath(long, []).d).toBe('M 0 0 C -180 0 -320 0 -500 0');
  });

  it('computes the exact cubic midpoint and extrema after resolving bound ports', () => {
    const source = { ...node, type: 'cylinder' } as const;
    const target = { ...node, type: 'document', x: 200, id: 'target' } as const;
    const bound: ConnectorElement = {
      ...arrow, startBinding: { elementId: source.id, side: 'top' }, endBinding: { elementId: target.id, side: 'top' },
    };
    expect(computeConnectorSvgPath(bound, [source, target])).toEqual({
      d: 'M 50 0 C 50 -80 250 -80 250 0', midpoint: { x: 150, y: -60 },
    });
    const [updated] = syncBoundConnectors([bound, source, target]);
    expect(getElementAABB(updated)).toEqual({ x: 50, y: -60, width: 200, height: 60 });
    const exported = exportSvg([source, bound, target], ['edge']);
    expect(exported).toContain('d="M 50 0 C 50 -80 250 -80 250 0"');
  });

  it('uses half the total polyline length, including a bound stub', () => {
    const source = { ...node, x: -50, y: -80 };
    const elbow: ConnectorElement = { ...arrow, routeMode: 'orthogonal',
      startBinding: { elementId: source.id, side: 'bottom' }, endPoint: { x: 120, y: 80 } };
    expect(computeConnectorSvgPath(elbow, [source]).midpoint).toEqual({ x: 20, y: 80 });
    expect(computeConnectorSvgPath({ ...arrow, routeMode: 'straight' }, []).midpoint).toEqual({ x: 30, y: 40 });
    expect(computeConnectorSvgPath({ ...elbow, startBinding: null, endPoint: arrow.startPoint }, []).midpoint)
      .toEqual(arrow.startPoint);
  });
});

describe('V2 SVG export', () => {
  it('renders both cylinder arcs and offsets the centered label below the cap', () => {
    const svg = exportSvg([{ ...node, type: 'cylinder', label }]);
    expect(svg).toContain('M 0 14 A 50 14 0 0 1 100 14 L 100 66 A 50 14 0 0 1 0 66 Z');
    expect(svg).toContain('d="M 0 14 A 50 14 0 0 0 100 14" fill="none"');
    expect(svg).toContain('<text x="50" y="49.8"');
  });

  it('uses the specified skew cap and document wave', () => {
    expect(exportSvg([{ ...node, type: 'parallelogram', skewRatio: 0.5 }]))
      .toContain('points="30,0 100,0 70,80 0,80"');
    expect(exportSvg([{ ...node, type: 'document', height: 100 }]))
      .toContain('M 0 0 L 100 0 L 100 86 Q 75 70.6 50 86 Q 25 102.8 0 86 Z');
  });

  it('anchors a frame title capsule at the top left and falls back to its name', () => {
    const svg = exportSvg([{ ...node, type: 'frame', cornerRadius: 12, label: { ...label, text: '' } }]);
    expect(svg).toContain('rx="12"');
    expect(svg).toContain('<rect x="12" y="-10"');
    expect(svg).toContain('>数据</tspan>');
  });

  it('uses a single shared shadow filter, limited to enabled elements', () => {
    const shadow = { ...node.style, shadow: true };
    const svg = exportSvg([node, { ...node, id: 'a', style: shadow }, { ...arrow, style: shadow }]);
    expect(svg.match(/<filter /g)).toHaveLength(1);
    expect(svg).toContain('<filter id="vd-shadow" x="-20%" y="-20%" width="140%" height="140%">');
    expect(svg).toContain('<feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="#0F172A" flood-opacity="0.12"');
    expect(svg.match(/filter="url\(#vd-shadow\)"/g)).toHaveLength(2);
  });

  it.each(['horizontal', 'vertical', 'point'] as const)('keeps a shadowed %s path paintable', axis => {
    const startPoint = { x: 10, y: 10 };
    const endPoint = { x: axis === 'horizontal' ? 110 : 10, y: axis === 'vertical' ? 110 : 10 };
    const style = { ...node.style, shadow: true };
    const line: ConnectorElement = { ...arrow, type: 'line', routeMode: 'straight', style, startPoint, endPoint };
    const pen: CanvasElement = { ...node, type: 'freehand', points: [startPoint, endPoint], style };
    for (const el of [line, pen]) {
      const svg = exportSvg([el]);
      const box = /<g [^>]*filter="url\(#vd-shadow\)"[^>]*><rect [^>]*width="([^"]+)" height="([^"]+)" fill="transparent"/.exec(svg);
      expect(Number(box?.[1])).toBeGreaterThan(0);
      expect(Number(box?.[2])).toBeGreaterThan(0);
      expect(svg).toContain(`M 10 10 L ${endPoint.x} ${endPoint.y}`);
    }
  });

  it('centers the capsule on the curve and omits whitespace-only labels', () => {
    const svg = exportSvg([{ ...arrow, label }]);
    expect(svg).toContain('<rect x="6" y="28" width="48" height="24" rx="12" fill="#eff6ff"');
    expect(svg).toContain('<text x="30" y="40" text-anchor="middle"');
    expect(exportSvg([{ ...arrow, label: { ...label, text: ' \n' } }])).not.toContain('<text');
  });
});
