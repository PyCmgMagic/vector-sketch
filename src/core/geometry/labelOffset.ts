import type { Point } from '../model/types';

// A label offset is a vector from the route's automatic label position. It has
// no world origin, so translation never changes it; scale/rotation do.
export function transformLabelOffset(offset: Point | undefined, scaleX = 1, scaleY = scaleX, rotation = 0): Point | undefined {
  if (!offset) return undefined;
  const radians = rotation * Math.PI / 180;
  const x = offset.x * scaleX, y = offset.y * scaleY;
  const cos = Math.cos(radians), sin = Math.sin(radians);
  return { x: x * cos - y * sin, y: x * sin + y * cos };
}
