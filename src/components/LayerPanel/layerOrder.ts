import type { ZOrderAction } from '../../core/model/types';
import { useEditorStore } from '../../store/useEditorStore';

export function reorderSelection(action: ZOrderAction) {
  const store = useEditorStore.getState();
  const { elements } = store.document;
  const selected = new Set(store.selectedIds);
  const towardFront = action === 'front' || action === 'forward';
  const toEdge = action === 'front' || action === 'back';
  const direction = towardFront ? 1 : -1;
  const moves: { id: string; target: number }[] = [];
  let available = 0;

  // Work inward from the destination edge, so moving one selected layer
  // cannot reverse its order relative to another selected layer.
  for (let i = 0; i < elements.length; i++) {
    const index = towardFront ? elements.length - 1 - i : i;
    const { id, locked } = elements[index];
    if (!selected.has(id) || locked) available++;
    else if (available) moves.push({ id, target: index + direction * (toEdge ? available : 1) });
  }
  if (!moves.length) return;
  const ownsTransaction = store.history.pendingSnapshot === null;
  if (ownsTransaction) store.beginTransaction();
  for (const { id, target } of moves) store.moveElementToIndex(id, target);
  if (ownsTransaction) store.commitTransaction();
}
