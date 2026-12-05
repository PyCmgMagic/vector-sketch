import { imageSourceError } from './imageSource';
import { preserveJsonExtensions } from './jsonExtensions';
import { isConnectableShape } from '../connectors/anchors';
import type {
  AnchorBinding, CanvasElement, CanvasSettings, DocumentSchema, ElementGroup,
  ElementStyle, Point, ShapeLabel,
} from './types';

export type ValidationResult<T> = { ok: true; data: T } | { ok: false; error: string };

type Reader<T> = (value: unknown, path: string) => T;

class InvalidField extends Error {
  #reason = this.message;

  static describe(cause: unknown): string {
    // A getter can throw a revoked Proxy. A private brand check never invokes its traps.
    return typeof cause === 'object' && cause !== null && #reason in cause
      ? cause.#reason
      : '文档含有无法读取的字段';
  }
}

function invalid(path: string, reason: string): never {
  throw new InvalidField(`${path}：${reason}`);
}

function record(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return invalid(path, '应为对象');
  }
  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype !== null && Object.getPrototypeOf(prototype) !== null) return invalid(path, '应为普通对象');
  return value as Record<string, unknown>;
}

function fields(value: unknown, path: string) {
  const object = record(value, path);
  return <T>(key: string, read: Reader<T>): T =>
    read(Object.hasOwn(object, key) ? object[key] : undefined, `${path}.${key}`);
}

const string: Reader<string> = (v, p) => typeof v === 'string' ? v : invalid(p, '应为字符串');
const nonBlank: Reader<string> = (v, p) =>
  typeof v === 'string' && v.trim().length > 0 ? v : invalid(p, '应为非空字符串');
const boolean: Reader<boolean> = (v, p) => typeof v === 'boolean' ? v : invalid(p, '应为布尔值');
const finite: Reader<number> = (v, p) =>
  typeof v === 'number' && Number.isFinite(v) ? v : invalid(p, '应为有限数值');
const nonNegative: Reader<number> = (v, p) => {
  const n = finite(v, p);
  return n >= 0 ? n : invalid(p, '不能为负数');
};
/** Canvas coordinates beyond this magnitude lose float precision and stall connector routing. */
export const MAX_CANVAS_COORDINATE = 1e7;
const coordinate: Reader<number> = (v, p) => {
  const n = finite(v, p);
  return Math.abs(n) <= MAX_CANVAS_COORDINATE ? n : invalid(p, `绝对值不能超过 ${MAX_CANVAS_COORDINATE}`);
};
const extent: Reader<number> = (v, p) => {
  const n = coordinate(v, p);
  return n >= 0 ? n : invalid(p, '不能为负数');
};
const positive: Reader<number> = (v, p) => {
  const n = finite(v, p);
  return n > 0 ? n : invalid(p, '必须大于零');
};

function inRange(min: number, max: number): Reader<number> {
  return (v, p) => {
    const n = finite(v, p);
    return min <= n && n <= max ? n : invalid(p, `应在 ${min} 到 ${max} 之间`);
  };
}

function choice<T extends string>(...allowed: T[]): Reader<T> {
  return (v, p) => allowed.find(item => item === v) ?? invalid(p, `应为 ${allowed.join('、')} 之一`);
}

function nullable<T>(read: Reader<T>): Reader<T | null> {
  return (v, p) => v === null ? null : read(v, p);
}

function optional<T>(read: Reader<T>): Reader<T | undefined> {
  return (value, path) => value === undefined ? undefined : read(value, path);
}

function arrayOf<T>(read: Reader<T>): Reader<T[]> {
  return (value, path) => {
    if (!Array.isArray(value)) return invalid(path, '应为数组');
    const items: unknown[] = value;
    const length = items.length;
    if (!Number.isSafeInteger(length) || length < 0) return invalid(path, '数组长度无效');
    const result: T[] = [];
    for (let i = 0; i < length; i++) {
      const itemPath = `${path}[${i}]`;
      if (!Object.hasOwn(items, i)) return invalid(itemPath, '缺少数组项');
      result.push(read(items[i], itemPath));
    }
    return result;
  };
}

const elementType = choice('rect', 'ellipse', 'diamond', 'cylinder', 'parallelogram', 'document', 'frame',
  'line', 'arrow', 'freehand', 'text', 'image');
const fontFamily = choice('sans', 'serif', 'mono');
const arrowHead = choice('none', 'arrow', 'dot');

function point(value: unknown, path: string): Point {
  const field = fields(value, path);
  return { x: field('x', coordinate), y: field('y', coordinate) };
}

function style(value: unknown, path: string): ElementStyle {
  const field = fields(value, path);
  const shadow = field('shadow', optional(boolean));
  return {
    stroke: field('stroke', nonBlank),
    fill: field('fill', nonBlank),
    strokeWidth: field('strokeWidth', inRange(1, 16)),
    strokeDash: field('strokeDash', choice('solid', 'dashed', 'dotted')),
    opacity: field('opacity', inRange(0, 1)),
    ...(shadow === undefined ? {} : { shadow }),
  };
}

function label(value: unknown, path: string): ShapeLabel {
  const field = fields(value, path);
  const padding = field('padding', optional(nonNegative));
  const maxWidth = field('maxWidth', optional(positive));
  return {
    text: field('text', string),
    fontFamily: field('fontFamily', fontFamily),
    fontSize: field('fontSize', positive),
    color: field('color', nonBlank),
    ...(padding === undefined ? {} : { padding }),
    ...(maxWidth === undefined ? {} : { maxWidth }),
  };
}

function binding(value: unknown, path: string): AnchorBinding {
  const field = fields(value, path);
  return {
    elementId: field('elementId', nonBlank),
    side: field('side', choice('top', 'right', 'bottom', 'left')),
  };
}

function element(value: unknown, path: string): CanvasElement {
  const field = fields(value, path);
  const type = field('type', elementType);
  const frameId = field('frameId', optional(nullable(nonBlank)));
  const base = {
    id: field('id', nonBlank),
    name: field('name', nonBlank),
    groupId: field('groupId', nullable(nonBlank)),
    ...(frameId === undefined ? {} : { frameId }),
    x: field('x', coordinate),
    y: field('y', coordinate),
    width: field('width', extent),
    height: field('height', extent),
    rotation: field('rotation', finite),
    visible: field('visible', boolean),
    locked: field('locked', boolean),
    style: field('style', style),
  };
  switch (type) {
    case 'rect':
    case 'ellipse':
    case 'diamond':
    case 'cylinder':
    case 'document':
    case 'frame':
    case 'parallelogram': {
      const shapeLabel = field('label', optional(label));
      const shape = shapeLabel === undefined ? base : { ...base, label: shapeLabel };
      if (type === 'rect' || type === 'frame') {
        return { ...shape, type, cornerRadius: field('cornerRadius', nonNegative) };
      }
      if (type === 'parallelogram') {
        const skewRatio = field('skewRatio', optional(finite));
        return { ...shape, type, ...(skewRatio === undefined ? {} : { skewRatio }) };
      }
      return { ...shape, type };
    }
    case 'line':
    case 'arrow': {
      const connectorLabel = field('label', optional(label));
      const labelOffset = field('labelOffset', optional(point));
      return {
        ...base, type,
        ...(connectorLabel === undefined ? {} : { label: connectorLabel }),
        ...(labelOffset === undefined ? {} : { labelOffset }),
        startPoint: field('startPoint', point),
        endPoint: field('endPoint', point),
        startBinding: field('startBinding', nullable(binding)),
        endBinding: field('endBinding', nullable(binding)),
        startHead: field('startHead', arrowHead),
        endHead: field('endHead', arrowHead),
        routeMode: field('routeMode', choice('straight', 'orthogonal', 'curved')),
      };
    }
    case 'freehand': {
      const points = field('points', arrayOf(point));
      if (points.length === 0) return invalid(`${path}.points`, '画笔至少需要一个点');
      return { ...base, type, points };
    }
    case 'image': {
      const originalWidth = field('originalWidth', optional(positive));
      const originalHeight = field('originalHeight', optional(positive));
      const aspectLocked = field('aspectLocked', optional(boolean));
      return { ...base, type, src: field('src', (v, path) => {
        const src = string(v, path);
        const error = imageSourceError(src);
        return error ? invalid(path, error) : src;
      }),
      ...(originalWidth === undefined ? {} : { originalWidth }),
      ...(originalHeight === undefined ? {} : { originalHeight }),
      ...(aspectLocked === undefined ? {} : { aspectLocked }),
      };
    }
    case 'text':
      return {
        ...base, type,
        text: field('text', string),
        fontFamily: field('fontFamily', fontFamily),
        fontSize: field('fontSize', positive),
        fontWeight: field('fontWeight', choice('normal', 'bold')),
        textAlign: field('textAlign', choice('left', 'center', 'right')),
        color: field('color', nonBlank),
      };
  }
}

function canvas(value: unknown, path: string): CanvasSettings {
  const field = fields(value, path);
  return {
    background: field('background', nonBlank),
    theme: field('theme', choice('light', 'dark')),
    gridEnabled: field('gridEnabled', boolean),
    gridSize: field('gridSize', positive),
    snapEnabled: field('snapEnabled', boolean),
  };
}

function groups(value: unknown, path: string): Record<string, ElementGroup> {
  const entries = Object.entries(record(value, path));
  return Object.fromEntries(entries.map(([key, group]): [string, ElementGroup] => {
    const groupPath = `${path}[${JSON.stringify(key)}]`;
    const field = fields(group, groupPath);
    const id = field('id', nonBlank);
    if (id !== key) return invalid(`${groupPath}.id`, '分组编号必须与字典键相同');
    return [id, { id, name: field('name', nonBlank), collapsed: field('collapsed', boolean) }];
  }));
}

function checkReferences(doc: DocumentSchema): void {
  const ids = new Set<string>();
  const shapes = new Set<string>();
  const frames = new Set(doc.elements.filter(el => el.type === 'frame').map(el => el.id));
  for (const [i, el] of doc.elements.entries()) {
    const path = `文档.elements[${i}]`;
    if (ids.has(el.id)) invalid(`${path}.id`, '元素编号重复');
    ids.add(el.id);
    if (isConnectableShape(el)) shapes.add(el.id);
    if (el.frameId !== undefined && el.frameId !== null) {
      if (el.type === 'frame') invalid(`${path}.frameId`, '容器不能嵌套或归属自身');
      if (!frames.has(el.frameId)) invalid(`${path}.frameId`, '所属容器不存在');
    }
    if (el.groupId !== null && !Object.hasOwn(doc.groups, el.groupId)) {
      invalid(`${path}.groupId`, '引用的分组不存在');
    }
  }
  for (const [i, el] of doc.elements.entries()) {
    if (el.type !== 'line' && el.type !== 'arrow') continue;
    for (const key of ['startBinding', 'endBinding'] as const) {
      const anchor = el[key];
      if (anchor !== null && !shapes.has(anchor.elementId)) {
        invalid(`文档.elements[${i}].${key}.elementId`, '绑定目标必须是文档中存在的可连接图形');
      }
    }
  }
}

export function validateDocument(raw: unknown): ValidationResult<DocumentSchema> {
  try {
    const field = fields(raw, '文档');
    const data: DocumentSchema = {
      schemaVersion: field('schemaVersion', (v, p) => v === 1 ? 1 : invalid(p, '仅支持版本 1')),
      name: field('name', nonBlank),
      updatedAt: field('updatedAt', (v, p) =>
        typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : invalid(p, '应为有效日期字符串')),
      canvas: field('canvas', canvas),
      elements: field('elements', arrayOf(element)),
      groups: field('groups', groups),
    };
    checkReferences(data);
    return { ok: true, data: preserveJsonExtensions(raw, data) };
  } catch (err) {
    return { ok: false, error: InvalidField.describe(err) };
  }
}
