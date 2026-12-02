import { Contrast, Maximize, Minus, Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { roundCoord, screenToWorld } from '../../core/geometry/bounds';
import type { CanvasElement, Point, ViewportState } from '../../core/model/types';
import { useEditorStore } from '../../store/useEditorStore';

interface StatusProps {
  size: { width: number; height: number };
  viewport: ViewportState;
  selectedCount: number;
  worldPoint: Point | null;
  selectedElement?: CanvasElement;
  children?: ReactNode;
}

const panel = 'rounded-lg border border-(--border) bg-(--surface) text-(--ink) shadow-sm';
const button = 'flex h-8 min-w-8 items-center justify-center rounded-md px-1.5 hover:bg-(--chrome) focus-visible:outline-2 focus-visible:outline-(--primary) disabled:opacity-40';

export function CanvasStatusBar({ size, viewport, selectedCount, worldPoint, selectedElement, children }: StatusProps) {
  const grayscalePreview = useEditorStore(s => s.grayscalePreview);
  const setGrayscalePreview = useEditorStore(s => s.setGrayscalePreview);
  const zoomByFactor = useEditorStore(s => s.zoomByFactor);
  const setViewport = useEditorStore(s => s.setViewport);
  const zoomToFit = useEditorStore(s => s.zoomToFit);
  const center = { x: size.width / 2, y: size.height / 2 };
  const selected = selectedCount === 1 ? selectedElement : undefined;
  const point = worldPoint ?? selected;
  const coordinates = point ? `X ${roundCoord(point.x)} · Y ${roundCoord(point.y)}` : 'X — · Y —';
  function resetZoom() {
    const world = screenToWorld(center, viewport);
    setViewport({ zoom: 1, panX: center.x - world.x, panY: center.y - world.y });
  }

  return (
    <div className="pointer-events-none absolute inset-x-2 bottom-2 flex flex-col items-end gap-2 text-xs tabular-nums sm:inset-x-4 sm:bottom-4">
      {children}
      <div className="flex w-full flex-wrap-reverse items-end justify-between gap-1">
        <div role="group" aria-label="画布视图" className={panel + ' pointer-events-auto flex items-center p-0.5'}>
          <button type="button" className={button} title="缩小" aria-label="缩小" disabled={viewport.zoom <= 0.1}
            onClick={() => zoomByFactor(1 / 1.2, center)}><Minus size={15} /></button>
          <button type="button" className={button + ' min-w-12'} title="重置为 100%" aria-label="重置为 100%"
            onClick={resetZoom}>{Math.round(viewport.zoom * 100)}%</button>
          <button type="button" className={button} title="放大" aria-label="放大" disabled={viewport.zoom >= 5}
            onClick={() => zoomByFactor(1.2, center)}><Plus size={15} /></button>
          <span aria-hidden="true" className="mx-0.5 h-4 border-l border-(--border)" />
          <button type="button" className={button} title="适应画布" aria-label="适应画布"
            onClick={() => zoomToFit(size.width, size.height)}><Maximize size={14} /></button>
          <span aria-hidden="true" className="mx-0.5 h-4 border-l border-(--border)" />
          <button type="button" aria-pressed={grayscalePreview} aria-label="灰度打印预览" title="灰度打印预览"
            className={button + ' gap-1 aria-pressed:bg-(--chrome) aria-pressed:text-(--primary)'}
            onClick={() => setGrayscalePreview(!grayscalePreview)}>
            <Contrast size={14} aria-hidden="true" /><span>灰度预览</span>
          </button>
        </div>
        <div className={panel + ' ml-auto flex flex-wrap items-center gap-x-3 px-2.5 py-1.5'}>
          <span>已选 {selectedCount}</span>
          <span className="whitespace-nowrap">{coordinates}
            {!worldPoint && selected && ` · ${roundCoord(selected.width)}×${roundCoord(selected.height)}`}
          </span>
        </div>
      </div>
    </div>
  );
}
