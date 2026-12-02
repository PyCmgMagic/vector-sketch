import { computeConnectorBounds, computeConnectorPathPoints, computeConnectorSvgPath } from '../core/connectors/router';
import { getElementAABB } from '../core/geometry/bounds';
import { labelCapsuleSize } from '../core/geometry/labels';
import type { Bounds, CanvasElement } from '../core/model/types';
import { useEditorStore } from '../store/useEditorStore';

export function elementFocusBounds(element: CanvasElement, elements: CanvasElement[]): Bounds {
  if (element.type !== 'line' && element.type !== 'arrow') return getElementAABB(element);
  const bounds = computeConnectorBounds(computeConnectorPathPoints(element, elements), element.routeMode);
  if (!element.label?.text.trim()) return bounds;
  const center = computeConnectorSvgPath(element, elements).midpoint;
  const label = labelCapsuleSize(element.label);
  const x = Math.min(bounds.x, center.x - label.width / 2);
  const y = Math.min(bounds.y, center.y - label.height / 2);
  return { x, y, width: Math.max(bounds.x + bounds.width, center.x + label.width / 2) - x,
    height: Math.max(bounds.y + bounds.height, center.y + label.height / 2) - y };
}

// Navigation changes only selection and viewport; locked/hidden flags stay intact.
export function focusCanvasElement(id: string, closeCompactPanels = true) {
  const store = useEditorStore.getState();
  const element = store.document.elements.find(item => item.id === id);
  if (!element) return false;
  const session = store.documentSession;
  store.setActiveTool('select');
  store.setSelectedIds(element.visible ? [id] : []);
  if (closeCompactPanels && window.matchMedia('(max-width: 767px)').matches) {
    store.setPanelOpen('left', false);
    store.setPanelOpen('right', false);
  }
  requestAnimationFrame(() => {
    const state = useEditorStore.getState();
    if (state.documentSession !== session) return;
    const target = state.document.elements.find(item => item.id === id);
    const canvas = document.querySelector<HTMLElement>('[data-canvas-viewport]');
    if (!target || !canvas) return;
    const bounds = elementFocusBounds(target, state.document.elements);
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const zoom = Math.max(0.1, Math.min(1.5, Math.max(1, state.viewport.zoom),
      Math.max(1, width - 96) / Math.max(1, bounds.width), Math.max(1, height - 96) / Math.max(1, bounds.height)));
    state.setViewport({ zoom, panX: width / 2 - (bounds.x + bounds.width / 2) * zoom,
      panY: height / 2 - (bounds.y + bounds.height / 2) * zoom });
  });
  return true;
}
