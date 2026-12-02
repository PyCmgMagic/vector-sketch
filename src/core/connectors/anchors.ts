import type {
  AnchorPoint,
  AnchorSide,
  CanvasElement,
  ConnectableShapeElement,
  Point,
} from '../model/types';
import { documentWaveHeight, parallelogramSkew } from '../geometry/shapes';

const sides: readonly AnchorSide[] = ['top', 'right', 'bottom', 'left'];
const normals: Record<AnchorSide, Point> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

export function isConnectableShape(el: CanvasElement): el is ConnectableShapeElement {
  return el.type === 'rect' || el.type === 'ellipse' || el.type === 'diamond'
    || el.type === 'cylinder' || el.type === 'parallelogram' || el.type === 'document' || el.type === 'frame';
}

export function getAnchorNormal(side: AnchorSide, rotation: number): Point {
  const [cos, sin] = rotationComponents(rotation);
  const normal = normals[side];
  return { x: normal.x * cos - normal.y * sin, y: normal.x * sin + normal.y * cos };
}

function rotationComponents(degrees: number): [number, number] {
  const radians = (degrees % 360) * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  // Exact quarter turns keep coincident anchors selectable at zero tolerance.
  return degrees % 90 === 0 ? [Math.round(cos), Math.round(sin)] : [cos, sin];
}

function anchorPosition(
  shape: ConnectableShapeElement, side: AnchorSide, cos: number, sin: number,
): Point {
  let dx = normals[side].x * shape.width / 2;
  let dy = normals[side].y * shape.height / 2;
  if (shape.type === 'parallelogram') {
    const inset = parallelogramSkew(shape.width, shape.skewRatio) / 2;
    dx += side === 'left' || side === 'top' ? inset : -inset;
  }
  if (shape.type === 'document' && side === 'bottom') dy -= documentWaveHeight(shape.height);
  return {
    x: shape.x + shape.width / 2 + dx * cos - dy * sin,
    y: shape.y + shape.height / 2 + dx * sin + dy * cos,
  };
}

export function getShapeAnchors(shape: ConnectableShapeElement): AnchorPoint[] {
  const [cos, sin] = rotationComponents(shape.rotation);
  return sides.map(side => ({
    elementId: shape.id, side, ...anchorPosition(shape, side, cos, sin),
  }));
}

export function getAnchorWorldPoint(shape: ConnectableShapeElement, side: AnchorSide): Point {
  return anchorPosition(shape, side, ...rotationComponents(shape.rotation));
}

export function findNearestAnchor(
  point: Point, elements: CanvasElement[], threshold: number, excludeIds: string[] = [],
): AnchorPoint | null {
  const excluded = new Set(excludeIds);
  let nearest: AnchorPoint | null = null;
  let bestDistance = threshold;
  // When anchors coincide, prefer the shape drawn on top.
  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i];
    if (!el.visible || excluded.has(el.id) || !isConnectableShape(el)) continue;
    for (const anchor of getShapeAnchors(el)) {
      const distance = Math.hypot(point.x - anchor.x, point.y - anchor.y);
      if (distance <= bestDistance && (nearest === null || distance < bestDistance)) {
        nearest = anchor;
        bestDistance = distance;
      }
    }
  }
  return nearest;
}
