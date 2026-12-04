import { isConnectableShape } from '../connectors/anchors';
import type { ArrowHead, CanvasElement, ElementStyle, FontFamilyKey, RouteMode, ShapeLabel, TextElement, ToolType } from '../model/types';
import { getElementLabel } from '../text/layout';
import { applyStyle, captureStyle } from './styleSnapshot';

export type DrawingTool = Exclude<ToolType, 'select' | 'hand'>;
export const DRAWING_TOOLS: readonly { tool: DrawingTool; label: string }[] = [
  { tool: 'rect', label: '矩形' }, { tool: 'ellipse', label: '椭圆' }, { tool: 'diamond', label: '菱形' },
  { tool: 'cylinder', label: '数据库' }, { tool: 'parallelogram', label: '输入输出' },
  { tool: 'document', label: '文档卡片' }, { tool: 'frame', label: '模块容器' },
  { tool: 'line', label: '直线' }, { tool: 'arrow', label: '箭头' },
  { tool: 'freehand', label: '画笔' }, { tool: 'text', label: '文本' },
];

export interface DrawingTypography {
  fontFamily?: FontFamilyKey;
  fontSize?: number;
  color?: string;
  fontWeight?: TextElement['fontWeight'];
  textAlign?: TextElement['textAlign'];
  padding?: number;
  maxWidth?: number;
}

/** Only creation preferences: never content, identity, dimensions or bindings. */
export interface DrawingPreset {
  appearance: Partial<ElementStyle>;
  typography?: DrawingTypography;
  cornerRadius?: number;
  connector?: { routeMode: RouteMode; startHead: ArrowHead; endHead: ArrowHead };
}

export interface DrawingPreferences {
  presets: Partial<Record<DrawingTool, DrawingPreset>>;
  continuousDrawing: boolean;
}

const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const inRange = (value: unknown, minimum: number, maximum: number) => finite(value) && value >= minimum && value <= maximum;
const oneOf = <T extends string>(value: unknown, values: readonly T[]): value is T =>
  typeof value === 'string' && values.includes(value as T);
const connectors: readonly string[] = ['line', 'arrow'];

// Match the editor's supported color syntax, without allowing SVG paint-server
// URLs or arbitrary CSS declarations to enter a reusable creation preference.
function color(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 256
    && /^(?:#[\da-f]{3,8}|[a-z]+|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([a-z\d%.,+\s/-]*\))$/i.test(value.trim());
}

export function isDrawingTool(value: unknown): value is DrawingTool {
  return typeof value === 'string' && DRAWING_TOOLS.some(({ tool }) => tool === value);
}

/** Validate one tool atomically; incompatible/unknown fields are never retained. */
export function sanitizeDrawingPreset(tool: DrawingTool, value: unknown): DrawingPreset | null {
  if (!isDrawingTool(tool) || !record(value) || !record(value.appearance)) return null;
  const source = value.appearance;
  const appearance: Partial<ElementStyle> = {};
  const paints = tool !== 'text';
  for (const key of ['stroke', 'fill'] as const) {
    if (source[key] === undefined) continue;
    if (!color(source[key])) return null;
    if (paints) appearance[key] = source[key].trim();
  }
  if (source.strokeWidth !== undefined) {
    if (!inRange(source.strokeWidth, 1, 16)) return null;
    if (paints) appearance.strokeWidth = source.strokeWidth as number;
  }
  if (source.strokeDash !== undefined) {
    if (!oneOf(source.strokeDash, ['solid', 'dashed', 'dotted'])) return null;
    if (paints) appearance.strokeDash = source.strokeDash;
  }
  if (source.opacity !== undefined) {
    if (!inRange(source.opacity, 0, 1)) return null;
    appearance.opacity = source.opacity as number;
  }
  if (source.shadow !== undefined) {
    if (typeof source.shadow !== 'boolean') return null;
    appearance.shadow = source.shadow;
  }
  if (tool === 'freehand' || connectors.includes(tool)) appearance.fill = 'none';
  const result: DrawingPreset = { appearance };
  if (value.typography !== undefined && tool !== 'freehand') {
    const source = value.typography;
    if (!record(source)) return null;
    const typography: DrawingTypography = {};
    if (source.fontFamily !== undefined) {
      if (!oneOf(source.fontFamily, ['sans', 'serif', 'mono'])) return null;
      typography.fontFamily = source.fontFamily;
    }
    if (source.fontSize !== undefined) {
      if (!finite(source.fontSize) || source.fontSize <= 0) return null;
      typography.fontSize = source.fontSize;
    }
    if (source.color !== undefined) {
      if (!color(source.color)) return null;
      typography.color = source.color.trim();
    }
    if (source.fontWeight !== undefined) {
      if (!oneOf(source.fontWeight, ['normal', 'bold'])) return null;
      if (tool === 'text') typography.fontWeight = source.fontWeight;
    }
    if (source.textAlign !== undefined) {
      if (!oneOf(source.textAlign, ['left', 'center', 'right'])) return null;
      if (tool === 'text') typography.textAlign = source.textAlign;
    }
    if (source.padding !== undefined) {
      if (!finite(source.padding) || source.padding < 0) return null;
      if (tool !== 'text') typography.padding = source.padding;
    }
    if (source.maxWidth !== undefined) {
      if (!finite(source.maxWidth) || source.maxWidth <= 0) return null;
      if (connectors.includes(tool)) typography.maxWidth = source.maxWidth;
    }
    if (Object.keys(typography).length) result.typography = typography;
  }
  if (value.cornerRadius !== undefined && (tool === 'rect' || tool === 'frame')) {
    if (!finite(value.cornerRadius) || value.cornerRadius < 0) return null;
    result.cornerRadius = value.cornerRadius;
  }
  if (value.connector !== undefined && connectors.includes(tool)) {
    const source = value.connector;
    if (!record(source) || !oneOf(source.routeMode, ['straight', 'orthogonal', 'curved'])
      || !oneOf(source.startHead, ['none', 'arrow', 'dot']) || !oneOf(source.endHead, ['none', 'arrow', 'dot'])) return null;
    result.connector = { routeMode: source.routeMode, startHead: source.startHead, endHead: source.endHead };
  }
  return result;
}

/** Capture compatible visuals only; even an empty label has reusable typography. */
export function captureDrawingPreset(source: CanvasElement, targetTool: DrawingTool): DrawingPreset {
  const snapshot = captureStyle(source);
  const label = 'label' in source ? source.label : undefined;
  const typography: DrawingTypography | undefined = source.type === 'text' ? {
    fontFamily: source.fontFamily, fontSize: source.fontSize, color: source.color,
    fontWeight: source.fontWeight, textAlign: source.textAlign,
  } : label ? {
    fontFamily: label.fontFamily, fontSize: label.fontSize, color: label.color,
    ...(label.padding === undefined ? {} : { padding: label.padding }),
    ...(label.maxWidth === undefined ? {} : { maxWidth: label.maxWidth }),
  } : undefined;
  const preset: DrawingPreset = {
    appearance: { ...snapshot.appearance },
    ...(typography ? { typography } : {}),
    ...(snapshot.cornerRadius === undefined ? {} : { cornerRadius: snapshot.cornerRadius }),
    ...(source.type === 'line' || source.type === 'arrow' ? {
      connector: { routeMode: source.routeMode, startHead: source.startHead, endHead: source.endHead },
    } : {}),
  };
  return sanitizeDrawingPreset(targetTool, preset) ?? { appearance: {} };
}

/** Apply a preference to a newly created element without changing its payload. */
export function applyDrawingPreset(base: CanvasElement, value?: DrawingPreset): CanvasElement {
  if (!value || !isDrawingTool(base.type)) return base;
  const preset = sanitizeDrawingPreset(base.type, value);
  if (!preset) return base;
  // Unspecified ink stays adaptive to the paper. Resolve typography only after
  // appearance, so an unlabeled node still derives its label color from stroke.
  let next = applyStyle(base, { appearance: preset.appearance, cornerRadius: preset.cornerRadius,
    sourceName: '', sourceType: base.type });
  if (preset.typography && next.type !== 'freehand' && next.type !== 'image') {
    const defaults = getElementLabel(next);
    const typography = { fontFamily: defaults.fontFamily, fontSize: defaults.fontSize, color: defaults.color, ...preset.typography };
    next = applyStyle(next, { appearance: {}, typography, sourceName: '', sourceType: base.type });
    if (isConnectableShape(next) || next.type === 'line' || next.type === 'arrow') {
      const currentLabel = next.label;
      const label: ShapeLabel = { ...currentLabel, text: currentLabel?.text ?? '',
        fontFamily: typography.fontFamily, fontSize: typography.fontSize, color: typography.color,
        ...(typography.padding === undefined ? {} : { padding: typography.padding }),
        ...(typography.maxWidth === undefined ? {} : { maxWidth: typography.maxWidth }),
      };
      if (!currentLabel || Object.entries(label).some(([key, value]) => currentLabel[key as keyof ShapeLabel] !== value)) {
        next = { ...next, label };
      }
    }
  }
  if (preset.connector && (next.type === 'line' || next.type === 'arrow')) {
    const { routeMode, startHead, endHead } = preset.connector;
    if (next.routeMode !== routeMode || next.startHead !== startHead || next.endHead !== endHead) {
      next = { ...next, routeMode, startHead, endHead };
    }
  }
  return next;
}

export function parsePrefs(raw: string | null): DrawingPreferences {
  const defaults: DrawingPreferences = { presets: {}, continuousDrawing: true };
  if (!raw) return defaults;
  try {
    const value: unknown = JSON.parse(raw);
    if (!record(value) || value.version !== 1) return defaults;
    const presets: DrawingPreferences['presets'] = {};
    if (record(value.presets)) for (const { tool } of DRAWING_TOOLS) {
      if (!Object.hasOwn(value.presets, tool)) continue;
      const preset = sanitizeDrawingPreset(tool, value.presets[tool]);
      if (preset) presets[tool] = preset;
    }
    return { presets, continuousDrawing: typeof value.continuousDrawing === 'boolean' ? value.continuousDrawing : true };
  } catch { return defaults; }
}
