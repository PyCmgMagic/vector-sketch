import type {
  AnchorBinding,
  AnchorSide,
  Bounds,
  CanvasElement,
  ConnectableShapeElement,
  ConnectorElement,
  Point,
  RouteMode,
} from '../model/types';
import { getAnchorWorldPoint, isConnectableShape } from './anchors';

const STUB = 24;
const sides: AnchorSide[] = ['top', 'right', 'bottom', 'left'];
const normals: Record<AnchorSide, Point> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

interface Endpoint {
  point: Point;
  stub: Point;
}

function endpoint(saved: Point, binding: AnchorBinding | null, shape?: ConnectableShapeElement): Endpoint {
  if (!binding || !shape) return { point: saved, stub: saved };

  const point = getAnchorWorldPoint(shape, binding.side);
  // Use the nearest world-axis normal so even obliquely rotated ports stay orthogonal.
  const turns = (Math.round(shape.rotation / 90) % 4 + 4) % 4;
  const normal = normals[sides[(sides.indexOf(binding.side) + turns) % 4]];
  return { point, stub: { x: point.x + normal.x * STUB, y: point.y + normal.y * STUB } };
}

function samePoint(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

function route(mode: RouteMode, start: Endpoint, end: Endpoint): Point[] {
  if (mode === 'straight') return [start.point, end.point];
  const a = start.stub;
  const b = end.stub;
  if (samePoint(start.point, end.point) && samePoint(a, b)) return [start.point];
  const viaX = (x: number): Point[] => [{ x, y: a.y }, { x, y: b.y }];
  const viaY = (y: number): Point[] => [{ x: a.x, y }, { x: b.x, y }];
  if (samePoint(a, start.point) && samePoint(b, end.point)) {
    // Both ports are free. Use a centered dogleg along the longer axis.
    if (a.x === b.x || a.y === b.y) return [a, b];
    const bends = Math.abs(a.x - b.x) >= Math.abs(a.y - b.y)
      ? viaX((a.x + b.x) / 2)
      : viaY((a.y + b.y) / 2);
    return [a, ...bends, b];
  }

  // Connect the two stubs with an elbow or a two-bend channel. Outer channels
  // also work for ports that face away from each other on the same axis.
  const channels = [
    [{ x: a.x, y: b.y }], [{ x: b.x, y: a.y }],
    viaX((a.x + b.x) / 2), viaY((a.y + b.y) / 2),
    viaX(Math.min(a.x, b.x) - STUB), viaX(Math.max(a.x, b.x) + STUB),
    viaY(Math.min(a.y, b.y) - STUB), viaY(Math.max(a.y, b.y) + STUB),
  ];
  let best: Point[] = [];
  let bestLength = Infinity;
  let bestBends = Infinity;
  for (const channel of channels) {
    const points = [start.point, a, ...channel, b, end.point]
      .filter((p, i, all) => i === 0 || !samePoint(p, all[i - 1]));
    let length = 0;
    let bends = 0;
    for (let i = 1; i < points.length; i++) {
      const dx = points[i].x - points[i - 1].x;
      const dy = points[i].y - points[i - 1].y;
      length += Math.abs(dx) + Math.abs(dy);
      if (i < 2) continue;
      const dot = dx * (points[i - 1].x - points[i - 2].x)
        + dy * (points[i - 1].y - points[i - 2].y);
      if (dot < 0) {
        length = Infinity; // A U-turn would draw back over a port or another segment.
        break;
      }
      if (dot === 0) bends++;
    }
    if (Number.isFinite(length) && (length < bestLength || (length === bestLength && bends < bestBends))) {
      best = points;
      bestLength = length;
      bestBends = bends;
    }
  }
  return best;
}

export function computeConnectorPathPoints(connector: ConnectorElement, elements: CanvasElement[]): Point[] {
  function target(binding: AnchorBinding | null): ConnectableShapeElement | undefined {
    if (!binding) return undefined;
    const el = elements.find(element => element.id === binding.elementId);
    return el && isConnectableShape(el) ? el : undefined;
  }
  return route(
    connector.routeMode,
    endpoint(connector.startPoint, connector.startBinding, target(connector.startBinding)),
    endpoint(connector.endPoint, connector.endBinding, target(connector.endBinding)),
  );
}

export function pointsToPolylineSvgPath(points: Point[]): string {
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
}

export function computeConnectorBounds(points: Point[]): Bounds {
  if (points.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  let left = points[0].x;
  let right = left;
  let top = points[0].y;
  let bottom = top;
  for (const point of points) {
    left = Math.min(left, point.x);
    right = Math.max(right, point.x);
    top = Math.min(top, point.y);
    bottom = Math.max(bottom, point.y);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export function syncBoundConnectors(elements: CanvasElement[], changedIds?: Set<string>): CanvasElement[] {
  const shapes = new Map<string, ConnectableShapeElement>();
  for (const element of elements) {
    if (isConnectableShape(element)) shapes.set(element.id, element);
  }
  let changed = false;
  const synced = elements.map(element => {
    if (element.type !== 'line' && element.type !== 'arrow') return element;
    const { startBinding, endBinding } = element;
    const startShape = startBinding ? shapes.get(startBinding.elementId) : undefined;
    const endShape = endBinding ? shapes.get(endBinding.elementId) : undefined;
    const detached = (startBinding && !startShape) || (endBinding && !endShape);
    if (!detached && !changedIds?.has(element.id)) {
      if (!startBinding && !endBinding) return element;
      if (changedIds && !(startShape && changedIds.has(startShape.id)) && !(endShape && changedIds.has(endShape.id))) {
        return element;
      }
    }

    const start = endpoint(element.startPoint, startBinding, startShape);
    const end = endpoint(element.endPoint, endBinding, endShape);
    const bounds = computeConnectorBounds(route(element.routeMode, start, end));
    if (!detached && samePoint(element.startPoint, start.point) && samePoint(element.endPoint, end.point)
        && element.x === bounds.x && element.y === bounds.y
        && element.width === bounds.width && element.height === bounds.height) return element;

    changed = true;
    return {
      ...element, ...bounds,
      startPoint: start.point, endPoint: end.point,
      startBinding: startShape ? startBinding : null,
      endBinding: endShape ? endBinding : null,
    };
  });
  return changed ? synced : elements;
}
