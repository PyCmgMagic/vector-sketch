import { isConnectableShape } from '../../core/connectors/anchors';
import { createElement } from '../../core/model/factory';
import type { CanvasSettings } from '../../core/model/types';
import { applyDrawingPreset, type DrawingPreset, type DrawingTool } from '../../core/styles/drawingPreferences';
import { getCanvasCreationInk } from './canvasOverlayColors';

/** The settings preview and pointer creation use the same paper-aware defaults. */
export function createDrawingElement(tool: DrawingTool, bounds: Parameters<typeof createElement>[1],
  canvas: Pick<CanvasSettings, 'background' | 'theme'>, preset?: DrawingPreset) {
  let element = createElement(tool, bounds);
  if (!isConnectableShape(element)) {
    const ink = getCanvasCreationInk(canvas.background, canvas.theme);
    if (ink) element = element.type === 'text' ? { ...element, color: ink }
      : { ...element, style: { ...element.style, stroke: ink } };
  }
  return applyDrawingPreset(element, preset);
}
