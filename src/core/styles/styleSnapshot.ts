import type { CanvasElement, ElementStyle, FontFamilyKey, TextElement } from '../model/types';

interface TypographySnapshot {
  fontFamily: FontFamilyKey;
  fontSize: number;
  color: string;
  fontWeight?: TextElement['fontWeight'];
  textAlign?: TextElement['textAlign'];
}

/** A visual-only clipboard. No content, identity, geometry or relationship fields. */
export interface StyleSnapshot {
  readonly sourceName: string;
  readonly sourceType: CanvasElement['type'];
  readonly appearance: Readonly<Partial<ElementStyle>>;
  readonly typography?: Readonly<TypographySnapshot>;
  readonly cornerRadius?: number;
}

export function captureStyle(element: CanvasElement): StyleSnapshot {
  const appearance: Partial<ElementStyle> = {
    opacity: element.style.opacity,
    shadow: element.style.shadow ?? false,
  };
  // Image and text renderers do not use these shape paint fields. Copying their
  // defaults to a shape would unexpectedly erase its fill or change its outline.
  if (element.type !== 'image' && element.type !== 'text') {
    appearance.stroke = element.style.stroke;
    appearance.fill = element.style.fill;
    appearance.strokeWidth = element.style.strokeWidth;
    appearance.strokeDash = element.style.strokeDash;
  }
  const source = element.type === 'text' ? element
    : 'label' in element && element.label?.text.trim() ? element.label : undefined;
  const typography: TypographySnapshot | undefined = source && {
    fontFamily: source.fontFamily, fontSize: source.fontSize, color: source.color,
    ...(element.type === 'text' ? { fontWeight: element.fontWeight, textAlign: element.textAlign } : {}),
  };
  return {
    sourceName: element.name, sourceType: element.type, appearance,
    ...(typography ? { typography } : {}),
    ...(element.type === 'rect' || element.type === 'frame' ? { cornerRadius: element.cornerRadius } : {}),
  };
}

function applyAppearance(element: CanvasElement, source: StyleSnapshot['appearance']): ElementStyle {
  const next: ElementStyle = { ...element.style };
  const paints = element.type !== 'image' && element.type !== 'text';
  if (paints && source.stroke !== undefined) next.stroke = source.stroke;
  if (paints && source.fill !== undefined) next.fill = source.fill;
  if (paints && source.strokeWidth !== undefined) next.strokeWidth = source.strokeWidth;
  if (paints && source.strokeDash !== undefined) next.strokeDash = source.strokeDash;
  if (source.opacity !== undefined) next.opacity = source.opacity;
  if (source.shadow !== undefined && source.shadow !== (element.style.shadow ?? false)) next.shadow = source.shadow;
  return Object.keys(next).every(key => next[key as keyof ElementStyle] === element.style[key as keyof ElementStyle])
    ? element.style : next;
}

/** Returns the original reference if the applicable visual values already match. */
export function applyStyle(element: CanvasElement, snapshot: StyleSnapshot): CanvasElement {
  const style = applyAppearance(element, snapshot.appearance);
  let next: CanvasElement = style === element.style ? element : { ...element, style };
  const typography = snapshot.typography;
  if (typography && next.type === 'text') {
    const fontWeight = snapshot.sourceType === 'text' ? typography.fontWeight ?? next.fontWeight : next.fontWeight;
    const textAlign = snapshot.sourceType === 'text' ? typography.textAlign ?? next.textAlign : next.textAlign;
    if (next.fontFamily !== typography.fontFamily || next.fontSize !== typography.fontSize || next.color !== typography.color
      || next.fontWeight !== fontWeight || next.textAlign !== textAlign) {
      next = { ...next, fontFamily: typography.fontFamily, fontSize: typography.fontSize, color: typography.color, fontWeight, textAlign };
    }
  } else if (typography && 'label' in next && next.label?.text.trim()) {
    const label = next.label;
    if (label.fontFamily !== typography.fontFamily || label.fontSize !== typography.fontSize || label.color !== typography.color) {
      next = { ...next, label: { ...label, fontFamily: typography.fontFamily, fontSize: typography.fontSize, color: typography.color } };
    }
  }
  if (snapshot.cornerRadius !== undefined && (next.type === 'rect' || next.type === 'frame')
    && next.cornerRadius !== snapshot.cornerRadius) next = { ...next, cornerRadius: snapshot.cornerRadius };
  return next;
}
