import type { AlignDirection, CanvasElement, DistributeAxis } from '../model/types';

interface SelectedSpan {
  element: CanvasElement;
  index: number;
  start: number;
  length: number;
  offset: number;
}

function selectedSpans(
  elements: CanvasElement[],
  selectedIds: string[],
  axis: DistributeAxis,
): SelectedSpan[] {
  const ids = new Set(selectedIds);
  const horizontal = axis === 'horizontal';
  const spans: SelectedSpan[] = [];
  elements.forEach((element, index) => {
    if (!ids.has(element.id)) return;
    const position = horizontal ? element.x : element.y;
    const side = horizontal ? element.width : element.height;
    const crossSide = horizontal ? element.height : element.width;
    const angle = Math.abs(element.rotation % 180);
    let length = side;
    if (angle === 90) {
      length = crossSide;
    } else if (angle !== 0) {
      const radians = angle * Math.PI / 180;
      length = side * Math.abs(Math.cos(radians)) + crossSide * Math.sin(radians);
    }
    spans.push({ element, index, start: position + (side - length) / 2, length, offset: 0 });
  });
  return spans;
}

function applyOffsets(elements: CanvasElement[], spans: SelectedSpan[], axis: DistributeAxis): CanvasElement[] {
  let result = elements;
  for (const { element, index, offset } of spans) {
    if (offset === 0 || element.locked) continue;
    if (result === elements) result = elements.slice();
    const dx = axis === 'horizontal' ? offset : 0;
    const dy = axis === 'vertical' ? offset : 0;
    const position = { x: element.x + dx, y: element.y + dy };
    if (element.type === 'line' || element.type === 'arrow') {
      result[index] = {
        ...element,
        ...position,
        startPoint: { x: element.startPoint.x + dx, y: element.startPoint.y + dy },
        endPoint: { x: element.endPoint.x + dx, y: element.endPoint.y + dy },
      };
    } else {
      result[index] = { ...element, ...position };
    }
  }
  return result;
}

const alignment: Record<AlignDirection, { axis: DistributeAxis; fraction: number }> = {
  left: { axis: 'horizontal', fraction: 0 },
  'center-h': { axis: 'horizontal', fraction: 0.5 },
  right: { axis: 'horizontal', fraction: 1 },
  top: { axis: 'vertical', fraction: 0 },
  'center-v': { axis: 'vertical', fraction: 0.5 },
  bottom: { axis: 'vertical', fraction: 1 },
};

export function alignElements(
  elements: CanvasElement[],
  selectedIds: string[],
  direction: AlignDirection,
): CanvasElement[] {
  const { axis, fraction } = alignment[direction];
  const spans = selectedSpans(elements, selectedIds, axis);
  if (spans.length < 2) return elements;

  let start = Infinity;
  let end = -Infinity;
  for (const span of spans) {
    start = Math.min(start, span.start);
    end = Math.max(end, span.start + span.length);
  }
  const target = start + (end - start) * fraction;
  for (const span of spans) {
    span.offset = target - (span.start + span.length * fraction);
  }
  return applyOffsets(elements, spans, axis);
}

export function distributeElements(
  elements: CanvasElement[],
  selectedIds: string[],
  axis: DistributeAxis,
): CanvasElement[] {
  const spans = selectedSpans(elements, selectedIds, axis);
  if (spans.length < 3) return elements;
  spans.sort((a, b) => a.start - b.start);

  // Locked interior items divide the selection into independently spaced runs.
  let first = 0;
  let interiorLength = 0;
  for (let last = 1; last < spans.length; last++) {
    const span = spans[last];
    if (!span.element.locked && last < spans.length - 1) {
      interiorLength += span.length;
      continue;
    }
    const firstEnd = spans[first].start + spans[first].length;
    const gap = (span.start - firstEnd - interiorLength) / (last - first);
    let cursor = firstEnd + gap;
    for (let i = first + 1; i < last; i++) {
      spans[i].offset = cursor - spans[i].start;
      cursor += spans[i].length + gap;
    }
    first = last;
    interiorLength = 0;
  }
  return applyOffsets(elements, spans, axis);
}
