import { getAnchorWorldPoint, isConnectableShape } from '../connectors/anchors';
import { createElement } from '../model/factory';
import type { CanvasElement, ConnectableShapeElement, Point } from '../model/types';
import type { Flowchart, FlowNode } from './parse';

// Kahn layering places a join after its longest incoming branch. When a cycle
// has no available root, start it at the first undealt-with node in source order.
function nodeLevels({ nodes, edges }: Flowchart) {
  const entries = new Map(nodes.map(node => [node.id, {
    id: node.id, next: [] as string[], incoming: 0, level: 0, placed: false,
  }]));
  for (const { from, to } of edges) {
    entries.get(from)!.next.push(to);
    entries.get(to)!.incoming++;
  }
  const all = [...entries.values()];
  const queue = all.filter(node => node.incoming === 0);
  let firstUnplaced = 0;
  for (let index = 0; index < nodes.length; index++) {
    while (all[firstUnplaced]?.placed) firstUnplaced++;
    const current = queue[index] ?? all[firstUnplaced];
    if (!queue[index]) queue.push(current);
    current.placed = true;
    for (const id of current.next) {
      const next = entries.get(id)!;
      if (next.placed) continue;
      next.level = Math.max(next.level, current.level + 1);
      if (--next.incoming === 0) queue.push(next);
    }
  }
  return entries;
}

function makeNode(node: FlowNode): ConnectableShapeElement {
  const type = node.shape === 'database' ? 'cylinder' : node.shape === 'decision' ? 'diamond' : 'rect';
  const textWidth = Array.from(node.text).reduce((n, ch) => n + (ch.codePointAt(0)! > 127 ? 17 : 10), 0);
  const shape = createElement(type, {
    x: 0, y: 0, width: Math.max(144, textWidth * (type === 'diamond' ? 2 : 1) + 32),
    height: type === 'diamond' ? 96 : 72, cornerRadius: node.shape === 'rounded' ? 24 : 0,
    name: node.text || node.id, label: { text: node.text, fontFamily: 'sans', fontSize: 16, color: '#1e293b' },
  });
  if (!isConnectableShape(shape)) throw new Error('流程节点未能生成');
  return shape;
}

export function layoutFlowchart(graph: Flowchart, origin: Point): CanvasElement[] {
  const horizontal = graph.direction === 'LR';
  const levels = nodeLevels(graph);
  const shapes = new Map(graph.nodes.map(node => [node.id, makeNode(node)]));
  const rows: ConnectableShapeElement[][] = [];
  for (const [id, shape] of shapes) (rows[levels.get(id)!.level] ??= []).push(shape);
  const across = horizontal ? 'height' : 'width';
  const along = horizontal ? 'width' : 'height';
  const spans = rows.map(row => row.reduce((sum, el) => sum + el[across], (row.length - 1) * 56));
  const widest = spans.reduce((max, span) => Math.max(max, span), 0);
  let depth = 0;
  for (const [level, row] of rows.entries()) {
    let offset = (widest - spans[level]) / 2;
    let maxSize = 0;
    for (const node of row) {
      node.x = Math.round(origin.x + (horizontal ? depth : offset));
      node.y = Math.round(origin.y + (horizontal ? offset : depth));
      offset += node[across] + 56;
      maxSize = Math.max(maxSize, node[along]);
    }
    depth += maxSize + 96;
  }
  const links = graph.edges.map(edge => {
    const from = shapes.get(edge.from)!;
    const to = shapes.get(edge.to)!;
    const startSide = horizontal ? 'right' : 'bottom';
    const endSide = horizontal ? 'left' : 'top';
    const startPoint = getAnchorWorldPoint(from, startSide);
    const endPoint = getAnchorWorldPoint(to, endSide);
    return createElement('arrow', {
      x: Math.min(startPoint.x, endPoint.x), y: Math.min(startPoint.y, endPoint.y),
      name: edge.text || `${from.name} → ${to.name}`, startPoint, endPoint, routeMode: 'orthogonal',
      startBinding: { elementId: from.id, side: startSide }, endBinding: { elementId: to.id, side: endSide },
      ...(edge.text && { label: { text: edge.text, fontSize: 14, fontFamily: 'sans', color: '#334155' } }),
    });
  });
  return [...links, ...shapes.values()];
}
