import type { ConnectableShapeElement, ShapeLabel, TextElement } from '../../core/model/types';

export const LINE_HEIGHT = 1.35;
export type EditableElement = TextElement | ConnectableShapeElement;

// SVG and HTML use the same font, horizontal anchor and line spacing.
export function textLayout(element: EditableElement) {
  const label: ShapeLabel = element.type === 'text' ? element : element.label ?? {
    text: '', fontFamily: 'sans', fontSize: 16,
    color: element.style.stroke === 'none' ? '#0F172A' : element.style.stroke,
  };
  const align = element.type === 'text' ? element.textAlign : 'center';
  const anchor = align === 'left' ? 0 : align === 'right' ? 1 : 0.5;
  const weight = element.type === 'text' ? element.fontWeight : 'normal';
  return { label, align, anchor, weight };
}
