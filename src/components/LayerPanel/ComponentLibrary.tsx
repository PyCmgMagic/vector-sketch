import { useRef } from 'react';
import { screenToWorld } from '../../core/geometry/bounds';
import type { Point } from '../../core/model/types';
import { useEditorStore } from '../../store/useEditorStore';
import { createStencilElement, stencilGroups, stencilMime, type Stencil } from './stencils';
import { PersonalLibrary } from './PersonalLibrary';

const viewportSelector = '[data-canvas-viewport]';

function silhouette({ type, preset }: Stencil) {
  switch (type) {
    case 'rect':
      return <rect x="12" y="8" width="40" height="22" rx={preset.cornerRadius === 12 ? 4 : 2} />;
    case 'ellipse':
      return <ellipse cx="32" cy="19" rx="19" ry={preset.label ? 8 : 12} />;
    case 'diamond':
      return <path d="M32 4 53 19 32 34 11 19Z" />;
    case 'parallelogram':
      return <path d="M18 8H54L47 30H11Z" />;
    case 'document':
      return <path d="M14 6H50V28Q41 23 32 28T14 28Z" />;
    case 'cylinder':
      return <><path d="M16 10a16 5 0 0 1 32 0v17a16 5 0 0 1-32 0Z" /><path fill="none" d="M16 10a16 5 0 0 0 32 0" /></>;
    case 'frame':
      return <>
        <rect x="8" y="9" width="48" height="23" rx="4" strokeDasharray="4 2.5" />
        <rect x="13" y="6" width="18" height="6" rx="2" fill={preset.style.stroke} />
      </>;
    case 'text':
      return <text x="32" y="27" textAnchor="middle" fontSize="22" fontWeight="600" fill="var(--ink)" stroke="none">Aa</text>;
    case 'arrow': {
      const { routeMode } = preset;
      const path = routeMode === 'curved' ? 'M9 28C34 28 28 10 48 10'
        : routeMode === 'orthogonal' ? 'M9 28H29V10H48' : 'M9 19H48';
      const endY = routeMode === 'straight' ? 19 : 10;
      return <g stroke="var(--ink)" fill="none">
        <path d={path} strokeDasharray={preset.style.strokeDash === 'dashed' ? '4 3' : undefined} />
        <path d={`M44 ${endY - 4}l6 4-6 4`} />
      </g>;
    }
  }
}

function StencilPreview({ stencil }: { stencil: Stencil }) {
  const { style, label } = stencil.preset;
  return <svg viewBox="0 0 64 38" aria-hidden="true" focusable="false"
    className="pointer-events-none h-9 w-16" stroke={style.stroke} fill={style.fill}
    strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    {style.shadow && <rect x="13" y="11" width="40" height="22" rx="4" stroke="none" fill={style.stroke} opacity=".14" />}
    {silhouette(stencil)}
    {label && stencil.type !== 'frame' && <path d="M26 19h12" stroke={label.color} opacity=".55" />}
  </svg>;
}

export function ComponentLibrary() {
  const lastClick = useRef<{ center: Point; offset: number; id: string } | null>(null);

  function insertAtCenter(stencil: Stencil) {
    const canvas = document.querySelector<HTMLElement>(viewportSelector);
    if (!canvas) return;
    const { viewport, selectedIds, addElement, setActiveTool } = useEditorStore.getState();
    const center = screenToWorld({ x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 }, viewport);
    const last = lastClick.current;
    const consecutive = last && selectedIds.length === 1 && selectedIds[0] === last.id
      && last.center.x === center.x && last.center.y === center.y;
    const offset = consecutive ? last.offset + 20 : 0;
    const element = createStencilElement(stencil, { x: center.x + offset, y: center.y + offset });
    addElement(element, { select: true });
    setActiveTool('select');
    lastClick.current = { center, offset, id: element.id };
  }

  return <div className="space-y-4 px-3 py-3">
    <PersonalLibrary />
    {stencilGroups.map(group => <section key={group.name} aria-label={group.name}>
      <h3 className="mb-2 text-xs font-medium text-(--muted)">{group.name}</h3>
      <div className="grid grid-cols-2 gap-1.5">
        {group.stencils.map(stencil => <button key={stencil.preset.name} type="button" draggable
          aria-label={'插入' + stencil.preset.name} onClick={() => insertAtCenter(stencil)}
          onDragStart={event => {
            event.dataTransfer.setData(stencilMime, JSON.stringify(stencil));
            event.dataTransfer.effectAllowed = 'copy';
          }}
          className="flex min-h-18 min-w-0 cursor-grab flex-col items-center justify-center gap-1 rounded-lg bg-(--control) px-1 py-2 transition-colors hover:bg-(--hover) focus-visible:outline-2 focus-visible:outline-(--primary) active:cursor-grabbing">
          <StencilPreview stencil={stencil} />
          <span className="text-xs">{stencil.preset.name}</span>
        </button>)}
      </div>
    </section>)}
  </div>;
}
