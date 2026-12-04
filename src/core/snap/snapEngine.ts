import type { Bounds, CanvasElement, Point, SnapGuide, SnapResult } from '../model/types';

export function snapToGrid(value: number, gridSize: number): number {
  if (!Number.isFinite(gridSize) || gridSize <= 0) return value;
  const snapped = Math.round(value / gridSize) * gridSize;
  return snapped === 0 ? 0 : snapped;
}

// Project the element's selection box onto the world axes.
function worldBounds(element: CanvasElement): Bounds {
  const angle = Math.abs(element.rotation % 180);
  if (angle === 0) return element;
  const radians = angle * Math.PI / 180;
  const cos = angle === 90 ? 0 : Math.abs(Math.cos(radians));
  const sin = Math.sin(radians);
  const width = cos * element.width + sin * element.height;
  const height = sin * element.width + cos * element.height;
  return {
    x: element.x + (element.width - width) / 2,
    y: element.y + (element.height - height) / 2,
    width,
    height,
  };
}

type FeatureFraction = 0 | 0.5 | 1;
export interface SnapAxisMemory {
  targetId: string;
  targetFraction: FeatureFraction;
  movingFraction: FeatureFraction;
}
export interface DragSnapMemory {
  x?: SnapAxisMemory;
  y?: SnapAxisMemory;
}
export type DragSnapResult = SnapResult & { memory?: DragSnapMemory };

interface LineMatch {
  correction: number;
  position: number;
  start: number;
  end: number;
  memory: SnapAxisMemory;
}

const fractions: readonly FeatureFraction[] = [0, 0.5, 1];
function featureLines(start: number, length: number): number[] {
  return [start, start + length / 2, start + length];
}

function nearestLine(
  movingLines: number[],
  targetLines: number[],
  spanStart: number,
  spanEnd: number,
  threshold: number,
  best: LineMatch | undefined,
  targetId: string,
): LineMatch | undefined {
  for (let targetIndex = 0; targetIndex < targetLines.length; targetIndex++) {
    const position = targetLines[targetIndex];
    for (let movingIndex = 0; movingIndex < movingLines.length; movingIndex++) {
      const moving = movingLines[movingIndex];
      const correction = position - moving;
      const distance = Math.abs(correction);
      if (distance > threshold) continue;
      if (!best || distance < Math.abs(best.correction)) {
        best = { correction, position, start: spanStart, end: spanEnd,
          memory: { targetId, targetFraction: fractions[targetIndex], movingFraction: fractions[movingIndex] } };
      } else if (position === best.position && correction === best.correction) {
        // Several targets on this guide can be separated by a long distance.
        best.start = Math.min(best.start, spanStart);
        best.end = Math.max(best.end, spanEnd);
      }
    }
  }
  return best;
}

function retainedLine(
  memory: SnapAxisMemory | undefined, target: CanvasElement, bounds: Bounds,
  movingStart: number, movingLength: number, axis: 'x' | 'y', threshold: number,
): LineMatch | undefined {
  if (memory?.targetId !== target.id) return;
  const horizontal = axis === 'x';
  const position = bounds[axis] + (horizontal ? bounds.width : bounds.height) * memory.targetFraction;
  const correction = position - (movingStart + movingLength * memory.movingFraction);
  if (Math.abs(correction) > threshold) return;
  const start = horizontal ? bounds.y : bounds.x;
  return { correction, position, start, end: start + (horizontal ? bounds.height : bounds.width), memory };
}

export function computeDragSnap(
  movingBounds: Bounds,
  rawDelta: Point,
  otherElements: CanvasElement[],
  options: {
    gridEnabled: boolean; gridSize: number; snapEnabled: boolean; zoom: number;
    axis?: 'x' | 'y' | null; previous?: DragSnapMemory | null;
  },
): DragSnapResult {
  const x = movingBounds.x + rawDelta.x;
  const y = movingBounds.y + rawDelta.y;
  let matchX: LineMatch | undefined;
  let matchY: LineMatch | undefined;
  if (options.snapEnabled) {
    const zoom = Math.max(0.1, options.zoom);
    const threshold = 6 / zoom;
    const releaseThreshold = 10 / zoom;
    let heldX: LineMatch | undefined;
    let heldY: LineMatch | undefined;
    const movingX = featureLines(x, movingBounds.width);
    const movingY = featureLines(y, movingBounds.height);
    for (const element of otherElements) {
      if (element.visible !== true) continue;
      const bounds = worldBounds(element);
      const targetX = featureLines(bounds.x, bounds.width);
      const targetY = featureLines(bounds.y, bounds.height);
      if (options.axis !== 'y') {
        matchX = nearestLine(movingX, targetX, bounds.y, bounds.y + bounds.height, threshold, matchX, element.id);
        heldX ??= retainedLine(options.previous?.x, element, bounds, x, movingBounds.width, 'x', releaseThreshold);
      }
      if (options.axis !== 'x') {
        matchY = nearestLine(movingY, targetY, bounds.x, bounds.x + bounds.width, threshold, matchY, element.id);
        heldY ??= retainedLine(options.previous?.y, element, bounds, y, movingBounds.height, 'y', releaseThreshold);
      }
    }
    // Keep the same pair of features while within the wider release tolerance.
    // A slightly closer neighbor must not make a stationary hand alternate lines.
    matchX = heldX ?? matchX;
    matchY = heldY ?? matchY;
  }

  function correction(match: LineMatch | undefined, position: number): number {
    if (match) return match.correction;
    return options.gridEnabled ? snapToGrid(position, options.gridSize) - position : 0;
  }
  const dx = options.axis === 'y' ? 0 : rawDelta.x + correction(matchX, x);
  const dy = options.axis === 'x' ? 0 : rawDelta.y + correction(matchY, y);
  const guides: SnapGuide[] = [];
  if (matchX) {
    const top = movingBounds.y + dy;
    guides.push({
      orientation: 'vertical',
      position: matchX.position,
      start: Math.min(top, matchX.start) - 12,
      end: Math.max(top + movingBounds.height, matchX.end) + 12,
    });
  }
  if (matchY) {
    const left = movingBounds.x + dx;
    guides.push({
      orientation: 'horizontal',
      position: matchY.position,
      start: Math.min(left, matchY.start) - 12,
      end: Math.max(left + movingBounds.width, matchY.end) + 12,
    });
  }
  // Passing previous (including undefined on the first frame) opts into memory;
  // existing stateless callers keep their original result shape and behavior.
  const memory = Object.hasOwn(options, 'previous') && (matchX || matchY)
    ? { ...(matchX && { x: matchX.memory }), ...(matchY && { y: matchY.memory }) } : undefined;
  return { dx, dy, guides, ...(memory && { memory }) };
}
