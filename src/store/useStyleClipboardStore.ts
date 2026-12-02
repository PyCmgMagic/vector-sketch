import { create } from 'zustand';
import { applyStyle, captureStyle, type StyleSnapshot } from '../core/styles/styleSnapshot';
import type { EditorStoreState } from './editorStoreTypes';
import { useEditorStore } from './useEditorStore';

type StyleSelection = Pick<EditorStoreState, 'document' | 'selectedIds'>;

export const useStyleClipboardStore = create<{ snapshot: StyleSnapshot | null }>(() => ({ snapshot: null }));

export function canCopyStyle(state: StyleSelection): boolean {
  return state.selectedIds.length === 1
    && state.document.elements.some(element => element.id === state.selectedIds[0] && element.visible);
}

export function canPasteStyle(state: StyleSelection, snapshot: StyleSnapshot | null): boolean {
  if (!snapshot) return false;
  const selected = new Set(state.selectedIds);
  return state.document.elements.some(element => selected.has(element.id) && element.visible && !element.locked
    && applyStyle(element, snapshot) !== element);
}

export function copySelectedStyle(): boolean {
  const state = useEditorStore.getState();
  if (!canCopyStyle(state)) return false;
  const source = state.document.elements.find(element => element.id === state.selectedIds[0])!;
  useStyleClipboardStore.setState({ snapshot: captureStyle(source) });
  return true;
}

export function pasteSelectedStyle(): boolean {
  const state = useEditorStore.getState();
  const { snapshot } = useStyleClipboardStore.getState();
  if (!snapshot || !canPasteStyle(state, snapshot)) return false;
  // updateElements owns one history entry and relationship synchronization. A
  // Frame's members are not implicit style targets: only the explicit selection.
  state.updateElements(state.selectedIds, element => element.visible && !element.locked ? applyStyle(element, snapshot) : element);
  return true;
}
