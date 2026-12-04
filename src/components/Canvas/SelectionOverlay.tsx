import { memo } from 'react';
import { isConnectableShape } from '../../core/connectors/anchors';
import { computeConnectorPathPoints, computeConnectorSvgPath } from '../../core/connectors/router';
import { getEditableSelection } from '../../core/frames/membership';
import { getElementAABB, getElementCenter, getUnionBounds, rotatePoint } from '../../core/geometry/bounds';
import type { SelectionTransformOverlay } from '../../core/geometry/selectionTransform';
import type { AnchorSide, Bounds, CanvasElement, Point, ResizeHandle } from '../../core/model/types';
import { layoutElementText } from '../../core/text/layout';
import { useEditorStore } from '../../store/useEditorStore';

const primary = 'var(--canvas-accent, #2563EB)';
const surface = 'var(--canvas-surface, white)';
const handles: readonly ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const resizeCursors = ['nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize'];
const sideNames = { top: '上', right: '右', bottom: '下', left: '左' };

function extensionPoints(bounds: Bounds, zoom: number): { side: AnchorSide; point: Point }[] {
  const { x, y, width, height } = bounds;
  const center = getElementCenter(bounds);
  const gap = 18 / zoom;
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
      <circle r={10} fill="transparent" />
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
}

function Handle({ kind, elementId, point, zoom, cursor, round, endpoint, label }: HandleProps) {
  return (
    <g data-element-id={elementId} data-handle={kind} cursor={cursor} aria-label={label}
      transform={`translate(${point.x} ${point.y}) scale(${1 / zoom})`}>
      {label && <title>{label}</title>}
      <circle r={9} pointerEvents="all" fill="transparent" />
      {round
        ? <circle r={endpoint ? 5 : 4.5} stroke={primary}
            strokeWidth={2} fill={surface} pointerEvents="none" />
        : <rect x={-4} y={-4} width={8} height={8} rx={1}
            stroke={primary} strokeWidth={1.5} fill={surface} pointerEvents="none" />}
    </g>
  );
}

interface SelectionOverlayProps {
  elements: CanvasElement[];
  selectedIds: string[];
  zoom: number;
  rotationAngle?: number | null;
  selectionTransformOverlay?: SelectionTransformOverlay | null;
}

export const SelectionOverlay = memo(function SelectionOverlay({
  elements, selectedIds, zoom, rotationAngle, selectionTransformOverlay,
}: SelectionOverlayProps) {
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
    const rotationHandle = { x: center.x, y: y - 26 / zoom };
    const cursorOffset = Math.round(rotation / 45);
    return <g pointerEvents="none" data-selection-transform=""
      transform={`rotate(${rotation} ${center.x} ${center.y})`}>
      <rect {...bounds} fill="none" stroke={primary}
        strokeWidth={1.5 / zoom} strokeDasharray={`${5 / zoom} ${4 / zoom}`} />
      {movable.length > 0 && <>
        <line x1={center.x} y1={y} x2={rotationHandle.x} y2={rotationHandle.y}
          stroke={primary} strokeWidth={1 / zoom} />
        {(['nw', 'ne', 'se', 'sw'] as const).map((handle, index) => <Handle key={handle} kind={handle}
          point={{ x: handle.includes('w') ? x : x + width, y: handle.includes('n') ? y : y + height }}
          zoom={zoom} cursor={resizeCursors[((index * 2 + cursorOffset) % 4 + 4) % 4]} />)}
        <Handle kind="rotate" point={rotationHandle} zoom={zoom} cursor="grab" round />
      </>}
      {rotationAngle != null && <g
        transform={`translate(${rotationHandle.x} ${rotationHandle.y}) rotate(${-rotation}) scale(${1 / zoom})`}>
        <rect x={12} y={-10} width={42} height={20} rx={5} fill="#1E293B" />
        <text x={33} y={0} textAnchor="middle" dominantBaseline="central"
          fontSize={11} fill="#FFFFFF">{Math.round(rotationAngle) % 360}°</text>
      </g>}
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
    ? extensionPoints(getElementAABB(element), zoom) : [];
  const rotationHandle = { x: center.x, y: y - 26 / zoom };
  // Keep the rotation grip clear of the four extension targets, also after rotation.
  for (let attempt = 0; attempt < extensions.length * 2; attempt++) {
    const grip = rotatePoint(rotationHandle, center, rotation);
    if (extensions.every(({ point }) => Math.hypot(point.x - grip.x, point.y - grip.y) >= 20 / zoom)) break;
    rotationHandle.y -= 20 / zoom;
  }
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
          <line x1={center.x} y1={y} x2={rotationHandle.x} y2={rotationHandle.y}
            stroke={primary} strokeWidth={1 / zoom} />
          {handles.map((handle, i) => {
            const point = {
              x: handle.includes('w') ? x : handle.includes('e') ? x + width : center.x,
              y: handle.includes('n') ? y : handle.includes('s') ? y + height : center.y,
            };
            const direction = ((i + cursorOffset) % 4 + 4) % 4;
            return <Handle key={handle} kind={handle} point={point} elementId={element.id}
              zoom={zoom} cursor={resizeCursors[direction]} />;
          })}
          <Handle kind="rotate" elementId={element.id} point={rotationHandle}
            zoom={zoom} cursor="grab" round />
        </>}
        {rotationAngle != null && (
          <g transform={`translate(${rotationHandle.x} ${rotationHandle.y}) rotate(${-rotation}) scale(${1 / zoom})`}>
            <rect x={12} y={-10} width={42} height={20} rx={5} fill="#1E293B" />
            <text x={33} y={0} textAnchor="middle" dominantBaseline="central"
              fontSize={11} fill="#FFFFFF">{Math.round(rotationAngle) % 360}°</text>
          </g>
        )}
      </g>
      {extensions.map(({ point, side }) => <ExtendButton key={side} elementId={element.id}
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
