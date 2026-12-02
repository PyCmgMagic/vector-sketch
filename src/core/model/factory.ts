import type {
  AnchorBinding,
  CanvasElement,
  ConnectorElement,
  DocumentSchema,
  ElementGroup,
  ElementStyle,
  ElementType,
  Point,
  TextElement,
} from './types';

const defaults: Record<ElementType, { name: string; width: number; height: number }> = {
  rect: { name: '矩形', width: 120, height: 80 },
  ellipse: { name: '椭圆', width: 120, height: 80 },
  diamond: { name: '菱形', width: 120, height: 80 },
  line: { name: '直线', width: 120, height: 0 },
  arrow: { name: '箭头', width: 120, height: 0 },
  freehand: { name: '画笔', width: 80, height: 32 },
  text: { name: '文本', width: 120, height: 32 },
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
  const closedShape = type === 'rect' || type === 'ellipse' || type === 'diamond';
  const base = {
    id: partial.id ?? createId(type),
    name: partial.name ?? defaults[type].name,
    groupId: partial.groupId ?? null,
    x, y, width, height,
    rotation: partial.rotation ?? 0,
    visible: partial.visible ?? true,
    locked: partial.locked ?? false,
    style: createDefaultStyle(closedShape ? partial.style : { fill: 'none', ...partial.style }),
  };

  switch (type) {
    case 'rect':
    case 'ellipse':
    case 'diamond': {
      const label = 'label' in partial && partial.label ? { label: { ...partial.label } } : {};
      if (type === 'rect') {
        const cornerRadius = 'cornerRadius' in partial ? partial.cornerRadius ?? 0 : 0;
        return { ...base, type, ...label, cornerRadius };
      }
      return { ...base, type, ...label };
    }
    case 'line':
    case 'arrow': {
      const options: Partial<Omit<ConnectorElement, 'type'>> = partial;
      const startPoint = { ...(options.startPoint ?? { x, y }) };
      const endPoint = { ...(options.endPoint ?? { x: x + width, y: y + height }) };
      return {
        ...base, type,
        width: partial.width ?? Math.abs(endPoint.x - startPoint.x),
        height: partial.height ?? Math.abs(endPoint.y - startPoint.y),
        startPoint, endPoint,
        startBinding: options.startBinding ? { ...options.startBinding } : null,
        endBinding: options.endBinding ? { ...options.endBinding } : null,
        startHead: options.startHead ?? 'none',
        endHead: options.endHead ?? (type === 'arrow' ? 'arrow' : 'none'),
        routeMode: options.routeMode ?? 'straight',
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
  const groupIds = new Map<string, string>();
  const clonedGroups: Record<string, ElementGroup> = {};

  for (const copy of copies) {
    const id = createId(copy.type);
    if (copy.type === 'rect' || copy.type === 'ellipse' || copy.type === 'diamond') {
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
    return elementId === undefined ? null : { elementId, side: binding.side };
  }

  // Resolve after allocating all IDs so a connector may precede its target in Z order.
  for (const copy of copies) {
    if (copy.type === 'line' || copy.type === 'arrow') {
      copy.startPoint = { x: copy.startPoint.x + offset.x, y: copy.startPoint.y + offset.y };
      copy.endPoint = { x: copy.endPoint.x + offset.x, y: copy.endPoint.y + offset.y };
      copy.startBinding = remapBinding(copy.startBinding);
      copy.endBinding = remapBinding(copy.endBinding);
    }
  }
  return { elements: copies, groups: clonedGroups };
}
