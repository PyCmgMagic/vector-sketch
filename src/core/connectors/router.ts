import { layoutRoutes, type RouteChanges, type RouteLayout } from './incrementalRoutes';
import type { RouteRegion } from './routeRegion';
import { automaticLabelCenters, placeConnectorLabels } from './labelPlacement';
import type {
  AnchorBinding,
  Bounds,
  CanvasElement,
  ConnectableShapeElement,
  ConnectorElement,
  Point,
  RouteMode,
} from '../model/types';
import { rotatedShapeBounds } from '../geometry/shapes';
import { labelCapsuleSize } from '../geometry/labels';
import { getAnchorNormal, getAnchorWorldPoint, isConnectableShape } from './anchors';
import { avoidObstacles, obstacleBox, type Obstacle } from './obstacleRouting';

const STUB = 24;

interface Endpoint {
  point: Point;
  stub: Point;
  normal?: Point;
}

function endpoint(saved: Point, binding: AnchorBinding | null, shape?: ConnectableShapeElement): Endpoint {
  if (!binding || !shape) {
    return { point: saved, stub: saved, normal: binding ? getAnchorNormal(binding.side, 0) : undefined };
  }

  const point = getAnchorWorldPoint(shape, binding.side);
  // Use the nearest world-axis normal so even obliquely rotated ports stay orthogonal.
  const normal = getAnchorNormal(binding.side, Math.round(shape.rotation / 90) * 90);
  return {
    point, stub: { x: point.x + normal.x * STUB, y: point.y + normal.y * STUB },
    normal: getAnchorNormal(binding.side, shape.rotation),
  };
}

function samePoint(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

function route(mode: RouteMode, start: Endpoint, end: Endpoint): Point[] {
  if (mode === 'straight') return [start.point, end.point];
  if (mode === 'curved') {
    const dx = end.point.x - start.point.x;
    const dy = end.point.y - start.point.y;
    const offset = Math.max(48, Math.min(180, Math.hypot(dx, dy) * 0.4));
    const direction = Math.abs(dx) >= Math.abs(dy)
      ? { x: dx < 0 ? -1 : 1, y: 0 } : { x: 0, y: dy < 0 ? -1 : 1 };
    const control = (p: Point, n: Point) => ({ x: p.x + offset * n.x, y: p.y + offset * n.y });
    return [start.point, control(start.point, start.normal ?? direction),
      control(end.point, end.normal ?? { x: -direction.x, y: -direction.y }), end.point];
  }
  const dx = end.point.x - start.point.x, dy = end.point.y - start.point.y;
  const follows = (port: Endpoint, direction: number) => {
    const x = port.stub.x - port.point.x, y = port.stub.y - port.point.y;
    return x * dy === y * dx && direction * (x * dx + y * dy) >= 0;
  };
  if ((dx || dy) && (!dx || !dy) && follows(start, 1) && follows(end, -1)) return [start.point, end.point];
  const a = start.stub;
  const b = end.stub;
  if (samePoint(start.point, end.point) && samePoint(a, b)) return [start.point];
  const viaX = (x: number): Point[] => [{ x, y: a.y }, { x, y: b.y }];
  const viaY = (y: number): Point[] => [{ x: a.x, y }, { x: b.x, y }];
  if (samePoint(a, start.point) && samePoint(b, end.point)) {
    // Both ports are free. Use a centered dogleg along the longer axis.
    if (a.x === b.x || a.y === b.y) return [a, b];
    const bends = Math.abs(a.x - b.x) >= Math.abs(a.y - b.y)
      ? viaX((a.x + b.x) / 2)
      : viaY((a.y + b.y) / 2);
    return [a, ...bends, b];
  }

  // Connect the two stubs with an elbow or a two-bend channel. Outer channels
  // also work for ports that face away from each other on the same axis.
  const channels = [
    [{ x: a.x, y: b.y }], [{ x: b.x, y: a.y }],
    viaX((a.x + b.x) / 2), viaY((a.y + b.y) / 2),
    viaX(Math.min(a.x, b.x) - STUB), viaX(Math.max(a.x, b.x) + STUB),
    viaY(Math.min(a.y, b.y) - STUB), viaY(Math.max(a.y, b.y) + STUB),
  ];
  let best: Point[] = [start.point, end.point];
  let bestLength = Infinity;
  let bestBends = Infinity;
  for (const channel of channels) {
    const points = [start.point, a, ...channel, b, end.point]
      .filter((p, i, all) => i === 0 || !samePoint(p, all[i - 1]));
    let length = 0;
    let bends = 0;
    for (let i = 1; i < points.length; i++) {
      const dx = points[i].x - points[i - 1].x;
      const dy = points[i].y - points[i - 1].y;
      length += Math.abs(dx) + Math.abs(dy);
      if (i < 2) continue;
      const dot = dx * (points[i - 1].x - points[i - 2].x)
        + dy * (points[i - 1].y - points[i - 2].y);
      if (dot < 0) {
        length = Infinity; // A U-turn would draw back over a port or another segment.
        break;
      }
      if (dot === 0) bends++;
    }
    if (Number.isFinite(length) && (length < bestLength || (length === bestLength && bends < bestBends))) {
      best = points;
      bestLength = length;
      bestBends = bends;
    }
  }
  return best;
}

type ElementLookup = CanvasElement[] | ReadonlyMap<string, CanvasElement>;

interface Scene {
  shapes: Map<string, ConnectableShapeElement>;
  obstacles: Obstacle[];
  orthogonal: Map<string, ConnectorElement>;
  connectors: Map<string, ConnectorElement>;
  layout?: RouteLayout;
  labels?: Map<string, Point>;
  labelBases?: Map<string, Point>;
  labelPaths?: WeakMap<ConnectorElement, SvgRoute>;
}

const scenes = new WeakMap<ElementLookup, Scene>();
const shapeObstacles = new WeakMap<ConnectableShapeElement, Obstacle>();

function routingScene(elements: ElementLookup): Scene {
  const cached = scenes.get(elements);
  if (cached) return cached;
  const shapes = new Map<string, ConnectableShapeElement>();
  const obstacles: Obstacle[] = [];
  const orthogonal = new Map<string, ConnectorElement>();
  const connectors = new Map<string, ConnectorElement>();
  for (const el of elements.values()) {
    if ((el.type === 'line' || el.type === 'arrow') && el.visible) connectors.set(el.id, el);
    if ((el.type === 'line' || el.type === 'arrow') && el.visible && el.routeMode === 'orthogonal') orthogonal.set(el.id, el);
    if (!isConnectableShape(el)) continue;
    shapes.set(el.id, el);
    // Frames enclose other nodes; their edges are intentionally traversable.
    if (el.visible && el.type !== 'frame') {
      let obstacle = shapeObstacles.get(el);
      if (!obstacle) {
        obstacle = obstacleBox(el.id, rotatedShapeBounds(el), 10 + el.style.strokeWidth / 2);
        shapeObstacles.set(el, obstacle);
      }
      obstacles.push(obstacle);
    }
  }
  const scene = { shapes, obstacles, orthogonal, connectors };
  scenes.set(elements, scene);
  return scene;
}

const appearanceSources = new WeakMap<ConnectorElement, ConnectorElement>();
const paintedScenes = new WeakSet<ElementLookup>();

// A color-only projection has identical topology, sizes and label metrics.
// Give the projected artwork the same geometry as the editable document.
export function shareConnectorGeometry(source: CanvasElement[], painted: CanvasElement[]) {
  scenes.set(painted, routingScene(source));
  paintedScenes.add(painted);
  for (const [i, el] of painted.entries()) {
    const original = source[i];
    if ((el.type === 'line' || el.type === 'arrow') && (original.type === 'line' || original.type === 'arrow')) {
      appearanceSources.set(el, appearanceSources.get(original) ?? original);
    }
  }
}

function routedPoints(connector: ConnectorElement, start: Endpoint, end: Endpoint, scene: Scene, visited?: RouteRegion) {
  const preferred = route(connector.routeMode, start, end);
  return connector.routeMode === 'orthogonal'
    ? avoidObstacles(preferred, start, end, scene.obstacles, connector.startBinding?.elementId, connector.endBinding?.elementId, visited)
    : preferred;
}

function ports(connector: ConnectorElement, scene: Scene) {
  const { startBinding, endBinding } = connector;
  const start = endpoint(connector.startPoint, startBinding, startBinding ? scene.shapes.get(startBinding.elementId) : undefined);
  const end = endpoint(connector.endPoint, endBinding, endBinding ? scene.shapes.get(endBinding.elementId) : undefined);
  return { start, end };
}

function laneRoutes(scene: Scene, changes?: RouteChanges) {
  scene.layout ??= layoutRoutes(scene.orthogonal, scene.obstacles, (edge, visited) => {
    const { start, end } = ports(edge, scene);
    return { edge, start, end, points: routedPoints(edge, start, end, scene, visited) };
  }, changes);
  return scene.layout.paths;
}

const independentRoutes = new WeakMap<ConnectorElement, {
  startShape?: ConnectableShapeElement; endShape?: ConnectableShapeElement; points: Point[];
}>();

// For a cubic the two interior points are its Bézier controls.
export function computeConnectorPathPoints(connector: ConnectorElement, elements: ElementLookup): Point[] {
  if (paintedScenes.has(elements)) connector = appearanceSources.get(connector) ?? connector;
  const scene = routingScene(elements);
  if (scene.orthogonal.get(connector.id) === connector) return laneRoutes(scene).get(connector.id)!;
  const startShape = connector.startBinding ? scene.shapes.get(connector.startBinding.elementId) : undefined;
  const endShape = connector.endBinding ? scene.shapes.get(connector.endBinding.elementId) : undefined;
  const cached = independentRoutes.get(connector);
  if (connector.routeMode !== 'orthogonal' && cached && cached.startShape === startShape && cached.endShape === endShape) {
    return cached.points;
  }
  const { start, end } = ports(connector, scene);
  const points = routedPoints(connector, start, end, scene);
  if (connector.routeMode !== 'orthogonal') independentRoutes.set(connector, { startShape, endShape, points });
  return points;
}

function cubicPoint([p0, p1, p2, p3]: Point[], t: number): Point {
  const u = 1 - t;
  const axis = (k: keyof Point) =>
    u ** 3 * p0[k] + 3 * u ** 2 * t * p1[k] + 3 * u * t ** 2 * p2[k] + t ** 3 * p3[k];
  return { x: axis('x'), y: axis('y') };
}

function quadraticRoots(a: number, b: number, c: number): number[] {
  if (a === 0) return b === 0 ? [] : [-c / b];
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return [];
  if (discriminant === 0) return [-b / (2 * a)];
  // Avoid subtracting nearly equal numbers for almost-linear derivatives.
  const q = -0.5 * (b + (b < 0 ? -1 : 1) * Math.sqrt(discriminant));
  return [q / a, c / q];
}

function polylineMidpoint(points: Point[]): Point {
  const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y));
  let remaining = lengths.reduce((total, n) => total + n, 0) / 2;
  for (const [i, length] of lengths.entries()) {
    if (length > 0 && remaining <= length) {
      const ratio = remaining / length;
      return {
        x: points[i].x + (points[i + 1].x - points[i].x) * ratio,
        y: points[i].y + (points[i + 1].y - points[i].y) * ratio,
      };
    }
    remaining -= length;
  }
  return { ...points[0] };
}

interface SvgRoute { d: string; midpoint: Point }
const svgRoutes = new WeakMap<Point[], SvgRoute>();

function manualLabelBounds(scene: Scene, elements: ElementLookup): Bounds[] {
  const boxes: Bounds[] = [];
  for (const edge of scene.connectors.values()) {
    if (edge.routeMode === 'orthogonal' || !edge.label?.text.trim()
      || !edge.labelOffset || (!edge.labelOffset.x && !edge.labelOffset.y)) continue;
    const points = computeConnectorPathPoints(edge, elements);
    const { midpoint } = connectorPathFromPoints(edge.routeMode, points);
    const size = labelCapsuleSize(edge.label);
    boxes.push({ x: midpoint.x + edge.labelOffset.x - size.width / 2,
      y: midpoint.y + edge.labelOffset.y - size.height / 2, ...size });
  }
  return boxes;
}

function geometrySvgPath(connector: ConnectorElement, elements: ElementLookup): SvgRoute {
  const points = computeConnectorPathPoints(connector, elements);
  let path = svgRoutes.get(points);
  if (!path) {
    path = connectorPathFromPoints(connector.routeMode, points);
    svgRoutes.set(points, path);
  }
  return path;
}

// Manual displacement is measured from the all-automatic scene, so editing a
// second label cannot feed its neighbors' manual positions back into its base.
export function computeConnectorLabelBase(connector: ConnectorElement, elements: ElementLookup): Point {
  if (paintedScenes.has(elements)) connector = appearanceSources.get(connector) ?? connector;
  const scene = routingScene(elements);
  if (connector.label?.text.trim() && scene.orthogonal.get(connector.id) === connector) {
    scene.labelBases ??= automaticLabelCenters(laneRoutes(scene), scene.orthogonal, scene.obstacles, polylineMidpoint);
    return scene.labelBases.get(connector.id)!;
  }
  return geometrySvgPath(connector, elements).midpoint;
}

export function computeConnectorSvgPath(connector: ConnectorElement, elements: ElementLookup): SvgRoute {
  if (paintedScenes.has(elements)) connector = appearanceSources.get(connector) ?? connector;
  const path = geometrySvgPath(connector, elements);
  const scene = routingScene(elements);
  const positioned = scene.labelPaths?.get(connector);
  if (positioned) return positioned;
  let center = path.midpoint;
  if (connector.label?.text.trim() && scene.orthogonal.get(connector.id) === connector) {
    scene.labelBases ??= automaticLabelCenters(laneRoutes(scene), scene.orthogonal, scene.obstacles, polylineMidpoint);
    scene.labels ??= placeConnectorLabels(laneRoutes(scene), scene.orthogonal, scene.obstacles,
      polylineMidpoint, manualLabelBounds(scene, elements), scene.labelBases);
    center = scene.labels.get(connector.id)!;
  } else if (connector.label?.text.trim() && connector.labelOffset) {
    center = { x: center.x + connector.labelOffset.x, y: center.y + connector.labelOffset.y };
  }
  if (!samePoint(center, path.midpoint)) {
    const result = { ...path, midpoint: center };
    (scene.labelPaths ??= new WeakMap()).set(connector, result);
    return result;
  }
  return path;
}

export function connectorPathFromPoints(mode: RouteMode, points: Point[]): { d: string; midpoint: Point } {
  if (mode === 'curved') {
    const [p0, p1, p2, p3] = points;
    const d = `M ${p0.x} ${p0.y} C ${p1.x} ${p1.y} ${p2.x} ${p2.y} ${p3.x} ${p3.y}`;
    return { d, midpoint: cubicPoint(points, 0.5) };
  }
  const vertices = points.length === 1 ? [points[0], points[0]] : points;
  return { d: pointsToPolylineSvgPath(vertices), midpoint: polylineMidpoint(vertices) };
}

export function pointsToPolylineSvgPath(points: Point[]): string {
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
}

export function computeConnectorBounds(points: Point[], mode?: RouteMode): Bounds {
  if (points.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  if (mode === 'curved') {
    const [p0, p1, p2, p3] = points;
    const extrema = [p0, p3];
    for (const axis of ['x', 'y'] as const) {
      // Solve B'(t) / 3 = a*t² + b*t + c on the interior of the curve.
      const c = p1[axis] - p0[axis];
      const v = p2[axis] - p1[axis];
      const a = p3[axis] - p2[axis] - 2 * v + c;
      const b = 2 * (v - c);
      for (const t of quadraticRoots(a, b, c)) {
        if (t > 0 && t < 1) extrema.push(cubicPoint(points, t));
      }
    }
    return computeConnectorBounds(extrema);
  }
  let left = points[0].x;
  let right = left;
  let top = points[0].y;
  let bottom = top;
  for (const point of points) {
    left = Math.min(left, point.x);
    right = Math.max(right, point.x);
    top = Math.min(top, point.y);
    bottom = Math.max(bottom, point.y);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export function syncBoundConnectors(elements: CanvasElement[], changedIds?: Set<string>, previousElements?: CanvasElement[]): CanvasElement[] {
  const scene = routingScene(elements);
  const previousScene = previousElements && scenes.get(previousElements);
  if (previousScene?.layout && changedIds) {
    const obstacles = [...previousScene.obstacles.filter(box => changedIds.has(box.id)),
      ...scene.obstacles.filter(box => changedIds.has(box.id))];
    laneRoutes(scene, { previous: previousScene.layout, ids: changedIds, obstacles });
  }
  const { shapes } = scene;
  const currentIds = new Set(elements.map(el => el.id));
  const removed = changedIds && [...changedIds].some(id => !currentIds.has(id));
  const altersRoutes = (el: CanvasElement) => (isConnectableShape(el) && el.type !== 'frame')
    || ((el.type === 'line' || el.type === 'arrow') && el.routeMode === 'orthogonal');
  const affectsRouting = !changedIds || elements.some(el => changedIds.has(el.id) && altersRoutes(el))
    || (previousElements ? previousElements.some(el => changedIds.has(el.id) && altersRoutes(el)) : removed);
  let changed = false;
  const detachedIds = new Set<string>();
  const synced = elements.map(element => {
    if (element.type !== 'line' && element.type !== 'arrow') return element;
    const { startBinding, endBinding } = element;
    const startShape = startBinding ? shapes.get(startBinding.elementId) : undefined;
    const endShape = endBinding ? shapes.get(endBinding.elementId) : undefined;
    const detached = (startBinding && !startShape) || (endBinding && !endShape);
    if (detached) detachedIds.add(element.id);
    if (element.routeMode === 'orthogonal' && !detached && changedIds && !changedIds.has(element.id)
        && !(startBinding && changedIds.has(startBinding.elementId)) && !(endBinding && changedIds.has(endBinding.elementId))) {
      const oldPath = previousScene?.layout?.paths.get(element.id);
      if (oldPath && scene.layout?.paths.get(element.id) === oldPath) return element;
    }
    if (!detached && !changedIds?.has(element.id) && !(element.routeMode === 'orthogonal' && affectsRouting)) {
      if (!startBinding && !endBinding && element.routeMode !== 'curved') return element;
      if (changedIds && !(startShape && changedIds.has(startShape.id)) && !(endShape && changedIds.has(endShape.id))) {
        return element;
      }
    }

    const start = endpoint(element.startPoint, startShape ? startBinding : null, startShape);
    const end = endpoint(element.endPoint, endShape ? endBinding : null, endShape);
    const points = scene.orthogonal.has(element.id) ? laneRoutes(scene).get(element.id)!
      : routedPoints(element, start, end, scene);
    const bounds = computeConnectorBounds(points, element.routeMode);
    if (!detached && samePoint(element.startPoint, start.point) && samePoint(element.endPoint, end.point)
        && element.x === bounds.x && element.y === bounds.y
        && element.width === bounds.width && element.height === bounds.height) return element;

    changed = true;
    return {
      ...element, ...bounds,
      startPoint: start.point, endPoint: end.point,
      startBinding: startShape ? startBinding : null,
      endBinding: endShape ? endBinding : null,
    };
  });
  if (!changed) return elements;
  // A released shared anchor becomes a free endpoint and no longer needs a port lead.
  if (detachedIds.size) return syncBoundConnectors(synced, detachedIds, elements);
  // Synchronizing saved anchor points and bounds does not change routed geometry.
  // Consumers receive the finalized array, so give it access to the same layout.
  const orthogonal = new Map(scene.orthogonal);
  const connectors = new Map(scene.connectors);
  for (const el of synced) if ((el.type === 'arrow' || el.type === 'line') && orthogonal.has(el.id)) orthogonal.set(el.id, el);
  for (const el of synced) if ((el.type === 'arrow' || el.type === 'line') && connectors.has(el.id)) connectors.set(el.id, el);
  scenes.set(synced, { ...scene, orthogonal, connectors });
  return synced;
}
