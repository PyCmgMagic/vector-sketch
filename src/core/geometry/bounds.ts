import type { Bounds, CanvasElement, Point, ViewportState } from '../model/types';
import { computeConnectorBounds, computeConnectorPathPoints } from '../connectors/router';

export function roundCoord(value: number): number {
  return Math.round(value);
}

export function screenToWorld(point: Point, viewport: ViewportState): Point {
  return {
    x: (point.x - viewport.panX) / viewport.zoom,
    y: (point.y - viewport.panY) / viewport.zoom,
  };
}

export function worldToScreen(point: Point, viewport: ViewportState): Point {
  return {
    x: point.x * viewport.zoom + viewport.panX,
    y: point.y * viewport.zoom + viewport.panY,
  };
}

export function rotatePoint(point: Point, center: Point, angleDeg: number): Point {
  const radians = angleDeg * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const dx = point.x - center.x;
  const dy = point.y - center.y;
  return {
    x: center.x + (dx * cos - dy * sin),
    y: center.y + (dx * sin + dy * cos),
  };
}

export function getElementCenter(el: Bounds): Point {
  return { x: el.x + el.width / 2, y: el.y + el.height / 2 };
}

export function getElementAABB(el: CanvasElement): Bounds {
  const { x, y, width, height } = el;
  if (el.type === 'line' || el.type === 'arrow') {
    if (el.routeMode === 'curved') {
      if (el.startBinding || el.endBinding) return { x, y, width, height };
      return computeConnectorBounds(computeConnectorPathPoints(el, []), 'curved');
    }
    const ends = normalizeRectBounds(el.startPoint, el.endPoint);
    // A routed connector can extend beyond both world-space endpoints.
    if (el.routeMode === 'orthogonal'
      && x <= ends.x && y <= ends.y
      && x + width >= ends.x + ends.width && y + height >= ends.y + ends.height) {
      return { x, y, width, height };
    }
    return ends;
  }

  if (el.rotation === 0) return { x, y, width, height };
  const center = getElementCenter(el);
  const corners = [
    { x, y }, { x: x + width, y },
    { x, y: y + height }, { x: x + width, y: y + height },
  ].map(corner => rotatePoint(corner, center, el.rotation));
  const xs = corners.map(corner => corner.x);
  const ys = corners.map(corner => corner.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return { x: left, y: top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
}

export function getUnionBounds(elements: CanvasElement[]): Bounds | null {
  if (elements.length === 0) return null;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const element of elements) {
    const bounds = getElementAABB(element);
    left = Math.min(left, bounds.x);
    top = Math.min(top, bounds.y);
    right = Math.max(right, bounds.x + bounds.width);
    bottom = Math.max(bottom, bounds.y + bounds.height);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export function boundsIntersect(a: Bounds, b: Bounds): boolean {
  return a.x <= b.x + b.width && b.x <= a.x + a.width
    && a.y <= b.y + b.height && b.y <= a.y + a.height;
}

export function normalizeRectBounds(
  start: Point,
  end: Point,
  options: { keepSquare?: boolean; fromCenter?: boolean } = {},
): Bounds {
  let width = Math.abs(end.x - start.x);
  let height = Math.abs(end.y - start.y);
  if (options.keepSquare) {
    width = Math.max(width, height);
    height = width;
  }
  if (options.fromCenter) {
    return { x: start.x - width, y: start.y - height, width: 2 * width, height: 2 * height };
  }
  return {
    x: end.x < start.x ? start.x - width : start.x,
    y: end.y < start.y ? start.y - height : start.y,
    width,
    height,
  };
}
