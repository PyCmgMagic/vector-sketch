import type { CanvasElement } from './types';

export const SHAPE_CONVERSIONS = [
  { type: 'rect', label: '矩形' },
  { type: 'ellipse', label: '椭圆' },
  { type: 'diamond', label: '菱形' },
  { type: 'cylinder', label: '数据库圆柱' },
  { type: 'parallelogram', label: '平行四边形' },
  { type: 'document', label: '文档卡片' },
] as const;

export type ConvertibleShapeType = typeof SHAPE_CONVERSIONS[number]['type'];
export type ConvertibleShapeElement = Extract<CanvasElement, { type: ConvertibleShapeType }>;

export function isConvertibleShapeType(type: string): type is ConvertibleShapeType {
  return SHAPE_CONVERSIONS.some(shape => shape.type === type);
}

export function isConvertibleShape(element: CanvasElement): element is ConvertibleShapeElement {
  return isConvertibleShapeType(element.type);
}

/** Change the outline without replacing its identity, authored content or relationships. */
export function convertShapeType(element: CanvasElement, type: ConvertibleShapeType): CanvasElement {
  if (!isConvertibleShapeType(type) || !isConvertibleShape(element) || !element.visible || element.locked || element.type === type) return element;
  // Keep inert extension fields by spreading the original, rather than rebuilding
  // through the new-element factory. Only shape-specific geometry is replaced.
  const base: Omit<ConvertibleShapeElement, 'type'> & { cornerRadius?: number; skewRatio?: number } = { ...element };
  delete base.cornerRadius;
  delete base.skewRatio;
  if (type === 'rect') return { ...base, type, cornerRadius: 0 };
  if (type === 'parallelogram') return { ...base, type, skewRatio: 0.16 };
  return { ...base, type };
}
