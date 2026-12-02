import { memo } from 'react';
import { computeConnectorPathPoints } from '../../core/connectors/router';
import { getElementAABB, getElementCenter, getUnionBounds } from '../../core/geometry/bounds';
import type { CanvasElement, Point, ResizeHandle } from '../../core/model/types';

const primary = 'var(--primary, #2563EB)';
const surface = 'var(--surface, white)';
const handles: readonly ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const resizeCursors = ['nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize'];

interface HandleProps {
  kind: ResizeHandle | 'rotate' | 'start' | 'end';
  elementId: string;
  point: Point;
  zoom: number;
  cursor: string;
  round?: boolean;
  endpoint?: boolean;
}

function Handle({ kind, elementId, point, zoom, cursor, round, endpoint }: HandleProps) {
  return (
    <g data-element-id={elementId} data-handle={kind} cursor={cursor}
      transform={`translate(${point.x} ${point.y}) scale(${1 / zoom})`}>
      <circle r={9} pointerEvents="all" fill="transparent" />
      {round
        ? <circle r={endpoint ? 5 : 4.5} stroke={endpoint ? '#10B981' : primary}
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
}

export const SelectionOverlay = memo(function SelectionOverlay({
  elements, selectedIds, zoom, rotationAngle,
}: SelectionOverlayProps) {
  if (!selectedIds.length) return null;
  const ids = new Set(selectedIds);
  const selected = elements.filter(element => element.visible && ids.has(element.id));
  if (selected.length === 0) return null;
  if (selectedIds.length > 1) {
    const bounds = getUnionBounds(selected);
    return <rect {...bounds} pointerEvents="none" fill="none" stroke={primary}
      strokeWidth={1.5 / zoom} strokeDasharray={`${5 / zoom} ${4 / zoom}`} />;
  }

  const element = selected[0];
  const connector = element.type === 'arrow' || element.type === 'line' ? element : null;
  // Connector endpoints and route bounds are already in world coordinates.
  const bounds = connector ? getElementAABB(connector) : element;
  const { x, y, width, height } = bounds;
  const center = getElementCenter(bounds);
  const rotation = connector ? 0 : element.rotation;
  const rotationHandle = { x: center.x, y: y - 26 / zoom };
  const cursorOffset = Math.round(rotation / 45);
  const path = connector ? computeConnectorPathPoints(connector, elements) : [];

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
      {connector && !element.locked && <>
        <Handle kind="start" elementId={element.id} point={path[0] ?? connector.startPoint}
          zoom={zoom} cursor="crosshair" round endpoint />
        <Handle kind="end" elementId={element.id} point={path[path.length - 1] ?? connector.endPoint}
          zoom={zoom} cursor="crosshair" round endpoint />
      </>}
    </g>
  );
});
