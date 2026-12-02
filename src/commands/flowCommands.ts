import { isConnectableShape } from '../core/connectors/anchors';
import { findDirectionalNode, isFlowNode } from '../core/flow/keyboardFlow';
import type { AnchorSide } from '../core/model/types';
import { useEditorStore } from '../store/useEditorStore';

const sides: readonly AnchorSide[] = ['top', 'right', 'bottom', 'left'];

function selectedIdleElement() {
  const state = useEditorStore.getState();
  if (state.selectedIds.length !== 1 || state.editingElementId !== null || state.history.pendingSnapshot !== null) return null;
  return state.document.elements.find(element => element.id === state.selectedIds[0] && element.visible) ?? null;
}

export function canExtendFlow(side: AnchorSide): boolean {
  const source = selectedIdleElement();
  return sides.includes(side) && source !== null && !source.locked && isFlowNode(source);
}

/** The caller can focus the returned node after the command has completed. */
export function extendFlow(side: AnchorSide): string | null {
  const source = selectedIdleElement();
  if (!sides.includes(side) || !source || source.locked || !isFlowNode(source)) return null;
  const state = useEditorStore.getState();
  const id = state.extendFromAnchor(source.id, side);
  if (id) state.setActiveTool('select');
  return id;
}

/** Locked nodes remain navigable; selecting one does not unlock or mutate it. */
function directionalTarget(side: AnchorSide): string | null {
  const source = selectedIdleElement();
  if (!source || !isFlowNode(source)) return null;
  return findDirectionalNode(useEditorStore.getState().document.elements, source.id, side);
}

export function canNavigateFlow(side: AnchorSide): boolean {
  return directionalTarget(side) !== null;
}

export function navigateFlow(side: AnchorSide): string | null {
  const id = directionalTarget(side);
  const state = useEditorStore.getState();
  if (id) {
    state.setSelectedIds([id]);
    state.setActiveTool('select');
  }
  return id;
}

export function canEditSelectedLabel(): boolean {
  const element = selectedIdleElement();
  if (!element || element.locked) return false;
  return element.type === 'text' || isConnectableShape(element)
    || element.type === 'arrow' || element.type === 'line';
}

export function editSelectedLabel(): boolean {
  if (!canEditSelectedLabel()) return false;
  const state = useEditorStore.getState();
  state.setActiveTool('select');
  state.setEditingElementId(state.selectedIds[0]);
  return true;
}
