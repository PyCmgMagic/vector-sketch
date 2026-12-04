import { memo } from 'react';
import type { Bounds, SnapGuide } from '../../core/model/types';

export const GuidesOverlay = memo(function GuidesOverlay({ guides, zoom }: {
  guides: SnapGuide[];
  zoom: number;
}) {
  return (
    <g pointerEvents="none" stroke="var(--canvas-guide)" strokeWidth={1 / zoom}>
      {guides.map(({ orientation, position, start, end }) => {
        const vertical = orientation === 'vertical';
        return <line key={`${orientation}-${position}-${start}-${end}`}
          x1={vertical ? position : start} y1={vertical ? start : position}
          x2={vertical ? position : end} y2={vertical ? end : position} />;
      })}
    </g>
  );
});

export function MarqueeOverlay({ bounds, zoom }: { bounds: Bounds; zoom: number }) {
  return <rect {...bounds} pointerEvents="none" fill="var(--canvas-accent)" fillOpacity={0.1}
    stroke="var(--canvas-accent)" strokeWidth={1 / zoom} />;
}
