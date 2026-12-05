import { memo, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, DragEvent } from 'react';
import { roundCoord, screenToWorld } from '../../core/geometry/bounds';
import { toGrayscaleDocument, toGrayscaleElement } from '../../core/io/grayscale';
import { paint } from './paint';
import { createElement } from '../../core/model/factory';
import type { CanvasElement } from '../../core/model/types';
import { usePointerController } from '../../hooks/usePointerController';
import { useEditorStore } from '../../store/useEditorStore';
import { useAppearanceStore } from '../../store/useAppearanceStore';
import { readStencil, stencilMime } from '../LayerPanel/stencils';
import { AnchorsOverlay } from './AnchorsOverlay';
import { CanvasMiniMap } from './CanvasMiniMap';
import { CanvasStatusBar } from './CanvasStatusBar';
import { ConnectorMarkerDefs, ElementRenderer } from './ElementRenderer';
import { EmptyCanvasWelcome } from './EmptyCanvasWelcome';
import { insertImageFiles, transferredFiles } from './imageImport';
import { FloatingActionBar } from './FloatingActionBar';
import { GuidesOverlay, MarqueeOverlay } from './GuidesOverlay';
import { InlineTextEditor } from './InlineTextEditor';
import { SelectionOverlay } from './SelectionOverlay';
import { SearchHighlight } from '../Search/SearchHighlight';
import { getCanvasOverlayColors } from './canvasOverlayColors';

const ElementLayer = memo(function ElementLayer({ elements, zoom, editingId, markerPrefix, background }: {
  elements: CanvasElement[];
  zoom: number;
  editingId: string | null;
  markerPrefix: string;
  background: string;
}) {
  return elements.map(element => element.visible && (
    <ElementRenderer key={element.id} element={element} elements={elements} zoom={zoom}
      editing={element.id === editingId} markerPrefix={markerPrefix} background={background} />
  ));
});

export function CanvasViewport({ onOpenProject }: { onOpenProject: (file: File) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const markerPrefix = useId();
  const gridId = markerPrefix + '-grid';
  const { handlers, mode, cursor, worldPoint, marquee, draft, rotationAngle, selectionTransformOverlay, transformFromCenter } = usePointerController(svg);
  const doc = useEditorStore(s => s.document);
  const { canvas, elements } = doc;
  const grayscale = useEditorStore(s => s.grayscalePreview);
  const artwork = useMemo(() => grayscale ? toGrayscaleDocument(doc) : doc, [doc, grayscale]);
  const visibleDraft = draft && grayscale ? toGrayscaleElement(draft) : draft;
  const paperColor = artwork.canvas.background;
  const accent = useAppearanceStore(state => state.accent);
  const overlayStyle = useMemo(() => {
    const colors = getCanvasOverlayColors(grayscale ? paint(paperColor) : paperColor, canvas.theme, accent, grayscale);
    return {
      '--canvas-accent': colors.accent,
      '--canvas-surface': colors.surface,
      '--canvas-ink': colors.ink,
      '--canvas-guide': colors.guide,
    } as CSSProperties;
  }, [paperColor, canvas.theme, accent, grayscale]);
  const viewport = useEditorStore(s => s.viewport);
  const selectedIds = useEditorStore(s => s.selectedIds);
  const editingId = useEditorStore(s => s.editingElementId);
  const tool = useEditorStore(s => s.activeTool);
  const activeGuides = useEditorStore(s => s.activeGuides);
  const hoveredAnchor = useEditorStore(s => s.hoveredAnchor);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [mapPanning, setMapPanning] = useState(false);
  const { zoom, panX, panY } = viewport;
  const editing = editingId && artwork.elements.find(el => el.id === editingId && el.visible && !el.locked);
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

  function dropOnCanvas(event: DragEvent<HTMLDivElement>) {
    if (!svg.current) return;
    const rect = svg.current.getBoundingClientRect();
    const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    if (!event.dataTransfer.types.includes(stencilMime)) {
      const files = transferredFiles(event.dataTransfer);
      if (!files.length) return;
      event.preventDefault();
      svg.current.focus({ preventScroll: true });
      const project = files.find(file => /\.json$/i.test(file.name));
      if (project) {
        if (files.length === 1) onOpenProject(project);
        else useEditorStore.getState().pushToast('error', '一次只能拖入一个项目文件');
      } else {
        void insertImageFiles(files, rect, point);
      }
      return;
    }
    event.preventDefault();
    const stencil = readStencil(event.dataTransfer);
    if (!stencil) return;
    const store = useEditorStore.getState();
    const world = screenToWorld(point, store.viewport);
    const element = createElement(stencil.type, { ...stencil.preset, x: roundCoord(world.x), y: roundCoord(world.y) });
    svg.current.focus({ preventScroll: true });
    store.setActiveTool('select');
    store.setContextMenu(null);
    store.addElement(element);
  }

  return (
    <div ref={container} data-theme={canvas.theme} data-canvas-viewport="" style={overlayStyle}
      onDragOver={event => {
        if (!event.dataTransfer.types.includes(stencilMime) && !event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
      }}
      onDrop={dropOnCanvas}
      className="canvas-no-select relative isolate h-full w-full overflow-hidden select-none bg-(--canvas)">
      <svg ref={svg} tabIndex={0} role="group" aria-label="矢量绘图画布" data-mode={mode}
        className="block h-full w-full touch-none outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--canvas-accent)"
        style={{ cursor, backgroundColor: grayscale ? undefined : canvas.background }} {...handlers}>
        {grayscale && <rect width="100%" height="100%" fill={paint(paperColor)} style={{ filter: 'grayscale(1)' }} pointerEvents="none" />}
        {!grayscale && canvas.gridEnabled && <>
          <defs>
            <pattern id={gridId} patternUnits="userSpaceOnUse"
              width={canvas.gridSize} height={canvas.gridSize} x={-canvas.gridSize / 2} y={-canvas.gridSize / 2}
              patternTransform={`translate(${panX} ${panY}) scale(${zoom})`}>
              <circle cx={canvas.gridSize / 2} cy={canvas.gridSize / 2} r={1} fill="var(--dot)" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill={`url(#${gridId})`} pointerEvents="none" />
        </>}
        <ConnectorMarkerDefs elements={artwork.elements} draft={visibleDraft} prefix={markerPrefix} />
        <g transform={`translate(${panX} ${panY}) scale(${zoom})`}>
          <g style={grayscale ? { filter: 'grayscale(1)' } : undefined}>
            <ElementLayer elements={artwork.elements} zoom={zoom} editingId={editingId} markerPrefix={markerPrefix} background={paperColor} />
            {visibleDraft && <g pointerEvents="none" opacity={0.8}>
              <ElementRenderer element={visibleDraft} elements={artwork.elements} zoom={zoom} markerPrefix={markerPrefix} background={paperColor} />
            </g>}
          </g>
          <GuidesOverlay guides={activeGuides} zoom={zoom} />
          <SearchHighlight />
          {tool === 'select' && !editing && (
            <SelectionOverlay elements={elements} selectedIds={selectedIds} zoom={zoom} rotationAngle={rotationAngle}
              transformMode={mode} fromCenter={transformFromCenter}
              selectionTransformOverlay={selectionTransformOverlay} />
          )}
          {showAnchors && <AnchorsOverlay elements={elements} hoveredAnchor={hoveredAnchor} zoom={zoom} />}
          {marquee && <MarqueeOverlay bounds={marquee} zoom={zoom} />}
        </g>
      </svg>
      {elements.length === 0 && (tool === 'select' || tool === 'hand') && <EmptyCanvasWelcome size={size} />}
      {mode === 'idle' && !mapPanning && (
        <FloatingActionBar elements={elements} selectedIds={selectedIds} size={size} viewport={viewport} />
      )}
      {editing && <InlineTextEditor key={editing.id} element={editing} elements={artwork.elements} viewport={viewport} background={paperColor} />}
      <CanvasStatusBar size={size} viewport={viewport} selectedCount={selectedIds.length} worldPoint={worldPoint}
        selectedElement={selectedIds.length === 1 ? elements.find(el => el.id === selectedIds[0]) : undefined}>
        <CanvasMiniMap size={size} elements={artwork.elements} background={paperColor} grayscale={grayscale} viewport={viewport} onPanningChange={setMapPanning} />
      </CanvasStatusBar>
    </div>
  );
}
