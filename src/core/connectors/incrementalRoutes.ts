import type { ConnectorElement, Point } from '../model/types';
import { LaneAllocator, MAX_LANE_SPACING, type LaneInput } from './lanes';
import type { Obstacle } from './obstacleRouting';
import { RouteRegion } from './routeRegion';

interface Entry {
  points: Point[];
  visited: RouteRegion;
  occupied: RouteRegion;
  strokeWidth: number;
}

export interface RouteLayout {
  entries: Map<string, Entry>;
  paths: Map<string, Point[]>;
}

export interface RouteChanges {
  previous: RouteLayout;
  ids: Set<string>;
  obstacles: Obstacle[];
}

const samePath = (a: Point[], b: Point[]) => a.length === b.length
  && a.every((p, i) => p.x === b[i].x && p.y === b[i].y);

export function layoutRoutes(edges: Map<string, ConnectorElement>, obstacles: Obstacle[],
  makeInput: (edge: ConnectorElement, visited: RouteRegion) => LaneInput, changes?: RouteChanges): RouteLayout {
  const allocator = new LaneAllocator(obstacles);
  const entries = new Map<string, Entry>();
  const paths = new Map<string, Point[]>();
  const alteredLanes: { id: string; box: RouteRegion }[] = [];
  if (changes) for (const [id, old] of changes.previous.entries) {
    if (!edges.has(id)) alteredLanes.push({ id, box: old.occupied });
  }
  // The first ID owns a shared lane. Each changed path can influence only later
  // IDs whose search region overlaps its old or new occupied corridor.
  for (const id of [...edges.keys()].sort()) {
    const edge = edges.get(id)!;
    let entry = changes?.previous.entries.get(id);
    if (!entry || !changes || changes.ids.has(id)
        || [edge.startBinding, edge.endBinding].some(b => b && changes.ids.has(b.elementId))
        || changes.obstacles.some(box => entry!.visited.touches(box))
        || alteredLanes.some(lane => lane.id < id && entry!.visited.touches(lane.box, MAX_LANE_SPACING))) {
      const visited = new RouteRegion();
      const input = makeInput(edge, visited);
      const points = allocator.route(input, visited);
      const occupied = new RouteRegion();
      occupied.include(points);
      if (entry && samePath(entry.points, points) && entry.strokeWidth === edge.style.strokeWidth) {
        entry = { ...entry, visited };
      } else {
        if (entry) alteredLanes.push({ id, box: entry.occupied });
        alteredLanes.push({ id, box: occupied });
        entry = { points, occupied, visited, strokeWidth: edge.style.strokeWidth };
      }
    }
    entries.set(id, entry);
    paths.set(id, entry.points);
    allocator.reserve(edge, entry.points);
  }
  return { entries, paths };
}
