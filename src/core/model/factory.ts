import { imageSourceError } from './imageSource';
import { isConnectableShape } from '../connectors/anchors';
import type {
  AnchorBinding,
  CanvasElement,
  ConnectorElement,
  DocumentSchema,
  ElementGroup,
  ElementStyle,
  ElementType,
  ImageElement,
  Point,
  TextElement,
} from './types';

const defaults: Record<ElementType, {
  name: string; width: number; height: number; style?: Partial<ElementStyle>;
}> = {
  rect: { name: '矩形', width: 120, height: 80 },
  ellipse: { name: '椭圆', width: 120, height: 80 },
  diamond: { name: '菱形', width: 120, height: 80 },
  cylinder: { name: '数据库', width: 140, height: 100, style: { stroke: '#0F766E', fill: '#CCFBF1' } },
  parallelogram: { name: '输入输出', width: 160, height: 80, style: { stroke: '#1E3A8A', fill: '#DBEAFE' } },
  document: { name: '文档', width: 140, height: 100, style: { stroke: '#334155', fill: '#F1F5F9' } },
  frame: { name: '分组容器', width: 360, height: 220,
    style: { stroke: '#475569', fill: '#F1F5F980', strokeDash: 'dashed' } },
  line: { name: '直线', width: 120, height: 0, style: { fill: 'none' } },
  arrow: { name: '箭头', width: 120, height: 0, style: { fill: 'none' } },
  freehand: { name: '画笔', width: 80, height: 32, style: { fill: 'none' } },
  image: { name: '图片', width: 160, height: 120, style: { stroke: 'none', fill: 'none' } },
  text: { name: '文本', width: 120, height: 32, style: { fill: 'none' } },
};

export function createId(prefix = 'el'): string {
  const words = crypto.getRandomValues(new Uint32Array(4));
  return prefix + '_' + Array.from(words, word => word.toString(16).padStart(8, '0')).join('');
}

export function createDefaultStyle(overrides: Partial<ElementStyle> = {}): ElementStyle {
  return {
    stroke: overrides.stroke ?? '#1E3A8A',
    fill: overrides.fill ?? '#DBEAFE',
    strokeWidth: overrides.strokeWidth ?? 2,
    strokeDash: overrides.strokeDash ?? 'solid',
    opacity: overrides.opacity ?? 1,
    shadow: overrides.shadow ?? false,
  };
}

export function createDefaultDocument(name = '未命名文档'): DocumentSchema {
  return {
    schemaVersion: 1,
    name: name.trim() ? name : '未命名文档',
    updatedAt: new Date().toISOString(),
    canvas: {
      background: '#FFFFFF',
      theme: 'light',
      gridEnabled: true,
      gridSize: 20,
      snapEnabled: true,
    },
    elements: [],
    groups: {},
  };
}

export function createElement(
  type: ElementType,
  partial: Partial<CanvasElement> & { x: number; y: number },
): CanvasElement {
  const { x, y } = partial;
  const width = partial.width ?? defaults[type].width;
  const height = partial.height ?? defaults[type].height;
  const label = 'label' in partial && partial.label ? { label: { ...partial.label } } : {};
  const base = {
    id: partial.id ?? createId(type),
    name: partial.name ?? defaults[type].name,
    groupId: partial.groupId ?? null,
    ...(partial.frameId === undefined ? {} : { frameId: partial.frameId }),
    x, y, width, height,
    rotation: partial.rotation ?? 0,
    visible: partial.visible ?? true,
    locked: partial.locked ?? false,
    style: createDefaultStyle({ ...defaults[type].style, ...partial.style }),
  };

  switch (type) {
    case 'ellipse':
    case 'diamond':
    case 'cylinder':
    case 'document':
      return { ...base, type, ...label };
    case 'rect':
    case 'frame': {
      const radius = 'cornerRadius' in partial ? partial.cornerRadius : undefined;
      return { ...base, type, ...label, cornerRadius: radius ?? (type === 'frame' ? 12 : 0) };
    }
    case 'parallelogram': {
      const ratio = 'skewRatio' in partial ? partial.skewRatio : undefined;
      return { ...base, type, ...label, skewRatio: ratio ?? 0.16 };
    }
    case 'line':
    case 'arrow': {
      const options: Partial<Omit<ConnectorElement, 'type'>> = partial;
      const startPoint = { ...(options.startPoint ?? { x, y }) };
      const endPoint = { ...(options.endPoint ?? { x: x + width, y: y + height }) };
      return {
        ...base, type, ...label,
        width: partial.width ?? Math.abs(endPoint.x - startPoint.x),
        height: partial.height ?? Math.abs(endPoint.y - startPoint.y),
        startPoint, endPoint,
        startBinding: options.startBinding ? { ...options.startBinding } : null,
        endBinding: options.endBinding ? { ...options.endBinding } : null,
        startHead: options.startHead ?? 'none',
        endHead: options.endHead ?? (type === 'arrow' ? 'arrow' : 'none'),
        routeMode: options.routeMode ?? 'straight',
        ...(options.labelOffset === undefined ? {} : { labelOffset: { ...options.labelOffset } }),
      };
    }
    case 'image': {
      const src = 'src' in partial ? partial.src : undefined;
      const error = imageSourceError(src);
      if (error || !src) throw new Error(error ?? '图片缺少数据');
      const options: Partial<Omit<ImageElement, 'type'>> = partial;
      return { ...base, type, src,
        ...(options.originalWidth === undefined ? {} : { originalWidth: options.originalWidth }),
        ...(options.originalHeight === undefined ? {} : { originalHeight: options.originalHeight }),
        ...(options.aspectLocked === undefined ? {} : { aspectLocked: options.aspectLocked }),
      };
    }
    case 'freehand': {
      const points = 'points' in partial ? partial.points : undefined;
      return {
        ...base, type,
        points: points?.length ? points.map(point => ({ ...point })) : [{ x: 0, y: 0 }, { x: width, y: height }],
      };
    }
    case 'text': {
      const options: Partial<Omit<TextElement, 'type'>> = partial;
      return {
        ...base, type,
        text: options.text ?? '文本',
        fontFamily: options.fontFamily ?? 'sans',
        fontSize: options.fontSize ?? 18,
        fontWeight: options.fontWeight ?? 'normal',
        textAlign: options.textAlign ?? 'left',
        color: options.color ?? '#0F172A',
      };
    }
  }
}

export function cloneElementsWithOffset(
  elements: CanvasElement[],
  groups: Record<string, ElementGroup>,
  offset: Point = { x: 16, y: 16 },
): { elements: CanvasElement[]; groups: Record<string, ElementGroup> } {
  const copies = structuredClone(elements);
  const shapeIds = new Map<string, string>();
  const frameIds = new Map<string, string>();
  const groupIds = new Map<string, string>();
  const clonedGroups: Record<string, ElementGroup> = {};

  for (const copy of copies) {
    const id = createId(copy.type);
    if (copy.type === 'frame') frameIds.set(copy.id, id);
    if (isConnectableShape(copy)) {
      shapeIds.set(copy.id, id);
    }
    copy.id = id;
    copy.x += offset.x;
    copy.y += offset.y;

    const groupId = copy.groupId;
    if (groupId !== null && Object.hasOwn(groups, groupId)) {
      let newGroupId = groupIds.get(groupId);
      if (newGroupId === undefined) {
        newGroupId = createId('group');
        groupIds.set(groupId, newGroupId);
        clonedGroups[newGroupId] = { ...structuredClone(groups[groupId]), id: newGroupId };
      }
      copy.groupId = newGroupId;
    } else {
      copy.groupId = null;
    }
  }

  function remapBinding(binding: AnchorBinding | null): AnchorBinding | null {
    if (binding === null) return null;
    const elementId = shapeIds.get(binding.elementId);
    return elementId === undefined ? null : { ...binding, elementId };
  }

  // Resolve after allocating all IDs so a connector may precede its target in Z order.
  for (const copy of copies) {
    if (copy.frameId !== undefined) copy.frameId = copy.frameId === null ? null : frameIds.get(copy.frameId) ?? null;
    if (copy.type === 'line' || copy.type === 'arrow') {
      copy.startPoint = { x: copy.startPoint.x + offset.x, y: copy.startPoint.y + offset.y };
      copy.endPoint = { x: copy.endPoint.x + offset.x, y: copy.endPoint.y + offset.y };
      copy.startBinding = remapBinding(copy.startBinding);
      copy.endBinding = remapBinding(copy.endBinding);
    }
  }
  return { elements: copies, groups: clonedGroups };
}
