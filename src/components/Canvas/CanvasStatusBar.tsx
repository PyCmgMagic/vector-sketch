import { Contrast, Maximize, Minus, Plus, Redo2, Undo2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { executeEditorCommand } from '../../commands/editorCommands';
import { roundCoord, screenToWorld } from '../../core/geometry/bounds';
import type { CanvasElement, Point, ViewportState } from '../../core/model/types';
import { useEditorStore } from '../../store/useEditorStore';
import { IconButton } from '../UI/IconButton';
import { fitCanvas } from './fitCanvas';

interface StatusProps {
  size: { width: number; height: number };
  viewport: ViewportState;
  selectedCount: number;
  worldPoint: Point | null;
  selectedElement?: CanvasElement;
  children?: ReactNode;
}

export function CanvasStatusBar({ size, viewport, selectedCount, selectedElement, children }: StatusProps) {
  const grayscalePreview = useEditorStore(s => s.grayscalePreview);
  const setGrayscalePreview = useEditorStore(s => s.setGrayscalePreview);
  const zoomByFactor = useEditorStore(s => s.zoomByFactor);
  const setViewport = useEditorStore(s => s.setViewport);
  const canUndo = useEditorStore(s => s.history.past.length > 0 || s.history.pendingSnapshot !== null);
  const canRedo = useEditorStore(s => s.history.future.length > 0 && s.history.pendingSnapshot === null);
  const center = { x: size.width / 2, y: size.height / 2 };
  function resetZoom() {
    const world = screenToWorld(center, viewport);
    setViewport({ zoom: 1, panX: center.x - world.x, panY: center.y - world.y });
  }

  return (
    <div className="editor-statusbar pointer-events-none absolute inset-x-4 bottom-4 flex items-end justify-between gap-2 text-xs tabular-nums">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="画布视图" className="editor-view-island editor-surface pointer-events-auto flex items-center p-1">
          <IconButton label="缩小" icon={Minus} disabled={viewport.zoom <= 0.1}
            onClick={() => zoomByFactor(1 / 1.2, center)} />
          <button type="button" className="icon-button min-w-12 px-1.5 font-mono text-xs" aria-label="重置为 100%"
            onClick={resetZoom}>{Math.round(viewport.zoom * 100)}%</button>
          <IconButton label="放大" icon={Plus} disabled={viewport.zoom >= 5}
            onClick={() => zoomByFactor(1.2, center)} />
          <span aria-hidden="true" className="editor-divider editor-view-secondary" />
          <IconButton label="适应画布" shortcut="Ctrl/⌘+0" icon={Maximize} className="editor-view-secondary"
            onClick={() => fitCanvas(size.width, size.height)} />
          <IconButton label="灰度打印预览" icon={Contrast} active={grayscalePreview} className="editor-view-secondary"
            onClick={() => setGrayscalePreview(!grayscalePreview)} />
        </div>
        <div role="group" aria-label="编辑历史" className="editor-history-island editor-surface pointer-events-auto flex items-center p-1">
          <IconButton label="撤销" shortcut="Ctrl/⌘+Z" icon={Undo2} disabled={!canUndo}
            onClick={() => executeEditorCommand('undo')} />
          <IconButton label="重做" shortcut="Ctrl/⌘+Shift+Z" icon={Redo2} disabled={!canRedo}
            onClick={() => executeEditorCommand('redo')} />
        </div>
      </div>
      <div className="flex items-end gap-3">
        {selectedCount > 0 && <span className="editor-selection-status rounded-md bg-(--surface)/90 px-2 py-1.5 text-(--muted)">
          已选 {selectedCount}{selectedElement && ` · ${roundCoord(selectedElement.width)} × ${roundCoord(selectedElement.height)}`}
        </span>}
        {children}
      </div>
    </div>
  );
}
