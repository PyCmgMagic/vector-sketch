import { convertShapeType, isConvertibleShape, isConvertibleShapeType, type ConvertibleShapeType } from '../core/model/shapeConversion';
import type { EditorStoreState } from '../store/editorStoreTypes';
import { useEditorStore } from '../store/useEditorStore';

type ShapeCommandState = Pick<EditorStoreState, 'document' | 'selectedIds' | 'editingElementId' | 'history'>;

export function canConvertSelectedShapes(type: ConvertibleShapeType, state: ShapeCommandState = useEditorStore.getState()): boolean {
  if (!isConvertibleShapeType(type) || state.editingElementId !== null || state.history.pendingSnapshot !== null) return false;
  const ids = new Set(state.selectedIds);
  return state.document.elements.some(element => ids.has(element.id) && element.visible && !element.locked
    && isConvertibleShape(element) && element.type !== type);
}

/** One update synchronizes bound ports and creates one undo step for the entire selection. */
export function convertSelectedShapes(type: ConvertibleShapeType): boolean {
  const state = useEditorStore.getState();
  if (!canConvertSelectedShapes(type, state)) return false;
  state.updateElements(state.selectedIds, element => convertShapeType(element, type), { carryFrameMembers: false });
  return true;
}
