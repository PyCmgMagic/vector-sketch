import type { RouteRegion } from './routeRegion';
import type { ConnectorElement, Point } from '../model/types';
import { avoidObstacles, compactOrthogonalPath, segmentCrossesObstacle, type Obstacle, type Port } from './obstacleRouting';

const CLEARANCE = 8;
// Maximum document stroke is 16 on either side of a shared corridor.
export const MAX_LANE_SPACING = CLEARANCE + 16;
const EPSILON = 0.0001;

export interface LaneInput {
  edge: ConnectorElement;
  points: Point[];
  start: Port;
  end: Port;
}

interface Segment {
  index: number;
  horizontal: boolean;
  fixed: number;
  low: number;
  high: number;
  width: number;
}

function segments(points: Point[], edge: ConnectorElement): Segment[] {
  return points.slice(1).flatMap((p, index) => {
    const a = points[index];
    const horizontal = a.y === p.y;
    const axis = horizontal ? 'x' : 'y';
    const direction = Math.sign(p[axis] - a[axis]);
    if (!direction) return [];
    // Several wires may share the same physical anchor. Reserve only the
    // visible trunk beyond a short port lead; the attachment itself stays fixed.
    const lead = Math.min(CLEARANCE, Math.abs(p[axis] - a[axis]) / 3);
    const from = a[axis] + (index === 0 && edge.startBinding ? lead * direction : 0);
    const to = p[axis] - (index === points.length - 2 && edge.endBinding ? lead * direction : 0);
    return [{ index, horizontal, fixed: horizontal ? p.y : p.x,
      low: Math.min(from, to), high: Math.max(from, to), width: edge.style.strokeWidth }];
  });
}

const overlap = (a: Segment, b: Segment) => Math.min(a.high, b.high) - Math.max(a.low, b.low);
const gap = (a: Segment, b: Segment) => CLEARANCE + (a.width + b.width) / 2;

class OccupiedLanes {
  private rows = new Map<number, Segment[]>();
  private columns = new Map<number, Segment[]>();

  add(segment: Segment) {
    const bins = segment.horizontal ? this.rows : this.columns;
    const key = Math.floor(segment.fixed / 32);
    const bin = bins.get(key);
    if (bin) bin.push(segment);
    else bins.set(key, [segment]);
  }

  conflicts(segment: Segment) {
    const bins = segment.horizontal ? this.rows : this.columns;
    const bucket = Math.floor(segment.fixed / 32);
    const found: Segment[] = [];
    // Maximum stroke width is 16, so all conflicting lanes lie within 24 units.
    for (let i = bucket - 1; i <= bucket + 1; i++) {
      for (const other of bins.get(i) ?? []) {
        if (Math.abs(segment.fixed - other.fixed) < gap(segment, other) - EPSILON
            && overlap(segment, other) > EPSILON) found.push(other);
      }
    }
    return found;
  }

  nextClear(segment: Segment, fixed: number, direction: number) {
    for (;;) {
      const conflicts = this.conflicts({ ...segment, fixed });
      if (!conflicts.length) return fixed;
      const edges = conflicts.map(other => other.fixed + direction * gap(segment, other));
      fixed = direction < 0 ? Math.min(...edges) : Math.max(...edges);
    }
  }

  collisions(points: Point[], edge: ConnectorElement) {
    return segments(points, edge).flatMap(segment => this.conflicts(segment)
      .map(other => ({ segment, other, length: overlap(segment, other) })))
      .sort((a, b) => b.length - a.length);
  }
}

function shiftSegment(points: Point[], run: Segment, fixed: number, edge: ConnectorElement) {
  const { index, horizontal } = run;
  const axis = horizontal ? 'x' : 'y', cross = horizontal ? 'y' : 'x';
  const a = points[index], b = points[index + 1];
  const lead = Math.sign(b[axis] - a[axis]) * Math.min(CLEARANCE, Math.abs(b[axis] - a[axis]) / 3);
  const middle: Point[] = [];
  let from = a, to = b;
  if (index === 0) {
    from = edge.startBinding ? { ...a, [axis]: a[axis] + lead } : a;
    middle.push(a, from);
  }
  if (index === points.length - 2 && edge.endBinding) to = { ...b, [axis]: b[axis] - lead };
  middle.push({ ...from, [cross]: fixed }, { ...to, [cross]: fixed });
  if (index === points.length - 2) middle.push(to, b);
  return compactOrthogonalPath([...points.slice(0, index), ...middle, ...points.slice(index + 2)]);
}

function clearsNodes(points: Point[], input: LaneInput, outlines: Obstacle[]) {
  return outlines.every(box => !points.some((p, i) => i > 0
    && !(i === 1 && box.id === input.edge.startBinding?.elementId)
    && !(i === points.length - 1 && box.id === input.edge.endBinding?.elementId)
    && segmentCrossesObstacle(box, points[i - 1], p)));
}

function reservation(segment: Segment, spacing: number): Obstacle {
  const { low, high, fixed } = segment;
  return segment.horizontal
    ? { id: '', left: low, right: high, top: fixed - spacing, bottom: fixed + spacing, margin: 0 }
    : { id: '', top: low, bottom: high, left: fixed - spacing, right: fixed + spacing, margin: 0 };
}

function allocate(input: LaneInput, occupied: OccupiedLanes, obstacles: Obstacle[], outlines: Obstacle[], visited?: RouteRegion) {
  const { edge } = input;
  let points = compactOrthogonalPath(input.points);
  let collisions = occupied.collisions(points, edge);
  if (!collisions.length) return input.points;
  const reservations = new Map<Segment, Obstacle>();
  // Prefer a small sideways move of the single shared trunk. Junctions follow
  // its new axis, while start/end fanouts keep the original anchor coordinates.
  while (collisions.length) {
    const before = collisions.reduce((sum, hit) => sum + hit.length, 0);
    let bestCost = before, best: Point[] | undefined;
    for (const { segment, other } of collisions) {
      const spacing = gap(segment, other);
      reservations.set(other, reservation(other, spacing));
      const offsets = [-1, 1].map(sign => occupied.nextClear(segment, other.fixed + sign * spacing, sign))
        .sort((a, b) => Math.abs(a - segment.fixed) - Math.abs(b - segment.fixed));
      // nextClear may have crossed intervening occupied lanes in either direction.
      if (visited) for (const fixed of offsets) visited.include([segment.horizontal
        ? { x: segment.low, y: fixed } : { x: fixed, y: segment.low }]);
      for (const fixed of offsets) {
        const next = shiftSegment(points, segment, fixed, edge);
        visited?.include(next);
        if (!clearsNodes(next, input, outlines)) continue;
        const cost = occupied.collisions(next, edge).reduce((sum, hit) => sum + hit.length, 0);
        if (cost === 0) return next;
        if (cost < bestCost - EPSILON) { bestCost = cost; best = next; }
      }
    }
    if (!best) break;
    points = best;
    collisions = occupied.collisions(points, edge);
  }
  // A neighboring node may close both adjacent lanes. Use the existing obstacle
  // router with the occupied trunks as narrow boxes to find a different channel.
  for (;;) {
    const next = avoidObstacles(points, input.start, input.end, [...obstacles, ...reservations.values()],
      edge.startBinding?.elementId, edge.endBinding?.elementId, visited);
    const hits = occupied.collisions(next, edge);
    if (!hits.length && clearsNodes(next, input, outlines)) return next;
    const size = reservations.size;
    for (const { segment, other } of hits) reservations.set(other, reservation(other, gap(segment, other)));
    if (size === reservations.size) return points;
  }
}

export class LaneAllocator {
  private occupied = new OccupiedLanes();
  private outlines: Obstacle[];
  private obstacles: Obstacle[];

  constructor(obstacles: Obstacle[]) {
    this.obstacles = obstacles;
    this.outlines = obstacles.map(b => ({ ...b, left: b.left + b.margin, right: b.right - b.margin,
      top: b.top + b.margin, bottom: b.bottom - b.margin, margin: 0 }));
  }

  route(input: LaneInput, visited?: RouteRegion) {
    return allocate(input, this.occupied, this.obstacles, this.outlines, visited);
  }

  reserve(edge: ConnectorElement, points: Point[]) {
    for (const run of segments(compactOrthogonalPath(points), edge)) this.occupied.add(run);
  }
}
