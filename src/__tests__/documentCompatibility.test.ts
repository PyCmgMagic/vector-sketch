import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDefaultDocument, createElement } from '../core/model/factory';
import { validateDocument } from '../core/model/validator';
import { deserializeDocument, serializeDocument } from '../core/io/serializer';

afterEach(() => vi.unstubAllGlobals());

describe('文档入口兼容性', () => {
  it('经过打开、编辑、撤销与保存后保留惰性 JSON 扩展数据', async () => {
    vi.stubGlobal('localStorage', undefined);
    vi.resetModules();
    const { useEditorStore } = await import('../store/useEditorStore');
    const doc = {
      ...createDefaultDocument(),
      extensionProbe: { producer: '课程工具', revision: 2, tags: ['实验', null] },
      elements: [{ ...createElement('rect', { x: 30, y: 50 }), extensionProbe: { meaning: '输入' } }],
    };
    const parsed = deserializeDocument(JSON.stringify(doc));
    if (!parsed.ok) throw new Error(parsed.error);
    useEditorStore.getState().loadDocument(parsed.data);
    useEditorStore.getState().updateElements([doc.elements[0].id], el => ({ ...el, x: 70 }));
    useEditorStore.getState().undo();
    const saved = JSON.parse(serializeDocument(useEditorStore.getState().document));
    expect(saved.extensionProbe).toEqual(doc.extensionProbe);
    expect(saved.elements[0].extensionProbe).toEqual(doc.elements[0].extensionProbe);
    expect(saved.elements[0].x).toBe(30);
    // Validation detaches imported data; a caller cannot mutate the loaded doc.
    doc.extensionProbe.tags[0] = '被修改';
    expect(saved.extensionProbe.tags[0]).toBe('实验');
    useEditorStore.getState().loadDocument({ ...createDefaultDocument('另一个项目'),
      metadataOnlyInSecond: '不能污染第一个项目',
    } as ReturnType<typeof createDefaultDocument>);
    useEditorStore.getState().undo();
    const restored = JSON.parse(serializeDocument(useEditorStore.getState().document));
    expect(restored.extensionProbe).toEqual(saved.extensionProbe);
    expect(restored).not.toHaveProperty('metadataOnlyInSecond');
    useEditorStore.getState().redo();
    const second = JSON.parse(serializeDocument(useEditorStore.getState().document));
    expect(second.metadataOnlyInSecond).toBe('不能污染第一个项目');
    expect(second).not.toHaveProperty('extensionProbe');
  });

  it('拒绝不可序列化的扩展，已验证的核心字段不被扩展替换', () => {
    for (const metadata of [Infinity, () => null, new Date(), { get secret() { return 1; } }]) {
      expect(validateDocument({ ...createDefaultDocument(), metadata }).ok).toBe(false);
    }
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    expect(validateDocument({ ...createDefaultDocument(), cycle }).ok).toBe(false);
    const raw = JSON.parse(JSON.stringify(createDefaultDocument()).replace('{', '{"__proto__":{"polluted":true},'));
    const result = validateDocument(JSON.parse(JSON.stringify(raw)));
    expect(result.ok).toBe(true);
    if (result.ok) expect(Object.hasOwn(result.data, '__proto__')).toBe(true);
    expect(Object.hasOwn({}, 'polluted')).toBe(false);
    expect(validateDocument({ ...raw, name: 42 }).ok).toBe(false);
  });

  it('接受旧图片并往返新的比例与标签设置，拒绝无效尺寸', () => {
    const src = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jA1cAAAAASUVORK5CYII=';
    const image = createElement('image', { x: 0, y: 0, src, originalWidth: 200, originalHeight: 100, aspectLocked: true });
    const rect = createElement('rect', { x: 240, y: 0,
      label: { text: '处理', fontFamily: 'sans', fontSize: 18, color: '#123456', padding: 8, maxWidth: 180 } });
    const doc = { ...createDefaultDocument(), elements: [image, rect] };
    expect(deserializeDocument(serializeDocument(doc))).toEqual({ ok: true, data: doc });
    for (const patch of [{ originalWidth: 0 }, { originalHeight: -10 }, { aspectLocked: 'yes' }]) {
      expect(validateDocument({ ...doc, elements: [{ ...image, ...patch }] }).ok).toBe(false);
    }
    for (const patch of [{ padding: -1 }, { maxWidth: 0 }]) {
      expect(validateDocument({ ...doc, elements: [{ ...rect,
        label: { text: 'x', fontFamily: 'sans', fontSize: 18, color: '#000', ...patch },
      }] }).ok).toBe(false);
    }
  });

  it('未知数组不执行访问器或自定义迭代器', () => {
    const getter = vi.fn(() => '不能执行');
    const array = Object.defineProperty([], '0', { get: getter, enumerable: true });
    expect(validateDocument({ ...createDefaultDocument(), metadata: array }).ok).toBe(false);
    expect(getter).not.toHaveBeenCalled();
    const items = ['原始值'];
    const iterator = vi.fn(function* () { yield '替换值'; });
    Object.defineProperty(items, Symbol.iterator, { value: iterator });
    const result = validateDocument({ ...createDefaultDocument(), metadata: items });
    expect(result.ok).toBe(true);
    if (result.ok) expect(JSON.parse(serializeDocument(result.data)).metadata).toEqual(['原始值']);
    expect(iterator).not.toHaveBeenCalled();
    expect(validateDocument({ ...createDefaultDocument(), metadata: new Array(2) }).ok).toBe(false);
  });
});
