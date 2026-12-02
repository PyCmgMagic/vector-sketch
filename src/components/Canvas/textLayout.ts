import { labelCapsuleSize } from '../../core/geometry/labels';
import { getElementCenter } from '../../core/geometry/bounds';
import { cylinderCapRadius } from '../../core/geometry/shapes';
import type { Bounds, ConnectableShapeElement, ConnectorElement, Point, ShapeLabel, TextElement } from '../../core/model/types';

export { LINE_HEIGHT } from '../../core/geometry/labels';
export type EditableElement = TextElement | ConnectableShapeElement | ConnectorElement;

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
    const { width, height } = labelCapsuleSize(label);
    const center = midpoint ?? getElementCenter(element);
    box = element.type === 'frame' ? { x: element.x + 12, y: element.y - 10, width, height }
      : { x: center.x - width / 2, y: center.y - height / 2, width, height };
  } else if (element.type === 'cylinder') {
    const inset = cylinderCapRadius(element.height) * 1.4;
    box = { ...element, y: element.y + inset, height: element.height - inset };
  }
  return { label, align, anchor, weight, box, capsule };
}
