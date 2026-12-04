import type { Point, ViewportState } from '../model/types';
import { screenToWorld } from './bounds';

const MIN_ZOOM = 0.1;
const MAX_ZOOM = 5;
const MIN_PINCH_DISTANCE = 2;
const finitePoint = ({ x, y }: Point) => Number.isFinite(x) && Number.isFinite(y);
const clampZoom = (zoom: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export interface WheelInput {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}

/** Wheel values arrive as pixels, lines, or pages depending on the device. */
export function normalizedWheelDelta(input: WheelInput, viewportHeight: number): Point {
  const unit = input.deltaMode === 1 ? 16 : input.deltaMode === 2 ? Math.max(1, viewportHeight) : 1;
  return { x: input.deltaX * unit, y: input.deltaY * unit };
}

/** Return the same object for a no-op, including outward zoom at a limit. */
export function viewportAfterWheel(viewport: ViewportState, input: WheelInput,
  focalScreen: Point, viewportHeight: number): ViewportState {
  const delta = normalizedWheelDelta(input, viewportHeight);
  if (!finitePoint(delta) || !finitePoint(focalScreen) || (!delta.x && !delta.y)) return viewport;
  if (input.ctrlKey || input.metaKey) {
    if (!delta.y) return viewport;
    const zoom = clampZoom(viewport.zoom * Math.exp(-Math.max(-500, Math.min(500, delta.y)) * 0.002));
    if (zoom === viewport.zoom) return viewport;
    const world = screenToWorld(focalScreen, viewport);
    return { zoom, panX: focalScreen.x - world.x * zoom, panY: focalScreen.y - world.y * zoom };
  }
  const dx = input.shiftKey ? delta.y || delta.x : delta.x;
  const dy = input.shiftKey ? 0 : delta.y;
  return { ...viewport, panX: viewport.panX - dx, panY: viewport.panY - dy };
}

export interface PinchAnchor {
  viewport: ViewportState;
  world: Point;
  distance: number;
}

/** Pinch always starts from a deliberate two-point span, never a zero divisor. */
export function createPinchAnchor(viewport: ViewportState, first: Point, second: Point): PinchAnchor | null {
  if (!finitePoint(first) || !finitePoint(second)) return null;
  const distance = Math.hypot(second.x - first.x, second.y - first.y);
  if (distance < MIN_PINCH_DISTANCE) return null;
  return { viewport: { ...viewport }, world: screenToWorld(midpoint(first, second), viewport), distance };
}

/** The original world anchor follows the finger midpoint exactly in screen pixels. */
export function viewportAfterPinch(anchor: PinchAnchor, first: Point, second: Point): ViewportState {
  if (!finitePoint(first) || !finitePoint(second)) return anchor.viewport;
  const center = midpoint(first, second);
  const distance = Math.hypot(second.x - first.x, second.y - first.y);
  const zoom = clampZoom(anchor.viewport.zoom * distance / anchor.distance);
  return { zoom, panX: center.x - anchor.world.x * zoom, panY: center.y - anchor.world.y * zoom };
}
