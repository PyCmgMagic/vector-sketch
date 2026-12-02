import { memo } from 'react';
import type { ReactNode } from 'react';
import { isConnectableShape } from '../../core/connectors/anchors';
import { computeConnectorSvgPath } from '../../core/connectors/router';
import { getElementCenter } from '../../core/geometry/bounds';
import { pointsToSmoothSvgPath } from '../../core/geometry/path';
import { cylinderCapRadius, documentWaveHeight, parallelogramSkew } from '../../core/geometry/shapes';
import { FONT_FAMILY_STACKS } from '../../core/io/exportSvg';
import type { ArrowHead, CanvasElement, Point } from '../../core/model/types';
import { paint } from './paint';
import { LINE_HEIGHT, textLayout } from './textLayout';
import type { EditableElement } from './textLayout';

function markerId(prefix: string, head: ArrowHead, color: string) {
  const encoded = Array.from(color.toLowerCase(), char => char.charCodeAt(0).toString(16)).join('-');
  return `${prefix}-${head}-${encoded}`;
}

interface MarkerProps {
  prefix: string;
  elements: CanvasElement[];
  draft?: CanvasElement | null;
}

export const ConnectorMarkerDefs = memo(function ConnectorMarkerDefs({ prefix, elements, draft }: MarkerProps) {
  const markers = new Map<string, ReactNode>();
  function collect(element: CanvasElement) {
    if (!element.visible || (element.type !== 'arrow' && element.type !== 'line')) return;
    const color = paint(element.style.stroke);
    for (const head of [element.startHead, element.endHead]) {
      if (head === 'none') continue;
      const id = markerId(prefix, head, color);
      if (markers.has(id)) continue;
      const arrow = head === 'arrow';
      markers.set(id, (
        <marker key={id} id={id} refX={0} refY={0} markerUnits="strokeWidth" orient="auto-start-reverse"
          viewBox={arrow ? '-8 -3 8 6' : '-2 -2 4 4'} markerWidth={arrow ? 8 : 4} markerHeight={arrow ? 6 : 4}>
          {arrow ? <path d="M -8 -3 L 0 0 L -8 3 Z" fill={color} /> : <circle r={2} fill={color} />}
        </marker>
      ));
    }
  }
  elements.forEach(collect);
  if (draft) collect(draft);
  return <defs>
    <filter id={prefix + '-shadow'} x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx={0} dy={4} stdDeviation={6} floodColor="#0F172A" floodOpacity={0.12} />
    </filter>
    {Array.from(markers.values())}
  </defs>;
});

function ElementText({ element, background, midpoint }: { element: EditableElement; background: string; midpoint?: Point }) {
  const { label, align, anchor, weight, box, capsule } = textLayout(element, midpoint);
  const lines = label.text.split(/\r\n?|\n/);
  const x = box.x + box.width * anchor;
  const firstY = element.type === 'text' ? element.y + label.fontSize / 2
    : box.y + (box.height - (lines.length - 1) * label.fontSize * LINE_HEIGHT) / 2;
  return <>
    {capsule && <rect {...box} rx={box.height / 2} fill={paint(background)} stroke="none" />}
    <text x={x} y={firstY} dominantBaseline="central" xmlSpace="preserve" style={{ whiteSpace: 'pre' }}
      textAnchor={align === 'left' ? 'start' : align === 'right' ? 'end' : 'middle'}
      fontFamily={FONT_FAMILY_STACKS[label.fontFamily]} fontSize={label.fontSize} fontWeight={weight}
      fill={paint(label.color)} stroke="none">
      {lines.map((line, index) => <tspan key={index} x={x} dy={index ? `${LINE_HEIGHT}em` : 0}>{line || ' '}</tspan>)}
    </text>
  </>;
}

interface ElementProps {
  element: CanvasElement;
  elements: CanvasElement[];
  markerPrefix: string;
  zoom: number;
  background: string;
  editing?: boolean;
}

export const ElementRenderer = memo(function ElementRenderer({ element, elements, markerPrefix, zoom, background, editing }: ElementProps) {
  if (!element.visible) return null;
  const { x, y, width, height, style } = element;
  const { x: cx, y: cy } = getElementCenter(element);
  const stroke = paint(style.stroke);
  const dash = style.strokeDash === 'dashed' ? `${4 * style.strokeWidth} ${2 * style.strokeWidth}`
    : style.strokeDash === 'dotted' ? `0 ${2 * style.strokeWidth}` : undefined;
  let body: ReactNode;
  let transform = element.rotation ? `rotate(${element.rotation} ${cx} ${cy})` : undefined;
  switch (element.type) {
    case 'rect':
    case 'frame':
      body = <rect x={x} y={y} width={width} height={height} rx={Math.max(0, Math.min(element.cornerRadius, width / 2, height / 2))} pointerEvents="all" />;
      break;
    case 'ellipse':
      body = <ellipse cx={cx} cy={cy} rx={width / 2} ry={height / 2} pointerEvents="all" />;
      break;
    case 'diamond':
      body = <polygon points={`${cx},${y} ${x + width},${cy} ${cx},${y + height} ${x},${cy}`} pointerEvents="all" />;
      break;
    case 'cylinder': {
      const ry = cylinderCapRadius(height);
      const topArc = `M ${x} ${y + ry} A ${width / 2} ${ry} 0 0`;
      const outer = `${topArc} 1 ${x + width} ${y + ry} L ${x + width} ${y + height - ry} A ${width / 2} ${ry} 0 0 1 ${x} ${y + height - ry} Z`;
      body = <>
        <path d={outer} pointerEvents="all" />
        <path d={`${topArc} 0 ${x + width} ${y + ry}`} fill="none" />
      </>;
      break;
    }
    case 'parallelogram': {
      const skew = parallelogramSkew(width, element.skewRatio);
      body = <polygon points={`${x + skew},${y} ${x + width},${y} ${x + width - skew},${y + height} ${x},${y + height}`} pointerEvents="all" />;
      break;
    }
    case 'document': {
      const wave = documentWaveHeight(height);
      const bottom = y + height;
      const d = `M ${x} ${y} L ${x + width} ${y} L ${x + width} ${bottom - wave}`
        + ` Q ${x + width * 0.75} ${bottom - wave * 2.1} ${cx} ${bottom - wave}`
        + ` Q ${x + width * 0.25} ${bottom + wave * 0.2} ${x} ${bottom - wave} Z`;
      body = <path d={d} pointerEvents="all" />;
      break;
    }
    case 'text':
      body = <>
        <rect x={x} y={y} width={width} height={height} fill="transparent" stroke="none" />
        {!editing && <ElementText element={element} background={background} />}
      </>;
      break;
    case 'freehand':
    case 'arrow':
    case 'line': {
      let path: string;
      let start: string | undefined;
      let end: string | undefined;
      let midpoint: Point | undefined;
      if (element.type === 'freehand') {
        path = pointsToSmoothSvgPath(element.points);
        transform = `${transform ?? ''} translate(${x} ${y})`.trim();
      } else {
        transform = undefined; // Routed vertices already have world coordinates.
        const route = computeConnectorSvgPath(element, elements);
        path = route.d;
        midpoint = route.midpoint;
        if (element.startHead !== 'none') start = `url(#${markerId(markerPrefix, element.startHead, stroke)})`;
        if (element.endHead !== 'none') end = `url(#${markerId(markerPrefix, element.endHead, stroke)})`;
      }
      body = <>
        {style.shadow && (!width || !height) && <rect
          x={(element.type === 'freehand' ? 0 : x) - 22} y={(element.type === 'freehand' ? 0 : y) - 22}
          width={width + 44} height={height + 44} fill="transparent" stroke="none" pointerEvents="none" />}
        <path d={path} fill="none" stroke="transparent" strokeDasharray="none" pointerEvents="stroke"
          strokeWidth={Math.max(style.strokeWidth, 12 / zoom)} />
        <path d={path} fill="none" markerStart={start} markerEnd={end} />
        {!editing && element.type !== 'freehand' && element.label?.text.trim() &&
          <ElementText element={element} background={background} midpoint={midpoint} />}
      </>;
      break;
    }
  }
  return (
    <g data-element-id={element.id} aria-label={element.name} transform={transform} opacity={style.opacity}
      filter={style.shadow ? `url(#${markerPrefix}-shadow)` : undefined}
      fill={paint(style.fill)} stroke={stroke} strokeWidth={style.strokeWidth}
      strokeDasharray={dash} strokeLinejoin="round" strokeLinecap="round">
      {body}
      {!editing && isConnectableShape(element) && (element.type === 'frame' || element.label) &&
        <ElementText element={element} background={background} />}
    </g>
  );
}, (previous, next) => {
  if (previous.element !== next.element || previous.editing !== next.editing ||
      previous.background !== next.background || previous.markerPrefix !== next.markerPrefix) return false;
  // Only open paths depend on screen-space hit tolerance, and only routed
  // connectors can change when another element moves.
  switch (next.element.type) {
    case 'line':
    case 'arrow':
      return previous.elements === next.elements && previous.zoom === next.zoom;
    case 'freehand':
      return previous.zoom === next.zoom;
    default:
      return true;
  }
});
