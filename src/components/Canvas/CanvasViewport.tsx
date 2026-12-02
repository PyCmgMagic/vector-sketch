import { memo, useId, useLayoutEffect, useRef, useState } from 'react';
import type { CanvasElement } from '../../core/model/types';
import { usePointerController } from '../../hooks/usePointerController';
import { useEditorStore } from '../../store/useEditorStore';
import { AnchorsOverlay } from './AnchorsOverlay';
import { CanvasStatusBar } from './CanvasStatusBar';
import { ConnectorMarkerDefs, ElementRenderer } from './ElementRenderer';
import { GuidesOverlay, MarqueeOverlay } from './GuidesOverlay';
import { InlineTextEditor } from './InlineTextEditor';
import { SelectionOverlay } from './SelectionOverlay';

const ElementLayer = memo(function ElementLayer({ elements, zoom, editingId, markerPrefix }: {
  elements: CanvasElement[];
  zoom: number;
  editingId: string | null;
  markerPrefix: string;
}) {
  return elements.map(element => element.visible && (
    <ElementRenderer key={element.id} element={element} elements={elements} zoom={zoom}
      editing={element.id === editingId} markerPrefix={markerPrefix} />
  ));
});

export function CanvasViewport() {
  const container = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const markerPrefix = useId();
  const gridId = markerPrefix + '-grid';
  const { handlers, mode, cursor, worldPoint, marquee, draft, rotationAngle } = usePointerController(svg);
  const { canvas, elements } = useEditorStore(s => s.document);
  const viewport = useEditorStore(s => s.viewport);
  const selectedIds = useEditorStore(s => s.selectedIds);
  const editingId = useEditorStore(s => s.editingElementId);
  const tool = useEditorStore(s => s.activeTool);
  const activeGuides = useEditorStore(s => s.activeGuides);
  const hoveredAnchor = useEditorStore(s => s.hoveredAnchor);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const { zoom, panX, panY } = viewport;
  const editing = editingId && elements.find(el => el.id === editingId && el.visible && !el.locked);
  const showAnchors = tool === 'line' || tool === 'arrow' || mode === 'connecting' || !!hoveredAnchor;

  useLayoutEffect(() => {
    const node = container.current;
    if (!node) return;
    const measure = () => {
      const width = node.clientWidth;
      const height = node.clientHeight;
      setSize(old => old.width === width && old.height === height ? old : { width, height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={container} data-theme={canvas.theme} data-canvas-viewport=""
      className="canvas-no-select relative isolate h-full w-full overflow-hidden select-none bg-(--canvas)">
      <svg ref={svg} tabIndex={0} role="group" aria-label="矢量绘图画布" data-mode={mode}
        className="block h-full w-full touch-none outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--primary)"
        style={{ cursor, backgroundColor: canvas.background }} {...handlers}>
        {canvas.gridEnabled && <>
          <defs>
            <pattern id={gridId} patternUnits="userSpaceOnUse"
              width={canvas.gridSize} height={canvas.gridSize} x={-canvas.gridSize / 2} y={-canvas.gridSize / 2}
              patternTransform={`translate(${panX} ${panY}) scale(${zoom})`}>
              <circle cx={canvas.gridSize / 2} cy={canvas.gridSize / 2} r={1} fill="var(--dot)" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill={`url(#${gridId})`} pointerEvents="none" />
        </>}
        <ConnectorMarkerDefs elements={elements} draft={draft} prefix={markerPrefix} />
        <g transform={`translate(${panX} ${panY}) scale(${zoom})`}>
          <ElementLayer elements={elements} zoom={zoom} editingId={editingId} markerPrefix={markerPrefix} />
          {draft && <g pointerEvents="none" opacity={0.8}>
            <ElementRenderer element={draft} elements={elements} zoom={zoom} markerPrefix={markerPrefix} />
          </g>}
          <GuidesOverlay guides={activeGuides} zoom={zoom} />
          {tool === 'select' && !editing && (
            <SelectionOverlay elements={elements} selectedIds={selectedIds} zoom={zoom} rotationAngle={rotationAngle} />
          )}
          {showAnchors && <AnchorsOverlay elements={elements} hoveredAnchor={hoveredAnchor} zoom={zoom} />}
          {marquee && <MarqueeOverlay bounds={marquee} zoom={zoom} />}
        </g>
      </svg>
      {editing && <InlineTextEditor key={editing.id} element={editing} viewport={viewport} />}
      <CanvasStatusBar size={size} viewport={viewport} selectedCount={selectedIds.length} worldPoint={worldPoint} />
    </div>
  );
}
