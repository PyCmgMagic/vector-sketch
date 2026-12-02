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

interface LineMatch {
  correction: number;
  position: number;
  start: number;
  end: number;
}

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
): LineMatch | undefined {
  for (const position of targetLines) {
    for (const moving of movingLines) {
      const correction = position - moving;
      const distance = Math.abs(correction);
      if (distance > threshold) continue;
      if (!best || distance < Math.abs(best.correction)) {
        best = { correction, position, start: spanStart, end: spanEnd };
      } else if (position === best.position && correction === best.correction) {
        // Several targets on this guide can be separated by a long distance.
        best.start = Math.min(best.start, spanStart);
        best.end = Math.max(best.end, spanEnd);
      }
    }
  }
  return best;
}

export function computeDragSnap(
  movingBounds: Bounds,
  rawDelta: Point,
  otherElements: CanvasElement[],
  options: { gridEnabled: boolean; gridSize: number; snapEnabled: boolean; zoom: number },
): SnapResult {
  const x = movingBounds.x + rawDelta.x;
  const y = movingBounds.y + rawDelta.y;
  let matchX: LineMatch | undefined;
  let matchY: LineMatch | undefined;
  if (options.snapEnabled) {
    const threshold = 6 / Math.max(0.1, options.zoom);
    const movingX = featureLines(x, movingBounds.width);
    const movingY = featureLines(y, movingBounds.height);
    for (const element of otherElements) {
      if (element.visible !== true) continue;
      const bounds = worldBounds(element);
      const targetX = featureLines(bounds.x, bounds.width);
      const targetY = featureLines(bounds.y, bounds.height);
      matchX = nearestLine(movingX, targetX, bounds.y, bounds.y + bounds.height, threshold, matchX);
      matchY = nearestLine(movingY, targetY, bounds.x, bounds.x + bounds.width, threshold, matchY);
    }
  }

  function correction(match: LineMatch | undefined, position: number): number {
    if (match) return match.correction;
    return options.gridEnabled ? snapToGrid(position, options.gridSize) - position : 0;
  }
  const dx = rawDelta.x + correction(matchX, x);
  const dy = rawDelta.y + correction(matchY, y);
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
  return { dx, dy, guides };
}
