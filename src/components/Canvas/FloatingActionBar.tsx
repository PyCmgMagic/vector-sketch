import { memo, useLayoutEffect, useRef } from 'react';
import { Blend, BringToFront, CopyPlus, Group, Trash2, Ungroup, type LucideIcon } from 'lucide-react';
import { getUnionBounds, worldToScreen } from '../../core/geometry/bounds';
import type { CanvasElement, ColorPalette, ViewportState } from '../../core/model/types';
import { COLOR_PALETTES } from '../../presets/palettes';
import { useEditorStore } from '../../store/useEditorStore';
import { executeEditorCommand } from '../../commands/editorCommands';
import { textLayout } from './textLayout';

interface FloatingActionBarProps {
  elements: CanvasElement[];
  selectedIds: string[];
  viewport: ViewportState;
  size: { width: number; height: number };
}

const buttonStyle = 'grid size-7 shrink-0 place-items-center rounded-full outline-none hover:bg-(--chrome) focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-(--primary) aria-pressed:bg-(--chrome) aria-pressed:text-(--primary)';

function Action({ label, icon: Icon, run, pressed, danger }: {
  label: string; icon: LucideIcon; run: () => void; pressed?: boolean; danger?: boolean;
}) {
  return <button type="button" title={label} aria-label={label} aria-pressed={pressed}
    className={buttonStyle + (danger ? ' text-red-600 dark:text-red-400' : '')} onClick={run}>
    <Icon size={15} strokeWidth={1.8} aria-hidden="true" />
  </button>;
}

function applySwatch(element: CanvasElement, swatch: ColorPalette['swatches'][number]): CanvasElement {
  if (element.type === 'image') return element;
  const style = { ...element.style, stroke: swatch.stroke, fill: swatch.fill };
  if (element.type === 'text') return { ...element, style, color: swatch.textColor };
  if (element.type === 'freehand') return { ...element, style };
  const label = element.label ?? { ...textLayout(element).label, text: '' };
  return { ...element, style, label: { ...label, color: swatch.textColor } };
}

const clamp = (n: number, max: number) => Math.max(4, Math.min(max - 4, n));

export const FloatingActionBar = memo(function FloatingActionBar({
  elements, selectedIds, viewport, size,
}: FloatingActionBarProps) {
  const toolbar = useRef<HTMLDivElement>(null);
  const ids = new Set(selectedIds);
  const selected = elements.filter(el => ids.has(el.id));
  const editable = selected.filter(el => !el.locked);
  const bounds = getUnionBounds(selected.filter(el => el.visible));
  const anchor = bounds && worldToScreen({ x: bounds.x + bounds.width / 2, y: bounds.y }, viewport);
  const anchorX = anchor?.x;
  const anchorY = anchor?.y;
  const showHandles = useEditorStore(s => s.activeTool === 'select');

  useLayoutEffect(() => {
    const bar = toolbar.current;
    const parent = bar?.parentElement;
    if (!bar || !parent || anchorX === undefined || anchorY === undefined) return;
    function position() {
      if (!bar || !parent || anchorX === undefined || anchorY === undefined) return;
      const width = bar.offsetWidth;
      const height = bar.offsetHeight;
      const left = clamp(anchorX - width / 2, size.width - width);
      const top = clamp(anchorY - height - 14, size.height - height);
      const origin = parent.getBoundingClientRect();
      // Use the rendered hit areas so rotated and zoomed handles remain reachable.
      const obstacles = [...parent.querySelectorAll('[data-handle], [data-extend-side]')].map(node => {
        const rect = node.getBoundingClientRect();
        return { left: rect.left - origin.left - 2, right: rect.right - origin.left + 2,
          top: rect.top - origin.top - 2, bottom: rect.bottom - origin.top + 2 };
      });
      const xs = [left, ...obstacles.flatMap(r => [r.left - width, r.right])]
        .map(x => clamp(x, size.width - width)).sort((a, b) => Math.abs(left - a) - Math.abs(left - b));
      const ys = [top, ...obstacles.flatMap(r => [r.top - height, r.bottom])]
        .map(y => clamp(y, size.height - height)).sort((a, b) => Math.abs(top - a) - Math.abs(top - b));
      bar.style.left = left + 'px';
      bar.style.top = top + 'px';
      for (const y of ys) {
        const x = xs.find(x => obstacles.every(r => x + width <= r.left || x >= r.right || y + height <= r.top || y >= r.bottom));
        if (x === undefined) continue;
        bar.style.left = x + 'px';
        bar.style.top = y + 'px';
        break;
      }
    }
    position();
    const observer = new ResizeObserver(position);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [anchorX, anchorY, size, elements, selectedIds, viewport, showHandles]);

  if (!bounds || !editable.length) return null;
  const topLeft = worldToScreen(bounds, viewport);
  if (topLeft.x > size.width || topLeft.y > size.height
      || topLeft.x + bounds.width * viewport.zoom < 0 || topLeft.y + bounds.height * viewport.zoom < 0) return null;
  const store = useEditorStore.getState();
  const shadow = editable.every(el => el.style.shadow === true);
  const canGroup = editable.length > 1 && (editable[0].groupId === null || editable.some(el => el.groupId !== editable[0].groupId));
  const canUngroup = selected.some(el => el.groupId !== null);
  return (
    <div role="group" aria-label="选区快捷操作" ref={toolbar}
      className="editor-surface absolute z-10 flex w-max max-w-[calc(100%-8px)] items-center gap-0.5 overflow-x-auto p-1 text-(--ink)">
      {editable.some(el => el.type !== 'image') && <>
        {(COLOR_PALETTES.find(palette => palette.id === 'radix-studio') ?? COLOR_PALETTES[0]).swatches.map(swatch => (
          <button type="button" key={swatch.name} title={swatch.name + '配色'} aria-label={swatch.name + '配色'}
            className={buttonStyle + ' w-6'} onClick={() => store.updateElements(selectedIds, el => applySwatch(el, swatch))}>
            <span aria-hidden="true" className="grid size-4 place-items-center rounded-full border"
              style={{ borderColor: swatch.stroke, backgroundColor: swatch.fill }}>
              <span className="size-1.5 rounded-full" style={{ backgroundColor: swatch.stroke }} />
            </span>
          </button>
        ))}
        <span aria-hidden="true" className="mx-0.5 h-4 shrink-0 border-l border-(--border)" />
      </>}
      <Action label="柔和投影" icon={Blend} pressed={shadow}
        run={() => store.updateElements(selectedIds, el => ({ ...el, style: { ...el.style, shadow: !shadow } }))} />
      <Action label="复刻" icon={CopyPlus} run={() => { executeEditorCommand('duplicate'); }} />
      <Action label="置于顶层" icon={BringToFront} run={() => { executeEditorCommand('bring-front'); }} />
      {canGroup && <Action label="成组" icon={Group} run={() => { executeEditorCommand('group'); }} />}
      {canUngroup && <Action label="解组" icon={Ungroup} run={() => { executeEditorCommand('ungroup'); }} />}
      <Action label="删除" icon={Trash2} danger run={() => { executeEditorCommand('delete'); }} />
    </div>
  );
});
