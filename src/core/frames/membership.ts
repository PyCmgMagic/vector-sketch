import { getElementAABB, rotatePoint } from '../geometry/bounds';
import type { CanvasElement, FrameElement, Point } from '../model/types';

export function getFrameContentIds(elements: readonly CanvasElement[], frameId: string, includeFrame = true): string[] {
  if (!elements.some(element => element.id === frameId && element.type === 'frame')) return [];
  return elements.filter(element => (includeFrame && element.id === frameId) || element.frameId === frameId)
    .map(element => element.id);
}

// Membership is independent of visibility/locking. Callers decide whether an
// operation edits, copies or merely exports those objects.
export function expandFrameSelection(elements: readonly CanvasElement[], selectedIds: readonly string[]): string[] {
  const selected = new Set(selectedIds);
  const frames = new Set(elements.filter(element => selected.has(element.id) && element.type === 'frame').map(element => element.id));
  return elements.filter(element => selected.has(element.id) || (element.frameId != null && frames.has(element.frameId)))
    .map(element => element.id);
}

// A locked or hidden boundary cannot implicitly select its members for editing.
// Its members stay independent and can still be selected explicitly.
export function getEditableSelection(elements: readonly CanvasElement[], selectedIds: readonly string[]): CanvasElement[] {
  const selected = new Set(selectedIds);
  const editable = elements.filter(element => element.visible && !element.locked);
  const explicit = editable.filter(element => selected.has(element.id)).map(element => element.id);
  const expanded = new Set(expandFrameSelection(elements, explicit));
  return editable.filter(element => expanded.has(element.id));
}

export function elementInsideFrame(element: CanvasElement, frame: FrameElement): boolean {
  if (element.type === 'frame') return false;
  const box = getElementAABB(element);
  const center = { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 };
  return [box.x, box.x + box.width].every(x => [box.y, box.y + box.height].every(y => {
    const local = rotatePoint({ x, y }, center, -frame.rotation);
    return local.x >= frame.x - 1e-6 && local.x <= frame.x + frame.width + 1e-6
      && local.y >= frame.y - 1e-6 && local.y <= frame.y + frame.height + 1e-6;
  }));
}

export function translateElement(element: CanvasElement, delta: Point): CanvasElement {
  if (!delta.x && !delta.y) return element;
  const next = { ...element, x: element.x + delta.x, y: element.y + delta.y };
  if (next.type !== 'arrow' && next.type !== 'line') return next;
  return { ...next,
    startPoint: { x: next.startPoint.x + delta.x, y: next.startPoint.y + delta.y },
    endPoint: { x: next.endPoint.x + delta.x, y: next.endPoint.y + delta.y },
  };
}

// Only a translation carries members. Resizing/rotating a boundary changes its
// outline; an explicit full-content selection uses the normal group transform.
export function carryFrameTranslations(
  previous: readonly CanvasElement[], next: CanvasElement[], explicitlyChanged: ReadonlySet<string>,
): CanvasElement[] {
  const before = new Map(previous.map(element => [element.id, element]));
  const translations = new Map<string, Point>();
  for (const element of next) {
    if (element.type !== 'frame' || element.locked) continue;
    const origin = before.get(element.id);
    if (origin?.type === 'frame' && origin.width === element.width && origin.height === element.height
      && origin.rotation === element.rotation && (origin.x !== element.x || origin.y !== element.y)) {
      translations.set(element.id, { x: element.x - origin.x, y: element.y - origin.y });
    }
  }
  if (!translations.size) return next;
  return next.map(element => {
    const delta = element.frameId == null ? undefined : translations.get(element.frameId);
    return delta && !element.locked && !explicitlyChanged.has(element.id) ? translateElement(element, delta) : element;
  });
}

// Moving only a boundary backwards keeps all unrelated layers in their existing
// relative order and makes every member reachable through the normal canvas.
export function putFrameBehindMembers(elements: CanvasElement[], frameId: string): CanvasElement[] {
  const index = elements.findIndex(element => element.id === frameId && element.type === 'frame');
  const firstMember = elements.findIndex(element => element.frameId === frameId);
  if (index < 0 || firstMember < 0 || index < firstMember) return elements;
  const result = [...elements];
  const [frame] = result.splice(index, 1);
  result.splice(firstMember, 0, frame);
  return result;
}

export function normalizeFrameOrder(elements: CanvasElement[]): CanvasElement[] {
  const firstMembers = new Map<string, number>();
  elements.forEach((element, index) => {
    if (element.type !== 'frame' && element.frameId != null && !firstMembers.has(element.frameId)) firstMembers.set(element.frameId, index);
  });
  const moved = new Set<string>();
  const insertBefore = new Map<number, FrameElement[]>();
  elements.forEach((element, index) => {
    if (element.type !== 'frame') return;
    const memberIndex = firstMembers.get(element.id);
    if (memberIndex === undefined || memberIndex > index) return;
    moved.add(element.id);
    const frames = insertBefore.get(memberIndex) ?? [];
    frames.push(element);
    insertBefore.set(memberIndex, frames);
  });
  if (!moved.size) return elements;
  const result: CanvasElement[] = [];
  elements.forEach((element, index) => {
    const frames = insertBefore.get(index);
    if (frames) result.push(...frames);
    if (!moved.has(element.id)) result.push(element);
  });
  return result;
}
