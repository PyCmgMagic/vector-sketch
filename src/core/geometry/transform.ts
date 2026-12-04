import type { Bounds, Point, ResizeHandle } from '../model/types';
import { rotatePoint } from './bounds';

const zero = { x: 0, y: 0 };

// Handle coordinates relative to the center, in units of half the element size.
const handleDirections: Record<ResizeHandle, Point> = {
  nw: { x: -1, y: -1 },
  n:  { x: 0,  y: -1 },
  ne: { x: 1,  y: -1 },
  e:  { x: 1,  y: 0 },
  se: { x: 1,  y: 1 },
  s:  { x: 0,  y: 1 },
  sw: { x: -1, y: 1 },
  w:  { x: -1, y: 0 },
};

export function computeResizedElement(
  origin: Bounds & { rotation: number },
  handle: ResizeHandle,
  worldDelta: Point,
  options: { keepAspect?: boolean; minSize?: number; fromCenter?: boolean } = {},
): Bounds {
  const direction = handleDirections[handle];
  const delta = rotatePoint(worldDelta, zero, -origin.rotation);
  // A handle moves only half the size change when the center is fixed.
  const changeMultiplier = options.fromCenter ? 2 : 1;
  const minSize = Math.max(0, options.minSize ?? 12);
  let { width, height } = origin;

  if (options.keepAspect && width > 0 && height > 0) {
    // Project the drag onto the path the constrained handle can actually follow.
    const spanX = direction.x * width;
    const spanY = direction.y * height;
    const scaleDelta = changeMultiplier * (delta.x * spanX + delta.y * spanY) / (spanX * spanX + spanY * spanY);
    const scale = Math.max(1 + scaleDelta, minSize / width, minSize / height);
    width = Math.max(minSize, width * scale);
    height = Math.max(minSize, height * scale);
  } else {
    if (direction.x !== 0) width = Math.max(minSize, width + direction.x * delta.x * changeMultiplier);
    if (direction.y !== 0) height = Math.max(minSize, height + direction.y * delta.y * changeMultiplier);
  }

  // The fixed anchor is center - R(direction * halfSize). Its two positions
  // coincide when the center moves by R(direction * changeInHalfSize).
  const halfWidthChange = (width - origin.width) / 2;
  const halfHeightChange = (height - origin.height) / 2;
  const centerDelta = options.fromCenter ? zero : rotatePoint(
    { x: direction.x * halfWidthChange, y: direction.y * halfHeightChange },
    zero,
    origin.rotation,
  );
  return {
    x: origin.x + centerDelta.x - halfWidthChange,
    y: origin.y + centerDelta.y - halfHeightChange,
    width,
    height,
  };
}

export function computeRotationAngle(
  center: Point,
  pointerWorld: Point,
  options: { snapDeg?: number } = {},
): number {
  const dx = pointerWorld.x - center.x;
  const dy = pointerWorld.y - center.y;
  if (dx === 0 && dy === 0) return 0;

  const angle = (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360;
  const step = options.snapDeg;
  return step !== undefined && Number.isFinite(step) && step > 0
    ? (Math.round(angle / step) * step) % 360
    : angle;
}

export function scaleFreehandPoints(
  points: Point[],
  oldWidth: number,
  oldHeight: number,
  newWidth: number,
  newHeight: number,
): Point[] {
  const scaleX = oldWidth === 0 ? 0 : newWidth / oldWidth;
  const scaleY = oldHeight === 0 ? 0 : newHeight / oldHeight;
  return points.map(({ x, y }) => ({ x: x * scaleX, y: y * scaleY }));
}
