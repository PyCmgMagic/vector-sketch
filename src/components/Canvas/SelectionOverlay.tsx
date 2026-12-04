import { memo, useState, useSyncExternalStore } from 'react';
import { isConnectableShape } from '../../core/connectors/anchors';
import { computeConnectorPathPoints, computeConnectorSvgPath } from '../../core/connectors/router';
import { getEditableSelection } from '../../core/frames/membership';
import { getElementAABB, getElementCenter, getUnionBounds, rotatePoint } from '../../core/geometry/bounds';
import type { SelectionTransformOverlay } from '../../core/geometry/selectionTransform';
import type { AnchorSide, Bounds, CanvasElement, Point, ResizeHandle } from '../../core/model/types';
import { layoutElementText } from '../../core/text/layout';
import { useEditorStore } from '../../store/useEditorStore';
import './SelectionOverlay.css';

const primary = 'var(--canvas-accent, #2563EB)';
const surface = 'var(--canvas-surface, white)';
const handles: readonly ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const resizeCursors = ['nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize'];
const sideNames = { top: '上', right: '右', bottom: '下', left: '左' };
const handleNames = {
  nw: '左上缩放手柄', n: '上侧缩放手柄', ne: '右上缩放手柄', e: '右侧缩放手柄',
  se: '右下缩放手柄', s: '下侧缩放手柄', sw: '左下缩放手柄', w: '左侧缩放手柄',
  rotate: '旋转手柄', start: '连线起点手柄', end: '连线终点手柄', label: '调整连线标签位置',
};

const coarsePointerQuery = '(pointer: coarse)';
const isCoarsePointer = () => window.matchMedia(coarsePointerQuery).matches;
const serverCoarsePointer = () => false;
function subscribeCoarsePointer(listener: () => void) {
  const query = window.matchMedia(coarsePointerQuery);
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
}

function formatMeasurement(value: number) {
  const rounded = Math.round(value * 10) / 10;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function TransformHud({ point, zoom, rotation, text, kind, label }: {
  point: Point; zoom: number; rotation: number; text: string; kind: 'size' | 'rotation'; label: string;
}) {
  const width = Math.max(44, text.length * 7 + 20);
  return <g data-transform-hud={kind} role="status" aria-label={label} pointerEvents="none"
    transform={`translate(${point.x} ${point.y}) rotate(${-rotation}) scale(${1 / zoom})`}>
    <rect x={-width / 2} y={-12} width={width} height={24} rx={6}
      fill={surface} stroke={primary} strokeWidth={1} />
    <text x={0} y={0} textAnchor="middle" dominantBaseline="central" className="selection-transform-hud-text"
      fontSize={11} fill="var(--canvas-ink, #111111)">{text}</text>
  </g>;
}

function CenterMarker({ center, zoom, rotation }: { center: Point; zoom: number; rotation: number }) {
  return <g data-transform-center="" role="img" aria-label="中心缩放" pointerEvents="none"
    transform={`translate(${center.x} ${center.y}) rotate(${-rotation}) scale(${1 / zoom})`}>
    <circle r={4} fill={surface} />
    <path d="M -7 0 H 7 M 0 -7 V 7" stroke={primary} strokeWidth={1.5} fill="none" />
  </g>;
}

// Touch targets normally measure 28 px. On small objects, preserve outside space
// while partitioning the inside space between neighbors, so no handle covers one
// of its neighbors. Intermediate side grips disappear only on coarse pointers.
function touchHandleBounds(handle: ResizeHandle, width: number, height: number, cornersOnly = false): Bounds {
  const west = handle.includes('w'), east = handle.includes('e');
  const north = handle.includes('n'), south = handle.includes('s');
  const corner = (west || east) && (north || south);
  const innerX = Math.max(0, width / (corner && !cornersOnly && width >= 56 ? 4 : 2) - 1);
  const innerY = Math.max(0, height / (corner && !cornersOnly && height >= 56 ? 4 : 2) - 1);
  const x = east ? -Math.min(14, innerX) : -14;
  const right = west ? Math.min(14, innerX) : 14;
  const y = south ? -Math.min(14, innerY) : -14;
  const bottom = north ? Math.min(14, innerY) : 14;
  return { x, y, width: right - x, height: bottom - y };
}

function extensionPoints(bounds: Bounds, zoom: number, coarse: boolean): { side: AnchorSide; point: Point }[] {
  const { x, y, width, height } = bounds;
  const center = getElementCenter(bounds);
  const gap = (coarse ? 38 : 18) / zoom;
  return [
    { side: 'top', point: { x: center.x, y: y - gap } },
    { side: 'right', point: { x: x + width + gap, y: center.y } },
    { side: 'bottom', point: { x: center.x, y: y + height + gap } },
    { side: 'left', point: { x: x - gap, y: center.y } },
  ];
}

function ExtendButton({ elementId, point, side, zoom }: {
  elementId: string; point: Point; side: AnchorSide; zoom: number;
}) {
  const label = `向${sideNames[side]}延伸节点`;
  const extend = () => useEditorStore.getState().extendFromAnchor(elementId, side);
  return (
    <g data-extend-side={side} role="button" tabIndex={0} aria-label={label} pointerEvents="all"
      transform={`translate(${point.x} ${point.y}) scale(${1 / zoom})`}
      className="group cursor-pointer outline-none"
      onPointerDown={event => { if (event.button === 0) event.stopPropagation(); }}
      onClick={event => { event.stopPropagation(); extend(); }}
      onDoubleClick={event => event.stopPropagation()}
      onKeyDown={event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) extend();
      }}>
      <title>{label}</title>
      <circle r={10} fill="transparent" className="selection-extension-target" />
      <circle r={7.5} strokeWidth={1.25} className="fill-(--canvas-surface) stroke-(--canvas-accent) group-hover:fill-(--canvas-accent) group-focus-visible:fill-(--canvas-accent)" />
      <path d="M -3 0 H 3 M 0 -3 V 3" fill="none" strokeWidth={1.5} strokeLinecap="round"
        className="stroke-(--canvas-accent) group-hover:stroke-(--canvas-surface) group-focus-visible:stroke-(--canvas-surface)" />
    </g>
  );
}

interface HandleProps {
  kind: ResizeHandle | 'rotate' | 'start' | 'end' | 'label';
  elementId?: string;
  point: Point;
  zoom: number;
  cursor: string;
  round?: boolean;
  endpoint?: boolean;
  label?: string;
  touchBounds?: Bounds;
  compactHidden?: boolean;
}

function Handle({ kind, elementId, point, zoom, cursor, round, endpoint, label = handleNames[kind],
  touchBounds = { x: -14, y: -14, width: 28, height: 28 }, compactHidden }: HandleProps) {
  return (
    <g data-handle-element-id={elementId} data-handle={kind} cursor={cursor} role="img" aria-label={label}
      className={compactHidden ? 'selection-handle selection-handle-compact-hidden' : 'selection-handle'}
      transform={`translate(${point.x} ${point.y}) scale(${1 / zoom})`}>
      <title>{label}</title>
      <circle r={9} pointerEvents="all" fill="transparent" className="selection-handle-pointer-target" />
      <rect {...touchBounds} pointerEvents="all" fill="transparent" className="selection-handle-touch-target" />
      {round
        ? <circle r={endpoint ? 5 : 4.5} stroke={primary}
            strokeWidth={2} fill={surface} pointerEvents="none" />
        : <rect x={-4} y={-4} width={8} height={8} rx={1}
            stroke={primary} strokeWidth={1.5} fill={surface} pointerEvents="none" />}
    </g>
  );
}

function RotationGrip({ elementId, center, top, rotation, zoom, coarse, rotating, enabled, extensions = [], rotationAngle }: {
  elementId?: string;
  center: Point;
  top: number;
  rotation: number;
  zoom: number;
  coarse: boolean;
  rotating: boolean;
  enabled: boolean;
  extensions?: readonly { point: Point }[];
  rotationAngle?: number | null;
}) {
  function idleRadius() {
    const handle = { x: center.x, y: top - (coarse ? 36 : 26) / zoom };
    for (let attempt = 0; attempt < extensions.length * 2; attempt++) {
      const grip = rotatePoint(handle, center, rotation);
      if (extensions.every(({ point }) => Math.hypot(point.x - grip.x, point.y - grip.y) >= (coarse ? 36 : 20) / zoom)) break;
      handle.y -= (coarse ? 38 : 20) / zoom;
    }
    return center.y - handle.y;
  }

  const [snapshot, setSnapshot] = useState(() => ({ rotating, radius: idleRadius() }));
  const radius = rotating ? snapshot.radius : idleRadius();
  // Adjust this component's own snapshot before React commits its children.
  // The first rotating render therefore retains the last visible idle radius;
  // no effect, pointer sample or collision reflow can move it away from the hand.
  if (snapshot.rotating !== rotating || (!rotating && snapshot.radius !== radius)) {
    setSnapshot({ rotating, radius });
  }
  const point = { x: center.x, y: center.y - radius };

  return <>
    {enabled && <>
      <line x1={center.x} y1={top} x2={point.x} y2={point.y} stroke={primary} strokeWidth={1 / zoom} />
      <Handle kind="rotate" elementId={elementId} point={point} zoom={zoom} cursor={rotating ? 'grabbing' : 'grab'} round />
    </>}
    {rotationAngle != null && <TransformHud point={{ x: point.x + 42 / zoom, y: point.y }}
      zoom={zoom} rotation={rotation} text={`${formatMeasurement(rotationAngle)}°`} kind="rotation"
      label={`旋转角度 ${formatMeasurement(rotationAngle)} 度`} />}
  </>;
}

interface SelectionOverlayProps {
  elements: CanvasElement[];
  selectedIds: string[];
  zoom: number;
  rotationAngle?: number | null;
  selectionTransformOverlay?: SelectionTransformOverlay | null;
  transformMode?: string;
  fromCenter?: boolean;
}

export const SelectionOverlay = memo(function SelectionOverlay({
  elements, selectedIds, zoom, rotationAngle, selectionTransformOverlay, transformMode, fromCenter,
}: SelectionOverlayProps) {
  const coarse = useSyncExternalStore(subscribeCoarsePointer, isCoarsePointer, serverCoarsePointer);
  const resizing = transformMode === 'resizing' || transformMode === 'resizing-selection';
  const rotating = transformMode === 'rotating' || transformMode === 'rotating-selection';
  if (!selectedIds.length) return null;
  const ids = new Set(selectedIds);
  const selected = elements.filter(element => element.visible && ids.has(element.id));
  if (selected.length === 0) return null;
  if (selectedIds.length > 1) {
    const movable = getEditableSelection(elements, selectedIds);
    const bounds = selectionTransformOverlay?.bounds ?? getUnionBounds(movable.length ? movable : selected);
    if (!bounds) return null;
    const { x, y, width, height } = bounds;
    const center = getElementCenter(bounds);
    const rotation = selectionTransformOverlay?.rotation ?? 0;
    const cursorOffset = Math.round(rotation / 45);
    return <g pointerEvents="none" data-selection-transform=""
      transform={`rotate(${rotation} ${center.x} ${center.y})`}>
      <rect {...bounds} fill="none" stroke={primary}
        strokeWidth={1.5 / zoom} strokeDasharray={`${5 / zoom} ${4 / zoom}`} />
      {movable.length > 0 && <>
        {(['nw', 'ne', 'se', 'sw'] as const).map((handle, index) => <Handle key={handle} kind={handle}
          point={{ x: handle.includes('w') ? x : x + width, y: handle.includes('n') ? y : y + height }}
          zoom={zoom} touchBounds={touchHandleBounds(handle, width * zoom, height * zoom, true)}
          cursor={resizeCursors[((index * 2 + cursorOffset) % 4 + 4) % 4]} />)}
      </>}
      <RotationGrip key="selection" center={center} top={y} rotation={rotation} zoom={zoom} coarse={coarse}
        rotating={rotating} enabled={movable.length > 0} rotationAngle={rotationAngle} />
      {resizing && <TransformHud point={{ x: center.x, y: y + height + 24 / zoom }} zoom={zoom} rotation={rotation}
        text={`${formatMeasurement(width)} × ${formatMeasurement(height)}`} kind="size"
        label={`宽度 ${formatMeasurement(width)}，高度 ${formatMeasurement(height)}`} />}
      {resizing && fromCenter && <CenterMarker center={center} zoom={zoom} rotation={rotation} />}
    </g>;
  }

  const element = selected[0];
  const connector = element.type === 'arrow' || element.type === 'line' ? element : null;
  // Connector endpoints and route bounds are already in world coordinates.
  const bounds = connector ? getElementAABB(connector) : element;
  const { x, y, width, height } = bounds;
  const center = getElementCenter(bounds);
  const rotation = connector ? 0 : element.rotation;
  const extensions = !element.locked && isConnectableShape(element)
    ? extensionPoints(getElementAABB(element), zoom, coarse) : [];
  const cursorOffset = Math.round(rotation / 45);
  const path = connector ? computeConnectorPathPoints(connector, elements) : [];
  const labelBox = connector?.label?.text.trim()
    ? layoutElementText(connector, computeConnectorSvgPath(connector, elements).midpoint).box : null;

  return (
    <g pointerEvents="none">
      <g transform={`rotate(${rotation} ${center.x} ${center.y})`}>
        <rect x={x} y={y} width={width} height={height} fill="none"
          stroke={primary} strokeWidth={1.5 / zoom} />
        {!element.locked && <>
          {handles.map((handle, i) => {
            const point = {
              x: handle.includes('w') ? x : handle.includes('e') ? x + width : center.x,
              y: handle.includes('n') ? y : handle.includes('s') ? y + height : center.y,
            };
            const direction = ((i + cursorOffset) % 4 + 4) % 4;
            return <Handle key={handle} kind={handle} point={point} elementId={element.id}
              touchBounds={touchHandleBounds(handle, width * zoom, height * zoom)}
              compactHidden={(handle === 'n' || handle === 's') ? width * zoom < 56
                : (handle === 'e' || handle === 'w') && height * zoom < 56}
              zoom={zoom} cursor={resizeCursors[direction]} />;
          })}
        </>}
        <RotationGrip key={element.id} elementId={element.id} center={center} top={y} rotation={rotation}
          zoom={zoom} coarse={coarse} rotating={rotating} enabled={!element.locked}
          extensions={extensions} rotationAngle={rotationAngle} />
        {resizing && <TransformHud point={{ x: center.x, y: y + height + 24 / zoom }} zoom={zoom} rotation={rotation}
          text={`${formatMeasurement(width)} × ${formatMeasurement(height)}`} kind="size"
          label={`宽度 ${formatMeasurement(width)}，高度 ${formatMeasurement(height)}`} />}
        {resizing && fromCenter && <CenterMarker center={center} zoom={zoom} rotation={rotation} />}
      </g>
      {!resizing && !rotating && extensions.map(({ point, side }) => <ExtendButton key={side} elementId={element.id}
        point={point} side={side} zoom={zoom} />)}
      {connector && !element.locked && <>
        <Handle kind="start" elementId={element.id} point={path[0] ?? connector.startPoint}
          zoom={zoom} cursor="crosshair" round endpoint />
        <Handle kind="end" elementId={element.id} point={path[path.length - 1] ?? connector.endPoint}
          zoom={zoom} cursor="crosshair" round endpoint />
        {labelBox && <Handle kind="label" elementId={element.id}
          point={{ x: labelBox.x + labelBox.width + 10 / zoom, y: labelBox.y + labelBox.height / 2 }} zoom={zoom} cursor="move"
          label="调整连线标签位置" />}
      </>}
    </g>
  );
});
