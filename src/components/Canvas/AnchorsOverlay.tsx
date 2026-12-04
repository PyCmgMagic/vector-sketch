import { memo } from 'react';
import { getShapeAnchors, isConnectableShape } from '../../core/connectors/anchors';
import type { AnchorPoint, CanvasElement } from '../../core/model/types';

const anchorColor = 'var(--canvas-accent)';

const ShapeAnchors = memo(function ShapeAnchors({ elements, zoom }: {
  elements: CanvasElement[];
  zoom: number;
}) {
  return (
    <g stroke={anchorColor} strokeWidth={1.5 / zoom} fill="var(--canvas-surface, white)">
      {elements.map(element => element.visible && isConnectableShape(element) && (
        <g key={element.id}>
          {getShapeAnchors(element).map(anchor => (
            <circle key={anchor.side} cx={anchor.x} cy={anchor.y} r={3.5 / zoom} />
          ))}
        </g>
      ))}
    </g>
  );
});

export const AnchorsOverlay = memo(function AnchorsOverlay({ elements, hoveredAnchor, zoom }: {
  elements: CanvasElement[];
  hoveredAnchor: AnchorPoint | null;
  zoom: number;
}) {
  return (
    <g pointerEvents="none">
      <ShapeAnchors elements={elements} zoom={zoom} />
      {hoveredAnchor && <g transform={`translate(${hoveredAnchor.x} ${hoveredAnchor.y}) scale(${1 / zoom})`}>
        <circle r={9} fill={anchorColor} fillOpacity={0.18} />
        <circle r={5} fill={anchorColor} stroke="var(--canvas-surface, white)" strokeWidth={1.5} />
      </g>}
    </g>
  );
});
