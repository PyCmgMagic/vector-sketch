import { roundCoord } from '../../core/geometry/bounds';
import { createDefaultStyle, createElement } from '../../core/model/factory';
import type {
  CanvasElement, ConnectableShapeElement, ElementStyle, Point, RouteMode, ShapeLabel,
} from '../../core/model/types';
import { COLOR_PALETTES } from '../../presets/palettes';

export const stencilMime = 'application/x-vectordraft-stencil';

export interface Stencil {
  type: ConnectableShapeElement['type'] | 'text' | 'arrow';
  preset: {
    name: string; width: number; height: number; style: ElementStyle;
    label?: ShapeLabel; cornerRadius?: number; routeMode?: RouteMode; text?: string; color?: string;
  };
}

const [blue, slate, teal, amber] = COLOR_PALETTES[0].swatches;

function shape(
  type: ConnectableShapeElement['type'], name: string, width: number, height: number,
  swatch: typeof blue, options: { radius?: number; label?: string; style?: Partial<ElementStyle> } = {},
): Stencil {
  return { type, preset: {
    name, width, height,
    style: createDefaultStyle({ stroke: swatch.stroke, fill: swatch.fill, ...options.style }),
    ...(options.radius !== undefined && { cornerRadius: options.radius }),
    ...(options.label && { label: { text: options.label, fontFamily: 'sans', fontSize: 16, color: swatch.textColor } }),
  } };
}

function arrow(name: string, routeMode: RouteMode, dashed = false): Stencil {
  return { type: 'arrow', preset: {
    name, routeMode, width: 144, height: dashed ? 0 : 64,
    style: createDefaultStyle({ stroke: slate.stroke, fill: 'none', strokeDash: dashed ? 'dashed' : 'solid' }),
  } };
}

export const stencilGroups: { name: string; stencils: Stencil[] }[] = [
  { name: '基础图形', stencils: [
    shape('rect', '圆角卡片', 144, 80, blue, { radius: 12 }),
    shape('ellipse', '椭圆', 120, 80, teal),
    shape('diamond', '菱形', 128, 88, amber),
    { type: 'text', preset: {
      name: '文本标注', text: '文本标注', width: 120, height: 32, color: slate.textColor,
      style: createDefaultStyle({ stroke: slate.stroke, fill: 'none' }),
    } },
  ] },
  { name: '流程图节点', stencils: [
    shape('ellipse', '起止节点', 152, 56, teal, { label: '开始' }),
    shape('rect', '处理步骤', 152, 72, blue, { radius: 8, label: '处理步骤', style: { shadow: true } }),
    shape('diamond', '条件判断', 152, 96, amber, { label: '条件判断' }),
    shape('parallelogram', '输入/输出', 160, 80, blue, { label: '输入/输出' }),
    shape('document', '文档产物', 140, 100, slate, { label: '文档产物' }),
  ] },
  { name: '架构与数据', stencils: [
    shape('rect', '微服务模块', 176, 80, slate, { radius: 12, label: '微服务模块', style: { shadow: true } }),
    shape('cylinder', '数据库', 140, 100, teal, { label: '数据库' }),
    shape('frame', '模块容器', 360, 220, slate, { radius: 12, label: '模块容器',
      style: { stroke: '#475569', fill: slate.fill + '80', strokeDash: 'dashed' } }),
  ] },
  { name: '连线预设', stencils: [
    arrow('正交箭头', 'orthogonal'), arrow('曲线箭头', 'curved'), arrow('虚线依赖', 'straight', true),
  ] },
];

export function readStencil(data: DataTransfer): Stencil | undefined {
  let payload: unknown;
  try {
    payload = JSON.parse(data.getData(stencilMime));
  } catch {
    return;
  }
  if (!payload || typeof payload !== 'object' || !('type' in payload) || !('preset' in payload)) return;
  const preset = payload.preset;
  if (!preset || typeof preset !== 'object' || !('name' in preset)) return;
  for (const group of stencilGroups) {
    const match = group.stencils.find(s => s.type === payload.type && s.preset.name === preset.name);
    if (match) return match;
  }
}

export function createStencilElement({ type, preset }: Stencil, center: Point): CanvasElement {
  return createElement(type, {
    ...preset, x: roundCoord(center.x - preset.width / 2), y: roundCoord(center.y - preset.height / 2),
  });
}
