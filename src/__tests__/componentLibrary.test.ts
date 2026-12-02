import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIBRARY_KEY, parseLibrary, serializeLibrary } from '../core/fragments/componentLibrary';
import { captureFragment } from '../core/fragments/vectorFragment';
import { createDefaultDocument, createElement } from '../core/model/factory';

const fragment = () => captureFragment({ ...createDefaultDocument(), elements: [createElement('rect', { id: 'shape', x: 0, y: 0 })] }, ['shape'])!;

describe('持久化个人组件库', () => {
  let storage: Map<string, string>;
  let getLibrary: typeof import('../store/useComponentLibraryStore').useComponentLibraryStore.getState;
  beforeEach(async () => {
    vi.resetModules(); storage = new Map();
    vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, text: string) => { storage.set(key, text); } });
    getLibrary = (await import('../store/useComponentLibraryStore')).useComponentLibraryStore.getState;
    getLibrary().hydrate();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('保存、重命名、重新载入、导出和删除保持同一份可编辑片段', async () => {
    const selected = fragment();
    expect(getLibrary().add('流程入口', selected)).toEqual({ ok: true });
    selected.elements[0].style.fill = '#000000';
    expect(getLibrary().items[0].fragment.elements[0].style.fill).not.toBe('#000000');
    const id = getLibrary().items[0].id;
    expect(getLibrary().rename(id, '  已重命名  ')).toEqual({ ok: true });
    const bundle = serializeLibrary(getLibrary().items);
    vi.resetModules();
    getLibrary = (await import('../store/useComponentLibraryStore')).useComponentLibraryStore.getState;
    getLibrary().hydrate();
    expect(getLibrary().items[0].name).toBe('已重命名');
    expect(getLibrary().remove(id)).toEqual({ ok: true });
    expect(getLibrary().items).toHaveLength(0);
    expect(getLibrary().importText(bundle)).toEqual({ ok: true, count: 1 });
    expect(getLibrary().importText(bundle)).toEqual({ ok: true, count: 0 });
  });

  it('存储配额失败不假报成功，也不改变已有组件或原始存储', () => {
    getLibrary().add('原组件', fragment());
    const previous = getLibrary().items;
    const saved = storage.get(LIBRARY_KEY);
    vi.stubGlobal('localStorage', { getItem: () => saved, setItem: () => { throw new Error('QuotaExceededError'); } });
    expect(getLibrary().add('新组件', fragment())).toMatchObject({ ok: false });
    expect(getLibrary().items).toBe(previous);
    expect(storage.get(LIBRARY_KEY)).toBe(saved);
    expect(getLibrary().error).toMatch(/保存失败/);
  });

  it('损坏的本地库不能被新保存动作静默覆盖', () => {
    storage.set(LIBRARY_KEY, '{broken'); getLibrary().hydrate();
    expect(getLibrary().error).toMatch(/读取失败/);
    expect(getLibrary().add('新组件', fragment())).toMatchObject({ ok: false });
    expect(storage.get(LIBRARY_KEY)).toBe('{broken');
  });

  it('跨页发生更新时重新载入并要求重试，不覆盖其他页面的组件', () => {
    getLibrary().add('已有', fragment());
    const external = [...getLibrary().items, { id: 'other-tab', name: '另一个页面', updatedAt: new Date().toISOString(), fragment: fragment() }];
    storage.set(LIBRARY_KEY, serializeLibrary(external));
    expect(getLibrary().add('当前页面', fragment())).toMatchObject({ ok: false });
    expect(getLibrary().items.map(item => item.name)).toEqual(['已有', '另一个页面']);
    expect(getLibrary().add('当前页面', fragment())).toEqual({ ok: true });
    expect(getLibrary().items).toHaveLength(3);
  });

  it('组件包必须全量有效；损坏项目和非法图片会整体拒绝', () => {
    getLibrary().add('保留', fragment());
    const previous = getLibrary().items;
    const valid = JSON.parse(serializeLibrary(previous));
    valid.items.push({ ...valid.items[0], id: 'bad', fragment: { ...fragment(), version: 999 } });
    expect(getLibrary().importText(JSON.stringify(valid))).toMatchObject({ ok: false });
    expect(getLibrary().items).toBe(previous);
    expect(parseLibrary('{"type":"vectordraft-library","version":2,"items":[]}').ok).toBe(false);
  });

  it('同编号不同内容的导入不会覆盖旧组件，重复导入也不会新增副本', () => {
    getLibrary().add('原版', fragment());
    const bundle = JSON.parse(serializeLibrary(getLibrary().items));
    bundle.items[0].name = '修改版';
    const text = JSON.stringify(bundle);
    expect(getLibrary().importText(text)).toEqual({ ok: true, count: 1 });
    expect(getLibrary().items.map(item => item.name)).toEqual(['原版', '修改版']);
    expect(new Set(getLibrary().items.map(item => item.id)).size).toBe(2);
    expect(getLibrary().importText(text)).toEqual({ ok: true, count: 0 });
  });
});
