import { describe, expect, it } from 'vitest';
import {
  cloneElementsWithOffset, createDefaultDocument, createDefaultStyle, createElement, createId,
} from '../core/model/factory';
import { deserializeDocument, serializeDocument } from '../core/io/serializer';
import { imageSourceError, isImageMimeType, MAX_IMAGE_BYTES } from '../core/model/imageSource';
import type { ElementGroup, ElementType } from '../core/model/types';
import { validateDocument } from '../core/model/validator';

const newShapes = ['cylinder', 'parallelogram', 'document', 'frame'] as const;
const types: ElementType[] = ['rect', 'ellipse', 'diamond', ...newShapes, 'line', 'arrow', 'freehand', 'text'];
const position = { x: -12, y: 7.5 };
const label = { text: '输入', fontFamily: 'serif', fontSize: 16, color: '#123456' } as const;
const group: ElementGroup = { id: 'g', name: '流程', collapsed: false };
const documentWith = (...elements: unknown[]) => ({ ...createDefaultDocument(), elements });

function expectInvalid(raw: unknown) {
  const result = validateDocument(raw);
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error).toMatch(/[\u4e00-\u9fff]/u);
}

describe('模型工厂', () => {
  it('创建具备独立容器、默认网格及时间戳的文档', () => {
    const first = createDefaultDocument('流程 A');
    const second = createDefaultDocument();
    expect(first.name).toBe('流程 A');
    expect(second.name.trim()).not.toBe('');
    expect(first.canvas).toMatchObject({ gridSize: 20, theme: 'light' });
    expect(Number.isFinite(Date.parse(first.updatedAt))).toBe(true);
    first.elements.push(createElement('rect', position));
    first.groups.g = group;
    first.canvas.gridSize = 32;
    expect(second).toMatchObject({ schemaVersion: 1, elements: [], groups: {}, canvas: { gridSize: 20 } });
    expect(validateDocument(second)).toEqual({ ok: true, data: second });
  });

  it('批量生成唯一 ID 并保留调用方指定的前缀', () => {
    const ids = Array.from({ length: 512 }, () => createId('shape'));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every(id => id.startsWith('shape'))).toBe(true);
    expect(createId().length).toBeGreaterThan(0);
  });

  it('独立创建样式，接受零透明度与无填充', () => {
    const initial = createDefaultStyle();
    const style = createDefaultStyle({ opacity: 0, fill: 'none' });
    expect(style).toEqual({ ...initial, opacity: 0, fill: 'none' });
    style.stroke = 'red';
    expect(createDefaultStyle()).toEqual(initial);
  });

  it.each(types)('仅提供位置即可创建可序列化的 %s', type => {
    const el = createElement(type, position);
    expect(el).toMatchObject({ type, ...position, groupId: null, visible: true, locked: false });
    expect(el.name.trim()).not.toBe('');
    const doc = documentWith(el);
    const raw: unknown = JSON.parse(JSON.stringify(doc));
    expect(validateDocument(raw)).toEqual({ ok: true, data: doc });
  });

  it('默认连线使用世界坐标，只有箭头带有终点箭头', () => {
    for (const type of ['line', 'arrow'] as const) {
      const el = createElement(type, position);
      expect(el).toMatchObject({
        startPoint: position, endPoint: { x: el.x + el.width, y: el.y + el.height },
        startBinding: null, endBinding: null, startHead: 'none', endHead: type === 'arrow' ? 'arrow' : 'none',
      });
    }
  });

  it('保留显式传入的共有字段和专属字段，包括空文本与零值', () => {
    const rect = { ...position, id: 'box', visible: false, locked: true, rotation: -45, cornerRadius: 0, label };
    const text = { ...position, text: '', fontFamily: 'mono', fontWeight: 'bold', textAlign: 'right',
      fontSize: 24, color: 'black' } as const;
    const connector = { ...position, startPoint: position, endPoint: { x: 32, y: position.y },
      height: 0, startBinding: { elementId: 'box', side: 'right' }, startHead: 'dot',
      endHead: 'none', routeMode: 'orthogonal' } as const;
    expect(createElement('rect', rect)).toMatchObject(rect);
    expect(createElement('text', text)).toMatchObject(text);
    expect(createElement('arrow', connector)).toMatchObject(connector);
  });
});

describe('选区克隆', () => {
  it('保留层序，重映射共享分组和内部锚点，解绑外部锚点', () => {
    const box = createElement('rect', { ...position, id: 'box', groupId: 'g', label });
    const arrow = createElement('arrow', {
      ...position, id: 'edge', groupId: 'g', startPoint: position, endPoint: { x: 60, y: -2 },
      startBinding: { elementId: 'box', side: 'left' }, endBinding: { elementId: 'outside', side: 'top' },
    });
    const line = createElement('line', {
      ...position, startPoint: { x: 1, y: 3 }, endPoint: position,
      startBinding: { elementId: 'outside', side: 'bottom' }, endBinding: { elementId: 'box', side: 'top' },
    });
    const pen = createElement('freehand', { ...position, points: [{ x: 4, y: 3 }, { x: 7, y: 0 }] });
    const elements = [arrow, line, box, pen];
    const groups = { g: { ...group }, unrelated: { ...group, id: 'unrelated' } };
    const original = structuredClone({ elements, groups });
    const clones = cloneElementsWithOffset(elements, groups, { x: -5, y: 2 });
    const [a, l, b, p] = clones.elements;
    expect(clones.elements.map(el => el.type)).toEqual(elements.map(el => el.type));
    expect(new Set([...elements, ...clones.elements].map(el => el.id)).size).toBe(8);
    expect(clones.elements.map(el => [el.x, el.y])).toEqual(elements.map(el => [el.x - 5, el.y + 2]));
    expect(b.groupId).toEqual(expect.any(String));
    expect(b.groupId).not.toBe('g');
    if (b.groupId === null || b.type !== 'rect' || !b.label || p.type !== 'freehand') {
      throw new Error('克隆后的元素缺少分组、标签或点列');
    }
    expect(clones.groups).toEqual({ [b.groupId]: { ...group, id: b.groupId } });
    expect(a).toMatchObject({ groupId: b.groupId, startBinding: { elementId: b.id, side: 'left' },
      endBinding: null, startPoint: { x: -17, y: 9.5 }, endPoint: { x: 55, y: 0 } });
    expect(l).toMatchObject({ groupId: null, startBinding: null, endBinding: { elementId: b.id, side: 'top' },
      startPoint: { x: -4, y: 5 }, endPoint: { x: -17, y: 9.5 } });
    expect(p.points).toEqual([{ x: 4, y: 3 }, { x: 7, y: 0 }]);
    const doc = { ...createDefaultDocument(), ...clones };
    expect(validateDocument(doc)).toEqual({ ok: true, data: doc });

    clones.groups[b.groupId].collapsed = true;
    b.style.opacity = 0;
    b.label.text = '副本';
    p.points[0].x = 100;
    expect({ elements, groups }).toEqual(original);
  });

  it('支持空选区、默认 16 像素偏移及原位克隆', () => {
    expect(cloneElementsWithOffset([], { g: group })).toEqual({ elements: [], groups: {} });
    const elements = [createElement('ellipse', position)];
    expect(cloneElementsWithOffset(elements, {}).elements[0]).toMatchObject({ x: 4, y: 23.5 });
    expect(cloneElementsWithOffset(elements, {}, { x: 0, y: 0 }).elements[0]).toMatchObject(position);
  });
});

describe('文档校验', () => {
  it('接受线宽和透明度边界、零高度连线、空文本以及后置的锚点目标', () => {
    const box = createElement('ellipse', { ...position, id: 'box', groupId: 'g', label });
    const edge = createElement('line', { ...position, height: 0, endBinding: { elementId: 'box', side: 'bottom' },
      style: createDefaultStyle({ strokeWidth: 1, opacity: 0, fill: 'none' }) });
    const text = createElement('text', { ...position, text: '', style: createDefaultStyle({ strokeWidth: 16, opacity: 1 }) });
    const doc = { ...documentWith(edge, text, box), groups: { g: group } };
    expect(validateDocument(doc)).toEqual({ ok: true, data: doc });
  });

  it.each([null, 42, false, [], {}, '{', new Date()])('拒绝非文档输入 %#', raw => expectInvalid(raw));

  it('读取异常时返回中文错误', () => {
    expectInvalid(new Proxy(createDefaultDocument(), { get() { throw new Error('unreadable'); } }));
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    expectInvalid(new Proxy(createDefaultDocument(), { get() { throw revoked.proxy; } }));
  });

  it('逐索引校验元素和点列，包括稀疏数组中的空位', () => {
    expectInvalid({ ...createDefaultDocument(), elements: new Array<unknown>(1) });
    expectInvalid(documentWith({ ...createElement('freehand', position), points: new Array<unknown>(2) }));
    const elements = [null];
    Object.defineProperty(elements, Symbol.iterator, { value: Array.prototype.values.bind([]) });
    expectInvalid({ ...createDefaultDocument(), elements });
  });

  it.each([
    { schemaVersion: '1' }, { schemaVersion: 2 }, { name: null }, { updatedAt: '无效日期' },
    { canvas: null }, { groups: [] }, { groups: null }, { elements: {} }, { elements: [null] },
  ])('拒绝文档字段错误 %#', patch => expectInvalid({ ...createDefaultDocument(), ...patch }));

  it.each([
    { background: null }, { theme: 'unknown' }, { gridEnabled: 1 }, { gridSize: 0 },
    { gridSize: -1 }, { gridSize: Infinity }, { snapEnabled: 'on' },
  ])('拒绝画布设置错误 %#', patch => {
    const doc = createDefaultDocument();
    expectInvalid({ ...doc, canvas: { ...doc.canvas, ...patch } });
  });

  it.each([
    { id: '' }, { type: 'unknown' }, { name: 42 }, { groupId: false }, { visible: 1 }, { locked: null },
    { x: NaN }, { y: -Infinity }, { width: -1 }, { height: Infinity }, { rotation: '45' }, { style: [] },
  ])('拒绝元素基本字段错误 %#', patch => {
    expectInvalid(documentWith({ ...createElement('diamond', position), ...patch }));
  });

  it.each([
    { stroke: null }, { fill: false }, { strokeWidth: 0 }, { strokeWidth: 17 }, { strokeWidth: NaN },
    { strokeDash: 'dash' }, { opacity: -0.01 }, { opacity: 1.01 }, { opacity: Infinity },
  ])('拒绝样式错误 %#', patch => {
    const el = createElement('rect', position);
    expectInvalid(documentWith({ ...el, style: { ...el.style, ...patch } }));
  });

  const invalidVariants: [ElementType, Record<string, unknown>][] = [
    ['rect', { cornerRadius: -1 }], ['rect', { cornerRadius: NaN }],
    ['ellipse', { label: { ...label, fontSize: 0 } }], ['diamond', { label: { ...label, text: false } }],
    ['rect', { label: { ...label, fontFamily: 'other' } }], ['rect', { label: { ...label, color: null } }],
    ['arrow', { startPoint: { x: 0 } }], ['line', { endPoint: { x: 0, y: Infinity } }],
    ['line', { startBinding: { elementId: 'box', side: 'middle' } }], ['arrow', { endBinding: {} }],
    ['line', { startHead: 'square' }], ['arrow', { endHead: null }], ['arrow', { routeMode: 'curve' }],
    ['freehand', { points: [] }], ['freehand', { points: [{ x: NaN, y: 0 }] }],
    ['text', { text: 1 }], ['text', { fontFamily: 'unknown' }], ['text', { fontSize: -1 }],
    ['text', { fontWeight: 'light' }], ['text', { textAlign: 'bottom' }], ['text', { color: null }],
  ];
  it.each(invalidVariants)('拒绝 %s 的非法专属字段 %#', (type, patch) => {
    expectInvalid(documentWith({ ...createElement(type, position), ...patch }));
  });

  it.each(types)('逐一删除 %s 必需字段时均报告错误', type => {
    const element = createElement(type, position);
    for (const key of Object.keys(element).filter(key => key !== 'label' && key !== 'skewRatio')) {
      const incomplete: Record<string, unknown> = { ...element };
      delete incomplete[key];
      expectInvalid(documentWith(incomplete));
    }
  });

  it('拒绝重复元素 ID、缺失分组和非法的分组记录', () => {
    const box = createElement('ellipse', position);
    expectInvalid(documentWith(box, box));
    expectInvalid(documentWith({ ...box, groupId: 'missing' }));
    for (const invalid of [null, {}, { ...group, id: 'other' }, { ...group, name: 1 }, { ...group, collapsed: 1 }]) {
      expectInvalid({ ...createDefaultDocument(), groups: { g: invalid } });
    }
  });

  it('拒绝绑定到缺失元素或独立文本', () => {
    const edge = createElement('arrow', { ...position, endBinding: { elementId: 'target', side: 'top' } });
    expectInvalid(documentWith(edge));
    const target = createElement('text', { ...position, id: 'target' });
    expectInvalid(documentWith(edge, target));
  });
});

describe('V2 模型与 JSON 兼容性', () => {
  it('保留旧文件缺省的阴影和标签，以及已保存的扩展字段', () => {
    const rect = createElement('rect', position);
    delete rect.style.shadow;
    const doc = documentWith({ ...rect, extension: 'V1' });
    expect(deserializeDocument(JSON.stringify(doc))).toStrictEqual({ ok: true, data: doc });
    expect(validateDocument(doc)).toStrictEqual({ ok: true, data: doc });
  });

  it.each(newShapes)('%s 支持标签、阴影、绑定及带锚点的副本往返', type => {
    const shape = createElement(type, { ...position, label, style: createDefaultStyle({ shadow: true }) });
    const edge = createElement('arrow', { ...position, label, routeMode: 'curved',
      endBinding: { elementId: shape.id, side: 'top' } });
    const doc = { ...createDefaultDocument(), elements: [edge, shape] };
    expect(validateDocument(doc)).toStrictEqual({ ok: true, data: doc });
    expect(deserializeDocument(serializeDocument(doc))).toStrictEqual({ ok: true, data: doc });
    const [edgeCopy, shapeCopy] = cloneElementsWithOffset(doc.elements, {}).elements;
    expect(shapeCopy.id).not.toBe(shape.id);
    expect(edgeCopy).toMatchObject({ endBinding: { elementId: shapeCopy.id, side: 'top' }, label });
  });

  it('保留平行四边形的缺省及零斜率，分组容器使用虚线和半透明底色', () => {
    const shape = createElement('parallelogram', position);
    expect(shape).toMatchObject({ skewRatio: 0.16 });
    if (shape.type !== 'parallelogram') throw new Error('元素类型错误');
    delete shape.skewRatio;
    const doc = documentWith(shape);
    expect(validateDocument(doc)).toStrictEqual({ ok: true, data: doc });
    expect(createElement('parallelogram', { ...position, skewRatio: 0 })).toMatchObject({ skewRatio: 0 });
    expect(createElement('frame', position)).toMatchObject({
      cornerRadius: 12, style: { strokeDash: 'dashed', shadow: false, fill: '#F1F5F980' },
    });
  });

  it.each([
    { type: 'rect', style: { ...createDefaultStyle(), shadow: 1 } },
    { type: 'frame', cornerRadius: '12' },
    { type: 'parallelogram', skewRatio: '0.2' },
    { type: 'arrow', label: { ...label, fontSize: 0 } },
  ] as const)('文件导入和模型校验均拒绝格式错误的 $type', patch => {
    const doc = documentWith({ ...createElement(patch.type, position), ...patch });
    expectInvalid(doc);
    expect(deserializeDocument(JSON.stringify(doc)).ok).toBe(false);
  });
});


describe('embedded image elements', () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jA1cAAAAASUVORK5CYII=';

  it('preserves embedded bytes, geometry and layer membership in files and duplicates', () => {
    const image = createElement('image', { src: png, x: -10, y: 20, width: 160, height: 80, rotation: 35 });
    const doc = { ...createDefaultDocument(), elements: [image] };
    expect(deserializeDocument(serializeDocument(doc))).toEqual({ ok: true, data: doc });
    const [copy] = cloneElementsWithOffset(doc.elements, {}).elements;
    expect(copy).toMatchObject({ type: 'image', src: png, x: 6, y: 36, width: 160, height: 80, rotation: 35 });
    expect(copy.id).not.toBe(image.id);
  });

  it('checks the decoded 5 MiB boundary without recursively matching the base64 string', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><circle r="1"/></svg>';
    const bytes = svg.padEnd(MAX_IMAGE_BYTES, ' ');
    expect(imageSourceError('data:image/svg+xml;base64,' + btoa(bytes))).toBeNull();
    expect(imageSourceError('data:image/svg+xml;base64,' + btoa(bytes + ' '))).toMatch(/5 MiB/);
    expect(isImageMimeType('image/svg+xml;charset=utf-8')).toBe(true);
  });

  it.each(['https://example.org/a.png', 'data:text/plain;base64,YQ==',
    'data:image/png;base64,not-an-image', 'data:image/png;base64,aGVsbG8='])('rejects a non-image source: %s', src => {
    expect(() => createElement('image', { src, x: 0, y: 0 })).toThrow();
    const invalid = { ...createElement('image', { src: png, x: 0, y: 0 }), type: 'image' as const, src };
    const doc = { ...createDefaultDocument(), elements: [invalid] };
    expect(deserializeDocument(JSON.stringify(doc)).ok).toBe(false);
    expect(() => serializeDocument(doc)).toThrow();
  });
});

describe('坐标范围', () => {
  it('拒绝超出安全范围的坐标与尺寸，避免正交连线计算卡死', async () => {
    const { validateDocument } = await import('../core/model/validator');
    const rect = (id: string, x: number, size = 100) => ({ id, type: 'rect', name: id, groupId: null, x, y: x, width: size, height: size,
      rotation: 0, visible: true, locked: false, cornerRadius: 0,
      style: { stroke: '#000000', fill: '#FFFFFF', strokeWidth: 2, strokeDash: 'solid', opacity: 1 } });
    const doc = (elements: unknown[]) => ({ schemaVersion: 1, name: 'x', updatedAt: '2026-12-05T00:00:00Z',
      canvas: { background: '#FFFFFF', theme: 'light', gridEnabled: false, gridSize: 20, snapEnabled: false }, elements, groups: {} });
    expect(validateDocument(doc([rect('a', 1e200)])).ok).toBe(false);
    expect(validateDocument(doc([rect('a', 0, 1e300)])).ok).toBe(false);
    expect(validateDocument(doc([rect('a', -9_000_000)])).ok).toBe(true);
  });
});
