import type { Point } from '../model/types';

function squaredDistanceToSegment(point: Point, start: Point, end: Point): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const px = point.x - start.x;
  const py = point.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return px * px + py * py;

  const t = Math.max(0, Math.min(1, (px * dx + py * dy) / lengthSquared));
  return (px - t * dx) ** 2 + (py - t * dy) ** 2;
}

export function simplifyPointsRDP(points: Point[], epsilon = 1.5): Point[] {
  if (points.length <= 2) return points.slice();

  const threshold = Math.max(0, epsilon) ** 2;
  const last = points.length - 1;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[last] = 1;

  // An explicit stack handles long pointer traces without recursive calls.
  const pending: [number, number][] = [[0, last]];
  for (let range = pending.pop(); range; range = pending.pop()) {
    const [start, end] = range;
    let largestDistance = threshold;
    let split = start;
    for (let i = start + 1; i < end; i++) {
      const distance = squaredDistanceToSegment(points[i], points[start], points[end]);
      if (distance > largestDistance) {
        largestDistance = distance;
        split = i;
      }
    }
    if (split !== start) {
      keep[split] = 1;
      pending.push([start, split], [split, end]);
    }
  }
  return points.filter((_, i) => keep[i] === 1);
}

export function pointsToSmoothSvgPath(points: Point[]): string {
  if (points.length === 0) return '';
  const first = points[0];
  const last = points[points.length - 1];
  const commands = [`M ${first.x} ${first.y}`];
  for (let i = 1; i < points.length - 1; i++) {
    const control = points[i];
    const next = points[i + 1];
    const midX = (control.x + next.x) / 2;
    const midY = (control.y + next.y) / 2;
    commands.push(`Q ${control.x} ${control.y} ${midX} ${midY}`);
  }
  // For one sample the zero-length segment paints a dot with a round line cap.
  commands.push(`L ${last.x} ${last.y}`);
  return commands.join(' ');
}

export function normalizeFreehandPoints(worldPoints: Point[]): {
  x: number;
  y: number;
  width: number;
  height: number;
  points: Point[];
} {
  const points = simplifyPointsRDP(worldPoints);
  if (points.length === 0) return { x: 0, y: 0, width: 0, height: 0, points: [] };

  let { x: minX, y: minY } = points[0];
  let maxX = minX;
  let maxY = minY;
  for (const { x, y } of points) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
    points: points.map(({ x, y }) => ({ x: x - minX, y: y - minY })),
  };
}
