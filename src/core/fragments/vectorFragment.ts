import { getUnionBounds } from '../geometry/bounds';
import { expandFrameSelection } from '../frames/membership';
import { cloneElementsWithOffset, createDefaultDocument } from '../model/factory';
import type { DocumentSchema, DocumentSnapshot, Point } from '../model/types';
import { validateDocument, type ValidationResult } from '../model/validator';

export const FRAGMENT_TYPE = 'vectordraft-fragment';
export const FRAGMENT_MIME = 'application/x-vectordraft-fragment+json';
export const MAX_FRAGMENT_TEXT = 16 * 1024 * 1024;
export const MAX_PASTED_TEXT = 100_000;

export interface VectorFragment extends DocumentSnapshot {
  type: typeof FRAGMENT_TYPE;
  version: 1;
}

export function fragmentDocument(fragment: DocumentSnapshot): DocumentSchema {
  return { ...createDefaultDocument('组件'), ...fragment };
}

export function validateFragment(raw: unknown): ValidationResult<VectorFragment> {
  try {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: '矢量片段应为对象' };
    const value = raw as Record<string, unknown>;
    if (value.type !== FRAGMENT_TYPE || value.version !== 1) return { ok: false, error: '不支持的矢量片段格式或版本' };
    if (!Array.isArray(value.elements) || value.elements.length === 0 || value.elements.length > 10_000) {
      return { ok: false, error: '矢量片段应包含 1 至 10000 个对象' };
    }
    const result = validateDocument({ ...createDefaultDocument('组件'), elements: value.elements, groups: value.groups });
    if (!result.ok) return result;
    return { ok: true, data: { type: FRAGMENT_TYPE, version: 1, elements: result.data.elements, groups: result.data.groups } };
  } catch {
    return { ok: false, error: '无法读取矢量片段' };
  }
}

// Capture through the shared cloning path: retain internal relationships and
// detach any binding that points outside the selected fragment.
export function captureFragment(document: DocumentSchema, selectedIds: readonly string[]): VectorFragment | null {
  const selected = new Set(expandFrameSelection(document.elements, selectedIds));
  const elements = document.elements.filter(element => selected.has(element.id));
  if (!elements.length) return null;
  const copies = cloneElementsWithOffset(elements, document.groups, { x: 0, y: 0 });
  const result = validateFragment({ type: FRAGMENT_TYPE, version: 1, ...copies });
  if (!result.ok) throw new Error(result.error);
  return result.data;
}

export function serializeFragment(fragment: VectorFragment): string {
  const result = validateFragment(fragment);
  if (!result.ok) throw new Error(result.error);
  const text = JSON.stringify(result.data);
  if (new TextEncoder().encode(text).byteLength > MAX_FRAGMENT_TEXT) throw new Error('选区过大，请减少图片或对象后重试');
  return text;
}

export function cloneFragment(fragment: VectorFragment, center?: Point): DocumentSnapshot {
  const bounds = getUnionBounds(fragment.elements);
  const offset = center && bounds
    ? { x: center.x - bounds.x - bounds.width / 2, y: center.y - bounds.y - bounds.height / 2 }
    : { x: 16, y: 16 };
  return cloneElementsWithOffset(fragment.elements, fragment.groups, offset);
}

export type ClipboardContent =
  | { kind: 'fragment'; fragment: VectorFragment }
  | { kind: 'text'; text: string }
  | { kind: 'empty' }
  | { kind: 'invalid'; error: string };

export function readClipboardContent(text: string, structured = false): ClipboardContent {
  if (!text.trim()) return { kind: 'empty' };
  if (new TextEncoder().encode(text).byteLength > MAX_FRAGMENT_TEXT) return { kind: 'invalid', error: '剪贴板内容过大，请使用项目文件打开' };
  let raw: unknown;
  try { raw = JSON.parse(text); } catch {
    if (structured || /"type"\s*:\s*"vectordraft-fragment"/.test(text)) {
      return { kind: 'invalid', error: '剪贴板中的矢量片段已损坏' };
    }
  }
  if (structured || (raw !== null && typeof raw === 'object' && 'type' in raw && raw.type === FRAGMENT_TYPE)) {
    const result = validateFragment(raw);
    return result.ok ? { kind: 'fragment', fragment: result.data } : { kind: 'invalid', error: result.error };
  }
  if (text.length > MAX_PASTED_TEXT) return { kind: 'invalid', error: '粘贴文字过长，请缩短到 100000 字符以内' };
  return { kind: 'text', text: text.replace(/\r\n?/g, '\n') };
}
