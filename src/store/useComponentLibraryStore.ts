import { create } from 'zustand';
import { LIBRARY_KEY, mergeLibraryItems, parseLibrary, serializeLibrary, type LibraryItem } from '../core/fragments/componentLibrary';
import { validateFragment, type VectorFragment } from '../core/fragments/vectorFragment';
import { createId } from '../core/model/factory';

type Result = { ok: true; count?: number } | { ok: false; error: string };
interface ComponentLibraryState {
  items: LibraryItem[];
  hydrated: boolean;
  error: string | null;
  hydrate: () => void;
  add: (name: string, fragment: VectorFragment) => Result;
  rename: (id: string, name: string) => Result;
  replace: (id: string, fragment: VectorFragment, expected?: LibraryItem) => Result;
  remove: (id: string) => Result;
  importText: (text: string) => Result;
}

export const useComponentLibraryStore = create<ComponentLibraryState>((set, get) => {
  let loadedText: string | null | undefined;
  function commit(items: LibraryItem[]): Result {
    try {
      const text = serializeLibrary(items);
      if (!globalThis.localStorage) throw new Error('浏览器存储不可用');
      const currentText = globalThis.localStorage.getItem(LIBRARY_KEY);
      if (currentText !== loadedText) {
        get().hydrate();
        const message = get().error ?? '组件库已在其他页面更新，请重试本次操作';
        set({ error: message });
        return { ok: false, error: message };
      }
      globalThis.localStorage.setItem(LIBRARY_KEY, text);
      loadedText = text;
      set({ items, error: null });
      return { ok: true };
    } catch (error) {
      const message = error instanceof Error && /组件/.test(error.message) ? error.message : '组件库保存失败，浏览器空间不足或禁止存储；现有组件未改变';
      set({ error: message });
      return { ok: false, error: message };
    }
  }
  function normalizedName(name: string): string | null {
    const value = name.trim();
    return value && value.length <= 80 ? value : null;
  }
  return {
    items: [], hydrated: false, error: null,
    hydrate() {
      try {
        const raw = globalThis.localStorage?.getItem(LIBRARY_KEY) ?? null;
        if (!raw) { loadedText = raw; set({ items: [], hydrated: true, error: null }); return; }
        const result = parseLibrary(raw);
        if (result.ok) loadedText = raw;
        set(result.ok ? { items: result.data.items, hydrated: true, error: null }
          : { hydrated: true, error: `个人组件库读取失败：${result.error}` });
      } catch { set({ hydrated: true, error: '无法读取个人组件库，已有浏览器数据未覆盖' }); }
    },
    add(name, fragment) {
      const cleanName = normalizedName(name);
      if (!cleanName) return { ok: false, error: '请输入 1 至 80 字的组件名称' };
      const checked = validateFragment(fragment);
      if (!checked.ok) return checked;
      return commit([...get().items, { id: createId('component'), name: cleanName, updatedAt: new Date().toISOString(), fragment: checked.data }]);
    },
    rename(id, name) {
      const cleanName = normalizedName(name);
      if (!cleanName) return { ok: false, error: '请输入 1 至 80 字的组件名称' };
      if (!get().items.some(item => item.id === id)) return { ok: false, error: '组件已不存在' };
      return commit(get().items.map(item => item.id === id ? { ...item, name: cleanName, updatedAt: new Date().toISOString() } : item));
    },
    replace(id, fragment, expected) {
      const current = get().items.find(item => item.id === id);
      if (!current) return { ok: false, error: '组件已不存在，请关闭确认框后重新选择' };
      // A storage event may already have refreshed the library while a user was
      // reviewing this replacement. Do not overwrite a different revision.
      if (expected && JSON.stringify(current) !== JSON.stringify(expected)) {
        return { ok: false, error: '组件已在其他页面更新，请关闭确认框后重新选择' };
      }
      const checked = validateFragment(fragment);
      if (!checked.ok) return checked;
      return commit(get().items.map(item => item.id === id
        ? { ...item, fragment: checked.data, updatedAt: new Date().toISOString() } : item));
    },
    remove(id) { return commit(get().items.filter(item => item.id !== id)); },
    importText(text) {
      const result = parseLibrary(text);
      if (!result.ok) return result;
      const previous = get().items;
      const next = mergeLibraryItems(previous, result.data.items);
      const saved = commit(next);
      return saved.ok ? { ok: true, count: next.length - previous.length } : saved;
    },
  };
});
