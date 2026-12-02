import { getElementCenter } from '../../core/geometry/bounds';
import { cylinderCapRadius } from '../../core/geometry/shapes';
import type { Bounds, ConnectableShapeElement, ConnectorElement, Point, ShapeLabel, TextElement } from '../../core/model/types';

export const LINE_HEIGHT = 1.35;
export type EditableElement = TextElement | ConnectableShapeElement | ConnectorElement;

// Match the em advances used by the DOM-independent SVG exporter.
function labelWidth(line: string, label: ShapeLabel): number {
  let em = 0;
  for (const char of line) {
    if (/[\p{M}\p{Cf}]/u.test(char)) continue;
    if (char.codePointAt(0)! >= 0x2e80) em += 1;
    else if (label.fontFamily === 'mono') em += 0.64;
    else if (/[ilIj.,:;!'|\s]/.test(char)) em += 0.33;
    else if (/[MW@%]/.test(char)) em += 1;
    else if (/[A-Z]/.test(char)) em += 0.76;
    else em += 0.64;
  }
  return em * label.fontSize;
}

// SVG and HTML use the same font, horizontal anchor and line spacing.
export function textLayout(element: EditableElement, midpoint?: Point) {
  const connector = element.type === 'line' || element.type === 'arrow';
  let label: ShapeLabel = element.type === 'text' ? element : element.label ?? {
    text: '', fontFamily: 'sans', fontSize: element.type === 'frame' || connector ? 14 : 16,
    color: element.style.stroke === 'none' && element.type !== 'frame' ? '#0F172A' : element.style.stroke,
  };
  const align = element.type === 'text' ? element.textAlign : 'center';
  const anchor = align === 'left' ? 0 : align === 'right' ? 1 : 0.5;
  const weight = element.type === 'text' ? element.fontWeight : 'normal';
  let box: Bounds = element;
  const capsule = element.type === 'frame' || connector;
  if (capsule) {
    if (element.type === 'frame' && !label.text) label = { ...label, text: element.name };
    const lines = label.text.split(/\r\n?|\n/);
    const width = lines.reduce((max, line) => Math.max(max, labelWidth(line, label)), 0) + 16;
    const height = label.fontSize + (lines.length - 1) * LINE_HEIGHT * label.fontSize + 8;
    const center = midpoint ?? getElementCenter(element);
    box = element.type === 'frame' ? { x: element.x + 12, y: element.y - 10, width, height }
      : { x: center.x - width / 2, y: center.y - height / 2, width, height };
  } else if (element.type === 'cylinder') {
    const inset = cylinderCapRadius(element.height) * 1.4;
    box = { ...element, y: element.y + inset, height: element.height - inset };
  }
  return { label, align, anchor, weight, box, capsule };
}
