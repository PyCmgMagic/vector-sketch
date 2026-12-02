import { Map as MapIcon, Minimize2 } from 'lucide-react';
import { memo, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { computeConnectorPathPoints, connectorPathFromPoints } from '../../core/connectors/router';
import { getUnionBounds, screenToWorld } from '../../core/geometry/bounds';
import type { Bounds, CanvasElement, ViewportState } from '../../core/model/types';
import { useEditorStore } from '../../store/useEditorStore';
import { paint } from './paint';

interface MapProps {
  background: string;
  grayscale: boolean;
  elements: CanvasElement[];
  viewport: ViewportState;
  size: { width: number; height: number };
  onPanningChange: (panning: boolean) => void;
}

function mapViewBox(content: Bounds | null, view: Bounds) {
  const left = Math.min(content?.x ?? view.x, view.x);
  const top = Math.min(content?.y ?? view.y, view.y);
  const right = Math.max(content ? content.x + content.width : left, view.x + view.width);
  const bottom = Math.max(content ? content.y + content.height : top, view.y + view.height);
  const padding = Math.max(1, (right - left) * 0.05, (bottom - top) * 0.05);
  return `${left - padding} ${top - padding} ${right - left + padding * 2} ${bottom - top + padding * 2}`;
}

const MapArtwork = memo(function MapArtwork({ elements }: { elements: CanvasElement[] }) {
  const lookup = new Map(elements.map(el => [el.id, el]));
  return elements.map(el => {
    if (!el.visible) return null;
    const { x, y, width, height, style } = el;
    const stroke = { stroke: paint(style.stroke), vectorEffect: 'non-scaling-stroke', strokeWidth: 1 } as const;
    if (el.type === 'line' || el.type === 'arrow') {
      const points = computeConnectorPathPoints(el, lookup);
      return <path key={el.id} d={connectorPathFromPoints(el.routeMode, points).d} fill="none" {...stroke} opacity={style.opacity} />;
    }
    const transform = el.rotation ? `rotate(${el.rotation} ${x + width / 2} ${y + height / 2})` : undefined;
    if (el.type === 'image') {
      return <image key={el.id} href={el.src} x={x} y={y} width={width} height={height}
        preserveAspectRatio="none" transform={transform} opacity={style.opacity} />;
    }
    if (el.type === 'freehand') {
      return <polyline key={el.id} points={el.points.map(p => `${x + p.x},${y + p.y}`).join(' ')}
        transform={transform} fill="none" {...stroke} opacity={style.opacity} />;
    }
    const fill = el.type === 'text' ? el.color : style.fill;
    return <rect key={el.id} x={x} y={y} width={width} height={height} transform={transform}
      fill={paint(fill)} {...stroke} opacity={style.opacity} />;
  });
});

export function CanvasMiniMap({ elements, viewport, size, onPanningChange, background, grayscale }: MapProps) {
  const [expanded, setExpanded] = useState(true);
  const [dragViewBox, setDragViewBox] = useState<string | null>(null);
  const pointer = useRef<number | null>(null);
  const mapId = useId();
  const setViewport = useEditorStore(s => s.setViewport);
  const content = useMemo(() => getUnionBounds(elements.filter(el => el.visible)), [elements]);
  const view = {
    ...screenToWorld({ x: 0, y: 0 }, viewport),
    width: size.width / viewport.zoom, height: size.height / viewport.zoom,
  };
  const viewBox = dragViewBox ?? mapViewBox(content, view);

  function panToPointer(event: PointerEvent<SVGSVGElement>) {
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix) return;
    const world = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    setViewport({
      panX: size.width / 2 - world.x * viewport.zoom,
      panY: size.height / 2 - world.y * viewport.zoom,
    });
  }

  function startDrag(event: PointerEvent<SVGSVGElement>) {
    if (event.button !== 0 || pointer.current !== null) return;
    pointer.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    // Keep the reference frame stable while the live viewport moves underneath the pointer.
    setDragViewBox(viewBox);
    onPanningChange(true);
    panToPointer(event);
  }

  function endDrag(event: PointerEvent<SVGSVGElement>) {
    if (pointer.current !== event.pointerId) return;
    pointer.current = null;
    setDragViewBox(null);
    onPanningChange(false);
  }

  function panWithKeys(event: KeyboardEvent<SVGSVGElement>) {
    const { panX, panY } = viewport;
    const directions: Record<string, [number, number]> = {
      ArrowRight: [-size.width / 10, 0], ArrowLeft: [size.width / 10, 0],
      ArrowDown: [0, -size.height / 10], ArrowUp: [0, size.height / 10],
    };
    const delta = directions[event.key];
    if (!delta) return;
    event.preventDefault();
    event.stopPropagation();
    setViewport({ panX: panX + delta[0], panY: panY + delta[1] });
  }

  return (
    <div data-expanded={expanded}
      className="pointer-events-auto relative h-8 w-8 max-w-full overflow-hidden rounded-lg border border-(--border) bg-(--surface) text-(--ink) shadow-sm transition-[width,height] duration-100 ease-out data-[expanded=true]:h-[104px] data-[expanded=true]:w-[164px] data-[expanded=true]:duration-150 motion-reduce:transition-none">
      <svg id={mapId} viewBox={viewBox} role="group" aria-label="小地图，按方向键平移画布"
        tabIndex={expanded ? 0 : -1} aria-hidden={!expanded}
        className={`absolute right-0 bottom-0 h-[102px] w-[162px] cursor-crosshair touch-none transition-opacity duration-100 motion-reduce:transition-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--primary) ${expanded ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
        style={{ backgroundColor: background, filter: grayscale ? 'grayscale(1)' : undefined }}
        onKeyDown={panWithKeys}
        onPointerDown={startDrag}
        onPointerMove={event => { if (pointer.current === event.pointerId) panToPointer(event); }}
        onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}>
        <MapArtwork elements={elements} />
        <rect {...view} fill="var(--primary)" fillOpacity="0.09" stroke="var(--primary)" strokeWidth="1.5"
          vectorEffect="non-scaling-stroke" pointerEvents="none" />
      </svg>
      <button type="button" aria-expanded={expanded} aria-controls={mapId}
        aria-label={expanded ? '收起小地图' : '展开小地图'} title={expanded ? '收起小地图' : '展开小地图'}
        className="absolute right-0 bottom-0 grid size-[30px] place-items-center rounded-tl-md bg-(--surface)/90 hover:text-(--primary) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--primary)"
        onClick={() => setExpanded(open => !open)}>
        {expanded ? <Minimize2 aria-hidden="true" size={14} /> : <MapIcon aria-hidden="true" size={15} />}
      </button>
    </div>
  );
}
