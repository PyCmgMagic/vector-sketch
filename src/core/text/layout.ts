import { cylinderCapRadius, documentWaveHeight, parallelogramSkew } from '../geometry/shapes';
import type { Bounds, ConnectableShapeElement, ConnectorElement, Point, ShapeLabel, TextElement } from '../model/types';

export const LINE_HEIGHT = 1.35;
export const DEFAULT_LABEL_PADDING = 12;
export const DEFAULT_CONNECTOR_LABEL_WIDTH = 240;
export type EditableElement = TextElement | ConnectableShapeElement | ConnectorElement;
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

function isLabelShape(element: EditableElement): element is ConnectableShapeElement {
  return element.type !== 'text' && element.type !== 'line' && element.type !== 'arrow';
}

// Stable advances keep browser rendering and the DOM-free exporter on the same
// line breaks. Glyphs retain their natural outlines; no text is stretched.
export function measureTextWidth(text: string, label: Pick<ShapeLabel, 'fontFamily' | 'fontSize'>): number {
  let em = 0;
  for (const { segment } of graphemes.segment(text)) {
    const char = Array.from(segment).find(value => !/[\p{M}\p{Cf}]/u.test(value));
    if (!char) continue;
    if (char.codePointAt(0)! >= 0x2e80) em += 1;
    else if (label.fontFamily === 'mono') em += 0.64;
    else if (/[ilIj.,:;!'|\s]/.test(char)) em += 0.33;
    else if (/[MW@%]/.test(char)) em += 1;
    else if (/[A-Z]/.test(char)) em += 0.76;
    else em += 0.64;
  }
  return em * label.fontSize;
}

export function wrapText(text: string, label: Pick<ShapeLabel, 'fontFamily' | 'fontSize'>, maxWidth?: number): string[] {
  const paragraphs = text.replace(/\r\n?/g, '\n').split('\n');
  if (maxWidth === undefined || !Number.isFinite(maxWidth)) return paragraphs;
  const width = Math.max(0, maxWidth);
  const result: string[] = [];
  for (const paragraph of paragraphs) {
    if (!paragraph) { result.push(''); continue; }
    let line = '';
    const tokens: string[] = [];
    let previousKind = '';
    for (const { segment } of graphemes.segment(paragraph)) {
      const kind = /^\s+$/u.test(segment) ? 'space' : /^[\p{Script=Latin}\d_'’-]/u.test(segment) ? 'word' : 'glyph';
      if (kind !== 'glyph' && previousKind === kind) tokens[tokens.length - 1] += segment;
      else tokens.push(segment);
      previousKind = kind;
    }
    const paragraphStart = result.length;
    for (const token of tokens) {
      if (measureTextWidth(line + token, label) <= width) { line += token; continue; }
      if (line.trimEnd()) { result.push(line.trimEnd()); line = ''; }
      if (/^\s+$/.test(token)) continue;
      for (const { segment } of graphemes.segment(token)) {
        if (line && measureTextWidth(line + segment, label) > width) { result.push(line); line = ''; }
        line += segment;
      }
    }
    if (line.trimEnd() || result.length === paragraphStart) result.push(line.trimEnd());
  }
  return result;
}

function measureLines(lines: string[], label: ShapeLabel) {
  const lineWidths = lines.map(line => measureTextWidth(line, label));
  const textHeight = label.fontSize + (lines.length - 1) * LINE_HEIGHT * label.fontSize;
  return { lineWidths, textHeight, width: Math.max(0, ...lineWidths) + 16, height: textHeight + 8 };
}

// Routing collision checks must use exactly the same wrapped capsule dimensions
// as the canvas/exporter, including custom connector label widths.
export function labelCapsuleSize(label: ShapeLabel, maxWidth = label.maxWidth ?? DEFAULT_CONNECTOR_LABEL_WIDTH) {
  const { width, height } = measureLines(wrapText(label.text, label, maxWidth), label);
  return { width, height };
}

export function getElementLabel(element: EditableElement): ShapeLabel {
  if (element.type === 'text') return element;
  const label = element.label ?? {
    text: '', fontFamily: 'sans', fontSize: element.type === 'frame' || element.type === 'line' || element.type === 'arrow' ? 14 : 16,
    color: element.style.stroke === 'none' && element.type !== 'frame' ? '#0F172A' : element.style.stroke,
  };
  return element.type === 'frame' && !label.text ? { ...label, text: element.name } : label;
}

export function labelPadding(label: ShapeLabel): number {
  return label.padding !== undefined && Number.isFinite(label.padding) ? Math.max(0, label.padding) : DEFAULT_LABEL_PADDING;
}

export function shapeTextBounds(element: ConnectableShapeElement, padding = labelPadding(getElementLabel(element))): Bounds {
  let { x, y, width, height } = element;
  if (element.type === 'ellipse' || element.type === 'diamond') {
    const factor = element.type === 'ellipse' ? Math.SQRT1_2 : 0.5;
    x += width * (1 - factor) / 2;
    y += height * (1 - factor) / 2;
    width *= factor;
    height *= factor;
  } else if (element.type === 'parallelogram') {
    const skew = parallelogramSkew(width, element.skewRatio);
    x += skew;
    width -= 2 * skew;
  } else if (element.type === 'cylinder') {
    const inset = cylinderCapRadius(height) * 1.4;
    y += inset;
    height -= inset;
  } else if (element.type === 'document') height -= 2.1 * documentWaveHeight(height);
  return { x: x + Math.min(padding, width / 2), y: y + Math.min(padding, height / 2),
    width: Math.max(0, width - 2 * padding), height: Math.max(0, height - 2 * padding) };
}

function centralStripFactor(type: 'ellipse' | 'diamond', heightRatio: number) {
  return type === 'ellipse' ? Math.sqrt(1 - heightRatio * heightRatio) : 1 - heightRatio;
}

// A short label can use a wider central strip than the maximum-area inscribed
// rectangle. Recompute that strip as wrapping adds lines; never cross the outline.
function curvedLabelLayout(element: ConnectableShapeElement, label: ShapeLabel) {
  if (element.type !== 'ellipse' && element.type !== 'diamond') return;
  const padding = labelPadding(label);
  let count = wrapText(label.text, label).length;
  for (let attempt = 0; attempt < 16; attempt++) {
    const textHeight = label.fontSize + (count - 1) * LINE_HEIGHT * label.fontSize;
    const ratio = (textHeight + 2 * padding) / element.height;
    if (ratio >= 1) return;
    const factor = centralStripFactor(element.type, ratio);
    const width = Math.max(0, element.width * factor - 2 * padding);
    const lines = wrapText(label.text, label, width);
    if (lines.length <= count) return { lines, box: {
      x: element.x + (element.width - width) / 2, y: element.y + (element.height - textHeight) / 2,
      width, height: textHeight,
    } };
    count = lines.length;
  }
}

export function layoutElementText(element: EditableElement, midpoint?: Point) {
  const connector = element.type === 'line' || element.type === 'arrow';
  const label = getElementLabel(element);
  const align = element.type === 'text' ? element.textAlign : 'center';
  const anchor = align === 'left' ? 0 : align === 'right' ? 1 : 0.5;
  const weight = element.type === 'text' ? element.fontWeight : 'normal';
  const capsule = element.type === 'frame' || connector;
  let box: Bounds = element;
  let maxWidth: number | undefined;
  if (connector) maxWidth = label.maxWidth ?? DEFAULT_CONNECTOR_LABEL_WIDTH;
  else if (element.type === 'frame') maxWidth = Math.max(label.fontSize, element.width - 40);
  else if (isLabelShape(element)) {
    box = shapeTextBounds(element); maxWidth = box.width;
  }
  let lines = wrapText(label.text, label, maxWidth);
  if (element.type === 'ellipse' || element.type === 'diamond') {
    const curved = curvedLabelLayout(element, label);
    if (curved) { box = curved.box; lines = curved.lines; maxWidth = box.width; }
  }
  const { lineWidths, textHeight, width: capsuleWidth, height: capsuleHeight } = measureLines(lines, label);
  if (capsule) {
    const width = capsuleWidth;
    const height = capsuleHeight;
    // Keep metrics independent of routing: the router itself consumes them.
    const center = midpoint ?? { x: element.x + element.width / 2, y: element.y + element.height / 2 };
    box = element.type === 'frame' ? { x: element.x + 12, y: element.y - 10, width, height }
      : { x: center.x - width / 2, y: center.y - height / 2, width, height };
  }
  const x = box.x + box.width * anchor;
  const firstY = element.type === 'text' ? element.y + label.fontSize / 2
    : box.y + (box.height - (lines.length - 1) * label.fontSize * LINE_HEIGHT) / 2;
  return {
    label, align, anchor, weight, box, capsule, lines, lineWidths, textHeight, x, firstY, maxWidth,
    overflow: !capsule && element.type !== 'text' && (textHeight > box.height + 0.01 || lineWidths.some(width => width > box.width + 0.01)),
  };
}

// Expand without moving the center. Text is never reduced just to fit a box.
export function fitShapeToText<T extends ConnectableShapeElement>(element: T): T {
  if (element.type === 'frame') return element;
  const label = getElementLabel(element);
  if (!label.text.trim()) return element;
  if (!layoutElementText(element).overflow) return element;
  const padding = labelPadding(label);
  const horizontalFactor = element.type === 'ellipse' ? Math.SQRT1_2 : element.type === 'diamond' ? 0.5
    : element.type === 'parallelogram' ? 1 - 2 * Math.min(element.skewRatio ?? 0.16, 0.3) : 1;
  const unwrappedWidth = Math.max(...wrapText(label.text, label).map(line => measureTextWidth(line, label)));
  const minimumTextWidth = Math.min(unwrappedWidth, label.fontSize * 4);
  const width = Math.ceil(Math.max(element.width, (minimumTextWidth + 2 * padding) / horizontalFactor));
  let height = Math.max(element.height, 2 * padding + label.fontSize);
  for (let attempt = 0; attempt < 8; attempt++) {
    const layout = layoutElementText({ ...element, width, height });
    const missing = layout.textHeight - layout.box.height;
    if (missing <= 0.01) break;
    const factor = element.type === 'ellipse' ? Math.SQRT1_2 : element.type === 'diamond' ? 0.5
      : element.type === 'cylinder' && height < 14 / 0.18 ? 1 - 0.18 * 1.4
        : element.type === 'document' && height < 14 / 0.16 ? 1 - 0.16 * 2.1 : 1;
    height += missing / factor;
  }
  height = Math.ceil(height);
  if (width === element.width && height === element.height) return element;
  return { ...element, width, height, x: element.x + (element.width - width) / 2, y: element.y + (element.height - height) / 2 };
}

// Choose a compact starting box. A rectangular node normally fits up to 16 CJK
// characters per line. Wider labels wrap, and the regular fitter supplies the height.
export function sizeShapeToLabel<T extends ConnectableShapeElement>(element: T): T {
  const label = getElementLabel(element);
  if (element.type === 'frame' || !label.text.trim()) return element;
  const padding = labelPadding(label);
  const curved = element.type === 'diamond' || element.type === 'ellipse';
  const singleLineHeight = label.fontSize + 2 * padding;
  const height = Math.max(curved ? 96 : 72, singleLineHeight * (curved ? 2 : 1));
  const widthFactor = element.type === 'diamond' || element.type === 'ellipse'
    ? centralStripFactor(element.type, singleLineHeight / height)
    : shapeTextBounds({ ...element, width: 1 }, 0).width;
  const longestLine = wrapText(label.text, label).reduce((max, line) => Math.max(max, measureTextWidth(line, label)), 0);
  const width = Math.ceil(Math.max(144, Math.min((longestLine + 2 * padding) / widthFactor, 16 * label.fontSize + 2 * padding)));
  const fitted = fitShapeToText({ ...element, width, height });
  if (fitted.width === element.width && fitted.height === element.height) return element;
  return { ...element, width: fitted.width, height: fitted.height,
    x: element.x + (element.width - fitted.width) / 2, y: element.y + (element.height - fitted.height) / 2 };
}
