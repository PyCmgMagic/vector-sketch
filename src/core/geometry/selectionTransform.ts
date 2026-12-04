import type { Bounds, CanvasElement, Point, ResizeHandle, ShapeLabel } from '../model/types';
import { getElementCenter, rotatePoint } from './bounds';
import { transformLabelOffset } from './labelOffset';

export type SelectionCorner = Extract<ResizeHandle, 'nw' | 'ne' | 'se' | 'sw'>;
export interface SelectionTransform {
  pivot: Point;
  scale?: number;
  rotation?: number;
}
export interface SelectionTransformOverlay {
  bounds: Bounds;
  rotation: number;
}

// A uniform transform is representable by every element, including shapes that
// are already rotated. Independent X/Y scaling would require unsupported skew.
export function resizeSelection(bounds: Bounds, handle: SelectionCorner, delta: Point, options: { fromCenter?: boolean } = {}) {
  const west = handle.includes('w');
  const north = handle.includes('n');
  const pivot = options.fromCenter
    ? { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }
    : { x: bounds.x + (west ? bounds.width : 0), y: bounds.y + (north ? bounds.height : 0) };
  const spanFactor = options.fromCenter ? 0.5 : 1;
  const span = { x: bounds.width * (west ? -1 : 1) * spanFactor, y: bounds.height * (north ? -1 : 1) * spanFactor };
  const lengthSquared = span.x ** 2 + span.y ** 2;
  const minimum = Math.min(1, 12 / Math.max(bounds.width, bounds.height));
  const scale = lengthSquared === 0 ? 1
    : Math.max(minimum, 1 + (delta.x * span.x + delta.y * span.y) / lengthSquared);
  return {
    transform: { pivot, scale } satisfies SelectionTransform,
    bounds: {
      x: pivot.x + (bounds.x - pivot.x) * scale,
      y: pivot.y + (bounds.y - pivot.y) * scale,
      width: bounds.width * scale,
      height: bounds.height * scale,
    },
  };
}

export function transformSelection(
  elements: readonly CanvasElement[], selectedIds: readonly string[], transform: SelectionTransform,
): CanvasElement[] {
  const { pivot, scale = 1, rotation = 0 } = transform;
  if (!Number.isFinite(scale) || scale <= 0 || !Number.isFinite(rotation)
    || !Number.isFinite(pivot.x) || !Number.isFinite(pivot.y) || (scale === 1 && rotation === 0)) return [...elements];
  const selected = new Set(selectedIds);
  const movable = new Set(elements.filter(el => selected.has(el.id) && el.visible && !el.locked).map(el => el.id));
  const mapPoint = (point: Point): Point => {
    const turned = rotatePoint(point, pivot, rotation);
    return { x: pivot.x + (turned.x - pivot.x) * scale, y: pivot.y + (turned.y - pivot.y) * scale };
  };
  const scaleLabel = (label: ShapeLabel): ShapeLabel => scale === 1 ? label : {
    ...label, fontSize: label.fontSize * scale, padding: (label.padding ?? 12) * scale,
    maxWidth: (label.maxWidth ?? 240) * scale,
  };
  return elements.map(element => {
    if (!movable.has(element.id)) return element;
    const label = 'label' in element && element.label ? { label: scaleLabel(element.label) } : {};
    if (element.type === 'line' || element.type === 'arrow') {
      // Internal bindings follow the transformed node; an external binding stays
      // attached to its stationary node. The store then resolves exact ports and
      // routes once for the complete scene, independent of element array order.
      const startPoint = element.startBinding && !movable.has(element.startBinding.elementId)
        ? element.startPoint : mapPoint(element.startPoint);
      const endPoint = element.endBinding && !movable.has(element.endBinding.elementId)
        ? element.endPoint : mapPoint(element.endPoint);
      return {
        ...element, ...label, startPoint, endPoint, rotation: 0,
        ...(element.labelOffset ? { labelOffset: transformLabelOffset(element.labelOffset, scale, scale, rotation) } : {}),
        x: Math.min(startPoint.x, endPoint.x), y: Math.min(startPoint.y, endPoint.y),
        width: Math.abs(endPoint.x - startPoint.x), height: Math.abs(endPoint.y - startPoint.y),
      };
    }
    const center = mapPoint(getElementCenter(element));
    const width = element.width * scale;
    const height = element.height * scale;
    const next = {
      ...element, ...label, width, height, x: center.x - width / 2, y: center.y - height / 2,
      rotation: ((element.rotation + rotation) % 360 + 360) % 360,
    };
    if (next.type === 'freehand') return { ...next, points: next.points.map(p => ({ x: p.x * scale, y: p.y * scale })) };
    if (next.type === 'text') return { ...next, fontSize: next.fontSize * scale };
    if (next.type === 'rect' || next.type === 'frame') return { ...next, cornerRadius: next.cornerRadius * scale };
    return next;
  });
}
