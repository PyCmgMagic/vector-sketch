import { isConnectableShape } from '../connectors/anchors';
import { getElementCenter } from '../geometry/bounds';
import type { AnchorSide, CanvasElement, ConnectableShapeElement, Point } from '../model/types';

export type FlowNode = Exclude<ConnectableShapeElement, { type: 'frame' }>;

export function isFlowNode(element: CanvasElement): element is FlowNode {
  return isConnectableShape(element) && element.type !== 'frame';
}

const directions: Record<AnchorSide, Point> = {
  top: { x: 0, y: -1 }, right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 },
};

interface Candidate {
  id: string;
  connected: boolean;
  score: number;
  angle: number;
  distance: number;
  index: number;
}

function compare(a: Candidate, b: Candidate): number {
  return Number(b.connected) - Number(a.connected)
    || a.score - b.score || a.angle - b.angle || a.distance - b.distance || a.index - b.index;
}

/** Find a visible node in the requested world-space direction, without editing the scene. */
export function findDirectionalNode(
  elements: readonly CanvasElement[], sourceId: string, side: AnchorSide,
): string | null {
  const source = elements.find(element => element.id === sourceId);
  const direction = directions[side];
  if (!source || !source.visible || !isFlowNode(source) || !direction) return null;
  const center = getElementCenter(source);
  const neighbors = new Set<string>();
  for (const edge of elements) {
    if (!edge.visible || (edge.type !== 'line' && edge.type !== 'arrow')) continue;
    if (edge.startBinding?.elementId === sourceId && edge.endBinding) neighbors.add(edge.endBinding.elementId);
    if (edge.endBinding?.elementId === sourceId && edge.startBinding) neighbors.add(edge.startBinding.elementId);
  }
  let best: Candidate | null = null;
  for (const [index, element] of elements.entries()) {
    if (element.id === sourceId || !element.visible || !isFlowNode(element)) continue;
    const target = getElementCenter(element);
    const dx = target.x - center.x, dy = target.y - center.y;
    const forward = dx * direction.x + dy * direction.y;
    const distance = Math.hypot(dx, dy);
    if (forward <= 0 || !Number.isFinite(forward) || !Number.isFinite(distance)) continue;
    const sideways = Math.abs(dx * direction.y - dy * direction.x);
    const angle = Math.atan2(sideways, forward);
    // Direction matters, but a perfectly aligned far-away node should not beat
    // every nearby diagonal candidate. Actual bound neighbors take precedence.
    const score = distance * (1 + 4 * angle / Math.PI);
    const candidate: Candidate = { id: element.id, connected: neighbors.has(element.id), score, angle, distance, index };
    if (!best || compare(candidate, best) < 0) best = candidate;
  }
  return best?.id ?? null;
}
