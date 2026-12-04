import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIBRARY_KEY, parseLibrary, searchLibraryItems, serializeLibrary, type LibraryItem } from '../core/fragments/componentLibrary';
import { captureFragment } from '../core/fragments/vectorFragment';
import { createDefaultDocument, createElement } from '../core/model/factory';

const fragment = () => captureFragment({ ...createDefaultDocument(), elements: [createElement('rect', { id: 'shape', x: 0, y: 0 })] }, ['shape'])!;

describe('个人组件名称检索', () => {
  it('大小写与全半角归一匹配，空查询保留顺序和对象，不把内部文字误当组件名称', () => {
    const items: LibraryItem[] = ['订单入口', 'API 网关', '订单出口'].map((name, index) => ({
      id: String(index), name, updatedAt: '2026-12-04T00:00:00Z', fragment: fragment(),
    }));
    items[0].fragment.elements[0].name = '内部数据库';
    expect(searchLibraryItems(items, '  ')).toBe(items);
    expect(searchLibraryItems(items, '订单')).toEqual([items[0], items[2]]);
    expect(searchLibraryItems(items, '  ａｐｉ  ')).toEqual([items[1]]);
    expect(searchLibraryItems(items, '数据库')).toEqual([]);
    expect(searchLibraryItems(items, '未知')).toEqual([]);
    expect(searchLibraryItems(items, '网关')[0]).toBe(items[1]);
  });
});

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

  it('更新保留身份与名称，只替换目标快照；保存包与重新载入一致', async () => {
    getLibrary().add('流程入口', fragment());
    getLibrary().add('保持不变', fragment());
    const original = getLibrary().items[0], other = getLibrary().items[1];
    const next = fragment();
    next.elements[0].name = '新的节点'; next.elements[0].style.fill = '#AABBCC';
    expect(getLibrary().replace(original.id, next, original)).toEqual({ ok: true });
    const replaced = getLibrary().items[0];
    expect(replaced).toMatchObject({ id: original.id, name: original.name });
    expect(Date.parse(replaced.updatedAt)).toBeGreaterThanOrEqual(Date.parse(original.updatedAt));
    expect(replaced.fragment.elements[0]).toMatchObject({ name: '新的节点', style: { fill: '#AABBCC' } });
    expect(getLibrary().items).toHaveLength(2);
    expect(getLibrary().items[1]).toBe(other);
    expect(original.fragment.elements[0].name).not.toBe('新的节点');
    next.elements[0].style.fill = '#000000';
    expect(replaced.fragment.elements[0].style.fill).toBe('#AABBCC');
    const saved = parseLibrary(storage.get(LIBRARY_KEY)!);
    expect(saved.ok && saved.data.items).toEqual(getLibrary().items);
    vi.resetModules();
    getLibrary = (await import('../store/useComponentLibraryStore')).useComponentLibraryStore.getState;
    getLibrary().hydrate();
    expect(getLibrary().items[0]).toEqual(replaced);
  });

  it('无效片段、目标已删除及配额失败不能替换旧组件', () => {
    getLibrary().add('原组件', fragment());
    const previous = getLibrary().items, original = previous[0];
    const saved = storage.get(LIBRARY_KEY);
    expect(getLibrary().replace(original.id, { ...fragment(), elements: [] })).toMatchObject({ ok: false });
    expect(getLibrary().replace('missing', fragment())).toMatchObject({ ok: false });
    expect(getLibrary().items).toBe(previous);
    vi.stubGlobal('localStorage', { getItem: () => saved, setItem: () => { throw new Error('QuotaExceededError'); } });
    expect(getLibrary().replace(original.id, fragment(), original)).toMatchObject({ ok: false });
    expect(getLibrary().items).toBe(previous);
    expect(storage.get(LIBRARY_KEY)).toBe(saved);
  });

  it('未同步的跨页更改会阻止更新，重新读取后保留外部版本', () => {
    getLibrary().add('原组件', fragment());
    const original = getLibrary().items[0];
    const external = { ...original, name: '其他页面的名称' };
    storage.set(LIBRARY_KEY, serializeLibrary([external]));
    expect(getLibrary().replace(original.id, fragment(), original)).toMatchObject({ ok: false });
    expect(getLibrary().items[0].name).toBe(external.name);
    expect(parseLibrary(storage.get(LIBRARY_KEY)!).ok).toBe(true);
  });

  it('确认框打开后已同步的外部更新也不得被旧确认覆盖', () => {
    getLibrary().add('原组件', fragment());
    const reviewed = getLibrary().items[0];
    const external = { ...reviewed, fragment: fragment() };
    external.fragment.elements[0].name = '另一个页面的内容';
    // Keep the timestamp intentionally equal: revision checks must compare the
    // complete record rather than assume timestamps always change or are unique.
    storage.set(LIBRARY_KEY, serializeLibrary([external])); getLibrary().hydrate();
    const current = getLibrary().items;
    expect(getLibrary().replace(reviewed.id, fragment(), reviewed)).toMatchObject({ ok: false, error: expect.stringMatching(/其他页面更新/) });
    expect(getLibrary().items).toBe(current);
    expect(getLibrary().items[0].fragment.elements[0].name).toBe('另一个页面的内容');
  });
});
