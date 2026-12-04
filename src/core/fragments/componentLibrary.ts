import { createId } from '../model/factory';
import type { ValidationResult } from '../model/validator';
import { MAX_FRAGMENT_TEXT, validateFragment, type VectorFragment } from './vectorFragment';

export const LIBRARY_KEY = 'vectordraft:component-library:v1';
export const MAX_LIBRARY_ITEMS = 100;
export interface LibraryItem { id: string; name: string; updatedAt: string; fragment: VectorFragment }
export interface LibraryBundle { type: 'vectordraft-library'; version: 1; items: LibraryItem[] }

/** Search names only, preserving the user's existing library order. */
export function searchLibraryItems(items: readonly LibraryItem[], query: string): readonly LibraryItem[] {
  const normalize = (text: string) => text.normalize('NFKC').trim().toLowerCase();
  const needle = normalize(query);
  return needle ? items.filter(item => normalize(item.name).includes(needle)) : items;
}

export function validateLibrary(raw: unknown): ValidationResult<LibraryBundle> {
  try {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: '组件包应为对象' };
    const bundle = raw as Record<string, unknown>;
    if (bundle.type !== 'vectordraft-library' || bundle.version !== 1 || !Array.isArray(bundle.items)) {
      return { ok: false, error: '不支持的组件包格式或版本' };
    }
    if (bundle.items.length > MAX_LIBRARY_ITEMS) return { ok: false, error: '个人组件库最多保存 100 个组件' };
    const ids = new Set<string>();
    const items: LibraryItem[] = [];
    for (const rawItem of bundle.items) {
      if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) return { ok: false, error: '组件记录无效' };
      const item = rawItem as Record<string, unknown>;
      if (typeof item.id !== 'string' || !item.id.trim() || ids.has(item.id)
        || typeof item.name !== 'string' || !item.name.trim() || item.name.trim().length > 80
        || typeof item.updatedAt !== 'string' || !Number.isFinite(Date.parse(item.updatedAt))) {
        return { ok: false, error: '组件名称、编号或时间无效' };
      }
      const fragment = validateFragment(item.fragment);
      if (!fragment.ok) return fragment;
      ids.add(item.id);
      items.push({ id: item.id, name: item.name.trim(), updatedAt: item.updatedAt, fragment: fragment.data });
    }
    return { ok: true, data: { type: 'vectordraft-library', version: 1, items } };
  } catch { return { ok: false, error: '无法读取组件包' }; }
}

export function parseLibrary(text: string): ValidationResult<LibraryBundle> {
  if (new TextEncoder().encode(text).byteLength > MAX_FRAGMENT_TEXT) return { ok: false, error: '组件包超过 16 MiB，请拆分后导入' };
  try { return validateLibrary(JSON.parse(text)); } catch { return { ok: false, error: '组件包不是有效 JSON' }; }
}

export function serializeLibrary(items: LibraryItem[]): string {
  const checked = validateLibrary({ type: 'vectordraft-library', version: 1, items });
  if (!checked.ok) throw new Error(checked.error);
  const text = JSON.stringify(checked.data, null, 2);
  if (new TextEncoder().encode(text).byteLength > MAX_FRAGMENT_TEXT) throw new Error('组件包过大，请删除不需要的图片或组件');
  return text;
}

// Re-importing the same exported package is idempotent. Conflicting IDs are
// copied under new IDs, never silently replace a user's existing component.
export function mergeLibraryItems(existing: LibraryItem[], imported: LibraryItem[]): LibraryItem[] {
  const items = [...existing];
  for (const item of imported) {
    if (items.some(current => current.name === item.name && JSON.stringify(current.fragment) === JSON.stringify(item.fragment))) continue;
    const same = items.find(current => current.id === item.id);
    items.push({ ...structuredClone(item), id: same ? createId('component') : item.id });
  }
  return items;
}
