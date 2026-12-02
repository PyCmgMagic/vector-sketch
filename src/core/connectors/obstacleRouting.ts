import type { RouteRegion } from './routeRegion';
import type { Bounds, Point } from '../model/types';

export interface Port { point: Point; stub: Point }
export interface Obstacle { id: string; left: number; top: number; right: number; bottom: number; margin: number }

export function obstacleBox(id: string, bounds: Bounds, margin: number): Obstacle {
  return { id, margin, left: bounds.x - margin, right: bounds.x + bounds.width + margin,
    top: bounds.y - margin, bottom: bounds.y + bounds.height + margin };
}

function contains(box: Obstacle, p: Point) {
  return box.left < p.x && p.x < box.right && box.top < p.y && p.y < box.bottom;
}

// Close ports need a narrower clearance. A port inside the physical shape
// (e.g. a deliberately overlapping node) has no exterior path out of that box.
function clearanceAtPorts(box: Obstacle, a: Point, b: Point): Obstacle | null {
  if (!contains(box, a) && !contains(box, b)) return box;
  const distanceToShape = (p: Point) => Math.max(
    box.left + box.margin - p.x, p.x - (box.right - box.margin),
    box.top + box.margin - p.y, p.y - (box.bottom - box.margin));
  const available = Math.min(distanceToShape(a), distanceToShape(b));
  if (available < 0) return null;
  const inset = box.margin - available / 2;
  return { ...box, left: box.left + inset, right: box.right - inset,
    top: box.top + inset, bottom: box.bottom - inset };
}

// Traveling along a padded box edge is legal, crossing its interior is not.
export function segmentCrossesObstacle(box: Obstacle, a: Point, b: Point) {
  if (a.x === b.x) return box.left < a.x && a.x < box.right
    && Math.max(a.y, b.y) > box.top && Math.min(a.y, b.y) < box.bottom;
  return box.top < a.y && a.y < box.bottom
    && Math.max(a.x, b.x) > box.left && Math.min(a.x, b.x) < box.right;
}

function blocksPath(box: Obstacle, path: Point[]) {
  return path.some((p, i) => i > 0 && segmentCrossesObstacle(box, path[i - 1], p));
}

export function compactOrthogonalPath(points: Point[]) {
  const result: Point[] = [];
  for (const p of points) {
    const b = result.at(-1);
    if (b && p.x === b.x && p.y === b.y) continue;
    const a = result.at(-2);
    if (a && b && ((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y))) result.pop();
    result.push(p);
  }
  return result;
}

function exitPoint(port: Port, owner: Obstacle | undefined, obstacles: Obstacle[], visited?: RouteRegion): Point {
  const { point, stub } = port;
  const axis = stub.x !== point.x ? 'x' : 'y';
  const direction = Math.sign(stub[axis] - point[axis]);
  if (!direction) return point;
  const near = axis === 'x' ? 'left' : 'top';
  const far = axis === 'x' ? 'right' : 'bottom';
  // A rotated port can start inside its own axis-aligned envelope.
  let distance = Math.abs(stub[axis] - point[axis]);
  if (owner) distance = Math.max(distance, direction * (owner[direction > 0 ? far : near] - point[axis]));
  const exit = { ...point, [axis]: point[axis] + distance * direction };
  visited?.include([point, exit]);
  for (const obstacle of obstacles) {
    if (segmentCrossesObstacle(obstacle, point, exit)) {
      const edge = obstacle[direction > 0 ? near : far];
      if (direction * (edge - point[axis]) >= 0) exit[axis] = edge;
    }
  }
  return exit;
}

interface Step { x: number; y: number; axis: number; cost: number; rank: number; parent?: Step }

// A min-heap keeps grid exploration local even in diagrams with many distinct coordinates.
function precedes(a: Step, b: Step) {
  return a.rank < b.rank || (a.rank === b.rank && (a.y < b.y || (a.y === b.y && a.x < b.x)));
}

function push(queue: Step[], next: Step) {
  let i = queue.length;
  queue.push(next);
  while (i > 0) {
    const parent = (i - 1) >>> 1;
    if (!precedes(next, queue[parent])) break;
    queue[i] = queue[parent];
    i = parent;
  }
  queue[i] = next;
}

function pop(queue: Step[]) {
  const first = queue[0];
  const last = queue.pop()!;
  if (queue.length) {
    let i = 0;
    while (2 * i + 1 < queue.length) {
      let child = 2 * i + 1;
      if (child + 1 < queue.length && precedes(queue[child + 1], queue[child])) child++;
      if (!precedes(queue[child], last)) break;
      queue[i] = queue[child];
      i = child;
    }
    queue[i] = last;
  }
  return first;
}

// Quantize only search costs. Pointer-up rounds document coordinates; microscopic
// differences between equal-length top/bottom detours must not flip the chosen side.
const costUnit = 10000;
const distance = (a: Point, b: Point) => Math.round((Math.abs(a.x - b.x) + Math.abs(a.y - b.y)) * costUnit);
const bendsBack = (a: Point, b: Point, c: Point) =>
  (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y) < 0;

function findChannel(start: Port, end: Port, boxes: Obstacle[]): Point[] | null {
  const a = start.stub, b = end.stub;
  const coordinates = (values: number[]) => [...new Set(values)].sort((u, v) => u - v);
  const xs = coordinates([a.x, b.x, ...boxes.flatMap(box => [box.left, box.right])]);
  const ys = coordinates([a.y, b.y, ...boxes.flatMap(box => [box.top, box.bottom])]);
  const startAxis = a.x !== start.point.x ? 0 : a.y !== start.point.y ? 1 : 2;
  const queue: Step[] = [{ x: xs.indexOf(a.x), y: ys.indexOf(a.y), axis: startAxis, cost: 0, rank: 0 }];
  const costs = new Map<number, number>();
  const key = (x: number, y: number, axis: number) => (y * xs.length + x) * 3 + axis;
  while (queue.length) {
    const step = pop(queue);
    if (step.cost > (costs.get(key(step.x, step.y, step.axis)) ?? Infinity)) continue;
    const point = { x: xs[step.x], y: ys[step.y] };
    if (point.x === b.x && point.y === b.y) {
      const path = [end.point];
      for (let tail: Step | undefined = step; tail; tail = tail.parent) {
        path.push({ x: xs[tail.x], y: ys[tail.y] });
      }
      path.push(start.point);
      return compactOrthogonalPath(path.reverse());
    }
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const x = step.x + dx, y = step.y + dy;
      if (x < 0 || x >= xs.length || y < 0 || y >= ys.length) continue;
      const next = { x: xs[x], y: ys[y] };
      if (!step.parent && bendsBack(start.point, a, next)) continue;
      if (next.x === b.x && next.y === b.y && bendsBack(point, b, end.point)) continue;
      const axis = dx === 0 ? 1 : 0;
      const cost = step.cost + distance(point, next) + (step.axis === 2 || step.axis === axis ? 0 : 12 * costUnit);
      const id = key(x, y, axis);
      if (cost >= (costs.get(id) ?? Infinity) || boxes.some(box => segmentCrossesObstacle(box, point, next))) continue;
      costs.set(id, cost);
      push(queue, { x, y, axis, cost, rank: cost + distance(next, b), parent: step });
    }
  }
  return null;
}

// Keep a single obstruction's detour beside the box so the arrow rejoins
// its original row/column as soon as it clears the node.
function localDetour(start: Port, end: Port, blocker: Obstacle, obstacles: Obstacle[], visited?: RouteRegion) {
  const a = start.stub, b = end.stub;
  const horizontal = start.point.y === end.point.y;
  const axis = horizontal ? 'x' : 'y', cross = horizontal ? 'y' : 'x';
  if (a[cross] !== b[cross] || a[axis] === b[axis]) return null;
  const forward = a[axis] < b[axis];
  const low = horizontal ? blocker.left : blocker.top, high = horizontal ? blocker.right : blocker.bottom;
  if (low < Math.min(a[axis], b[axis]) || high > Math.max(a[axis], b[axis])) return null;
  const near = forward ? low : high, far = forward ? high : low;
  const point = (along: number, across: number) => horizontal ? { x: along, y: across } : { x: across, y: along };
  const sides = horizontal ? [blocker.top, blocker.bottom] : [blocker.left, blocker.right];
  sides.sort((u, v) => Math.round(Math.abs(u - a[cross]) * costUnit) - Math.round(Math.abs(v - a[cross]) * costUnit));
  for (const side of sides) {
    const path = compactOrthogonalPath([start.point, a, point(near, a[cross]), point(near, side),
      point(far, side), point(far, b[cross]), b, end.point]);
    visited?.include(path);
    if (!obstacles.some(box => blocksPath(box, path))) return path;
  }
  return null;
}

function findDetour(preferred: Point[], start: Port, end: Port, boxes: Obstacle[],
  startId?: string, endId?: string, visited?: RouteRegion): Point[] | null {
  const external: Obstacle[] = [];
  for (const box of boxes) {
    if (box.id === startId || box.id === endId) continue;
    const usable = clearanceAtPorts(box, start.point, end.point);
    if (usable) external.push(usable);
  }
  const initial = external.filter(box => blocksPath(box, preferred));
  if (!initial.length) return preferred;
  const startBox = boxes.find(box => box.id === startId);
  const endBox = boxes.find(box => box.id === endId);
  const from = { point: start.point, stub: exitPoint(start, startBox, external, visited) };
  const to = { point: end.point, stub: exitPoint(end, endBox, external, visited) };
  if (preferred.length === 2 && initial.length === 1) {
    const path = localDetour(from, to, initial[0], external, visited);
    if (path) return path;
  }
  const active = new Set(initial);
  for (const box of [startBox, endBox]) {
    if (box && !contains(box, from.stub) && !contains(box, to.stub)) active.add(box);
  }
  // Expand the grid only when the new route encounters another obstacle.
  // Distant nodes never contribute rows or columns to this search.
  for (;;) {
    const path = findChannel(from, to, [...active]);
    if (!path) return null;
    visited?.include(path);
    const blockers = external.filter(box => !active.has(box) && blocksPath(box, path));
    if (!blockers.length) return path;
    for (const box of blockers) active.add(box);
  }
}

export function avoidObstacles(preferred: Point[], start: Port, end: Port, boxes: Obstacle[],
  startId?: string, endId?: string, visited?: RouteRegion): Point[] {
  visited?.include(preferred);
  const path = findDetour(preferred, start, end, boxes, startId, endId, visited);
  if (path) return path;
  // Padded nodes can collectively seal a narrow gap which exists in the drawing.
  const outlines = boxes.map(box => ({ ...box, margin: 0,
    left: box.left + box.margin, right: box.right - box.margin,
    top: box.top + box.margin, bottom: box.bottom - box.margin }));
  return findDetour(preferred, start, end, outlines, startId, endId, visited) ?? preferred;
}
