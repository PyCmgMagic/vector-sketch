import { labelCapsuleSize } from '../geometry/labels';
import type { Bounds, ConnectorElement, Point } from '../model/types';
import type { Obstacle } from './obstacleRouting';

const GAP = 4;
const intersects = (a: Bounds, b: Bounds) => a.x < b.x + b.width + GAP && b.x < a.x + a.width + GAP
  && a.y < b.y + b.height + GAP && b.y < a.y + a.height + GAP;

export function automaticLabelCenters(routes: Map<string, Point[]>, edges: Map<string, ConnectorElement>,
  obstacles: Obstacle[], midpointOf: (points: Point[]) => Point, fixed: Bounds[] = []) {
  const centers = new Map<string, Point>();
  const occupied = [...fixed];
  const nodes = obstacles.map(b => ({ x: b.left + b.margin, y: b.top + b.margin,
    width: b.right - b.left - 2 * b.margin, height: b.bottom - b.top - 2 * b.margin }));
  // routes are already in stable lane order. Move a label only if another label occupies its midpoint.
  for (const [id, points] of routes) {
    const label = edges.get(id)?.label;
    if (!label?.text.trim()) continue;
    const size = labelCapsuleSize(label);
    const boxAt = (p: Point) => ({ x: p.x - size.width / 2, y: p.y - size.height / 2, ...size });
    const mid = midpointOf(points);
    let center = mid;
    if (occupied.some(box => intersects(boxAt(mid), box))) {
      const blockers = [...occupied, ...nodes];
      const options: Point[] = [];
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        const horizontal = a.y === b.y, axis = horizontal ? 'x' : 'y';
        const extent = horizontal ? 'width' : 'height', half = size[extent] / 2;
        const low = Math.min(a[axis], b[axis]), high = Math.max(a[axis], b[axis]);
        const positions = [Math.max(low, Math.min(high, mid[axis])), low, high];
        for (const box of blockers) positions.push(box[axis] - half - GAP, box[axis] + box[extent] + half + GAP);
        for (const value of positions) if (value >= low && value <= high) options.push({ ...a, [axis]: value });
      }
      // A very short run can have no free on-path positions. Its label can still
      // sit next to the line, as close to its original midpoint as the scene permits.
      const nearby = blockers.flatMap(box => [
        { x: mid.x, y: box.y - size.height / 2 - GAP },
        { x: mid.x, y: box.y + box.height + size.height / 2 + GAP },
      ]);
      const nearest = (candidates: Point[]) => candidates
        .filter(p => !blockers.some(box => intersects(boxAt(p), box)))
        .sort((a, b) => Math.hypot(a.x - mid.x, a.y - mid.y) - Math.hypot(b.x - mid.x, b.y - mid.y))[0];
      center = nearest(options) ?? nearest(nearby) ?? mid;
    }
    occupied.push(boxAt(center));
    centers.set(id, center);
  }
  return centers;
}

export function placeConnectorLabels(routes: Map<string, Point[]>, edges: Map<string, ConnectorElement>,
  obstacles: Obstacle[], midpointOf: (points: Point[]) => Point, fixed: Bounds[] = [],
  baseline = automaticLabelCenters(routes, edges, obstacles, midpointOf)) {
  // Freeze a manual label against the same automatic baseline while it is
  // dragged. Feeding its shifted position back into that baseline causes jumps.
  const manual = new Map<string, Point>();
  const occupied = [...fixed];
  for (const [id, center] of baseline) {
    const edge = edges.get(id)!;
    const offset = edge.labelOffset;
    if (!offset || (!offset.x && !offset.y)) continue;
    const position = { x: center.x + offset.x, y: center.y + offset.y };
    const size = labelCapsuleSize(edge.label!);
    manual.set(id, position);
    occupied.push({ x: position.x - size.width / 2, y: position.y - size.height / 2, ...size });
  }
  if (!occupied.length) return baseline;
  const automatic = new Map([...routes].filter(([id]) => !manual.has(id)));
  const centers = automaticLabelCenters(automatic, edges, obstacles, midpointOf, occupied);
  for (const [id, position] of manual) centers.set(id, position);
  return centers;
}
