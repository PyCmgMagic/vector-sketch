import type { ExportOptions } from '../core/model/types';
import { useEditorStore } from './useEditorStore';

let initialScope: ExportOptions['scope'] = 'all';

// The store exposes one open flag for both entry points. Keep the menu's
// requested scope for this opening, including a React StrictMode remount.
export function openSelectionExport() {
  const store = useEditorStore.getState();
  if (store.exportModalOpen) return;
  initialScope = 'selection';
  const unsubscribe = useEditorStore.subscribe(state => {
    if (!state.exportModalOpen) {
      initialScope = 'all';
      unsubscribe();
    }
  });
  store.setModalOpen('export', true);
}

export const getInitialExportScope = () => initialScope;
