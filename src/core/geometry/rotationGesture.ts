import type { Point } from '../model/types';
import { computeRotationAngle } from './transform';

const DEAD_ZONE_PX = 4;
const SNAP_DEGREES = 15;

export interface RotationGesture {
  readonly center: Readonly<Point>;
  readonly initialRotation: number;
  readonly lastPointerAngle: number | null;
  /** Unsnapped clockwise movement, including complete turns. */
  readonly rawDelta: number;
  /** Displayed absolute rotation. Normalize only when writing the element. */
  readonly angle: number;
  /** Displayed movement from the initial rotation, for a selection transform. */
  readonly delta: number;
}

function pointerAngle(center: Point, pointerWorld: Point, zoom: number): number | null {
  const dx = pointerWorld.x - center.x, dy = pointerWorld.y - center.y;
  const screenScale = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.hypot(dx, dy) * screenScale <= DEAD_ZONE_PX) return null;
  return computeRotationAngle(center, pointerWorld);
}

export function createRotationGesture(
  center: Point, pointerWorld: Point, initialRotation: number, zoom = 1,
): RotationGesture {
  return {
    center: { ...center }, initialRotation,
    lastPointerAngle: pointerAngle(center, pointerWorld, zoom),
    rawDelta: 0, angle: initialRotation, delta: 0,
  };
}

/** Pointer samples update only the raw angle; Shift is a reversible projection. */
export function updateRotationGesture(
  gesture: RotationGesture, pointerWorld: Point, options: { zoom?: number; snap?: boolean } = {},
): RotationGesture {
  const nextPointerAngle = pointerAngle(gesture.center, pointerWorld, options.zoom ?? 1);
  let { rawDelta, lastPointerAngle } = gesture;
  if (nextPointerAngle !== null) {
    if (lastPointerAngle !== null) {
      const difference = nextPointerAngle - lastPointerAngle;
      let movement = ((difference + 180) % 360 + 360) % 360 - 180;
      // At an exact half-turn, preserve the observed direction of the sample.
      if (movement === -180 && difference > 0) movement = 180;
      rawDelta += movement;
    }
    // Starting inside the dead zone establishes a baseline on the first valid
    // sample rather than rotating suddenly from an arbitrary twelve-o'clock.
    lastPointerAngle = nextPointerAngle;
  }
  const freeAngle = gesture.initialRotation + rawDelta;
  const angle = options.snap ? Math.round(freeAngle / SNAP_DEGREES) * SNAP_DEGREES : freeAngle;
  const delta = angle - gesture.initialRotation;
  if (rawDelta === gesture.rawDelta && lastPointerAngle === gesture.lastPointerAngle && angle === gesture.angle) return gesture;
  return { ...gesture, lastPointerAngle, rawDelta, angle, delta };
}
