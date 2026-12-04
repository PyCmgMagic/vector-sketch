import type { CanvasElement } from '../../core/model/types';
import { useEditorStore } from '../../store/useEditorStore';

/** Fit artwork inside the area left clear by the editor's floating controls. */
export function fitCanvas(width: number, height: number, elements?: CanvasElement[]) {
  const state = useEditorStore.getState();
  const canvas = typeof document !== 'undefined' ? document.querySelector('[data-canvas-viewport]') : null;
  if (!canvas || width <= 0 || height <= 0) {
    state.zoomToFit(width, height, elements);
    return;
  }
  const bounds = canvas.getBoundingClientRect();
  const compact = window.matchMedia('(max-width: 767px)').matches;
  if (compact) {
    state.setPanelOpen('left', false);
    state.setPanelOpen('right', false);
  }
  const leftPanel = !compact && state.leftPanelOpen && document.querySelector('.editor-layers')?.getBoundingClientRect();
  const inspector = document.querySelector<HTMLElement>('.editor-inspector');
  const rightVisible = state.rightPanelOpen && (state.selectedIds.length > 0 || inspector?.dataset.inspectorMode === 'canvas');
  const rightPanel = !compact && rightVisible && inspector?.getBoundingClientRect();
  const left = leftPanel ? Math.max(0, leftPanel.right - bounds.left + 8) : 0;
  const right = rightPanel ? Math.max(0, bounds.right - rightPanel.left + 8) : 0;
  const top = 64;
  const bottom = window.matchMedia('(max-width: 959px)').matches ? 132 : 56;
  state.zoomToFit(Math.max(120, width - left - right), Math.max(120, height - top - bottom), elements);
  // zoomToFit is deliberately DOM-independent; translate its viewport into this clear area.
  if ((elements ?? state.document.elements).some(element => element.visible)) {
    const viewport = useEditorStore.getState().viewport;
    state.setViewport({ panX: viewport.panX + left, panY: viewport.panY + top });
  }
}
