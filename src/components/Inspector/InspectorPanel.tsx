import { useMemo } from 'react';
import {
  AlignHorizontalJustifyCenter, AlignHorizontalJustifyEnd, AlignHorizontalJustifyStart,
  AlignHorizontalSpaceBetween, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart, AlignVerticalSpaceBetween, Blocks, BoxSelect, ChevronRight,
  CircleSlash, Group, LockKeyhole, Moon, PanelsTopLeft, Sun, Ungroup, X,
} from 'lucide-react';
import { isConnectableShape } from '../../core/connectors/anchors';
import type { CanvasElement, ColorPalette, ElementStyle } from '../../core/model/types';
import { COLOR_PALETTES } from '../../presets/palettes';
import { useEditorStore } from '../../store/useEditorStore';
import { layerTypes } from '../LayerPanel/LayerRow';
import { button, ColorField, Disclosure, row, Section, SelectField, Slider } from './Fields';
import { shapeLabel, ShapeTypeField, TransformFields, TypeFields } from './ElementProperties';
import { FrameProperties } from './FrameProperties';
import { StyleClipboardActions } from './StyleClipboardActions';
import { IconButton } from '../UI/IconButton';

const backgrounds = [
  ['纯白', '#FFFFFF'], ['雾灰', '#F1F5F9'], ['米白', '#FFFBEB'], ['深蓝灰', '#111827'],
] as const;

function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: () => void }) {
  return <label className={row + ' cursor-pointer'}>{label}
    <span className="relative inline-flex">
      <input type="checkbox" role="switch" checked={checked} onChange={onChange} className="peer sr-only" />
      <span aria-hidden="true" className="h-5 w-9 rounded-full bg-(--border) peer-checked:bg-(--primary) peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-(--primary)" />
      <span aria-hidden="true" className="pointer-events-none absolute top-[3px] left-[3px] size-3.5 rounded-full bg-white shadow-sm peer-checked:translate-x-4 motion-safe:transition-transform" />
    </span>
  </label>;
}

function CanvasFields() {
  const canvas = useEditorStore(s => s.document.canvas);
  const update = useEditorStore(s => s.updateCanvasSettings);
  const setModalOpen = useEditorStore(s => s.setModalOpen);
  return <>
    <Section title="画布外观">
      <ColorField label="背景色" value={canvas.background} onChange={background => update({ background })} />
      <div className="flex gap-2">
        {backgrounds.map(([name, background]) => <button type="button" key={background} title={name}
          aria-label={name + '背景'} aria-pressed={canvas.background.toUpperCase() === background}
          className="h-7 flex-1 rounded-md border border-(--border) aria-pressed:outline-2 aria-pressed:outline-offset-1 aria-pressed:outline-(--primary)"
          style={{ backgroundColor: background }} onClick={() => update({ background })} />)}
      </div>
      <div className="grid grid-cols-2 gap-1.5" aria-label="画布主题" role="group">
        {([['light', '亮色', Sun], ['dark', '暗色', Moon]] as const).map(([theme, name, Icon]) =>
          <button type="button" className={button} key={theme} aria-pressed={canvas.theme === theme}
            onClick={() => update({ theme })}><Icon size={14} />{name}</button>)}
      </div>
    </Section>
    <Section title="网格与吸附">
      <Switch label="显示网格" checked={canvas.gridEnabled} onChange={() => update({ gridEnabled: !canvas.gridEnabled })} />
      <label className={row}>网格大小
        <SelectField value={canvas.gridSize} onChange={e => update({ gridSize: Number(e.target.value) })}>
          {Array.from(new Set([10, 20, 40, canvas.gridSize])).map(size => <option key={size} value={size}>{size} px</option>)}
        </SelectField>
      </label>
      <Switch label="智能吸附" checked={canvas.snapEnabled} onChange={() => update({ snapEnabled: !canvas.snapEnabled })} />
    </Section>
    <div className="p-3.5">
      <button type="button" className={button + ' h-11 w-full justify-start!'} onClick={() => setModalOpen('template', true)}>
        <Blocks size={15} className="text-(--primary)" />打开示意图模板库<ChevronRight size={14} className="ml-auto" />
      </button>
    </div>
  </>;
}

const alignments = [
  ['left', '左对齐', AlignHorizontalJustifyStart], ['center-h', '水平居中', AlignHorizontalJustifyCenter],
  ['right', '右对齐', AlignHorizontalJustifyEnd], ['top', '顶端对齐', AlignVerticalJustifyStart],
  ['center-v', '垂直居中', AlignVerticalJustifyCenter], ['bottom', '底端对齐', AlignVerticalJustifyEnd],
] as const;

function AlignFields({ selected }: { selected: CanvasElement[] }) {
  const { alignSelection, distributeSelection, groupSelection, ungroupSelection } = useEditorStore.getState();
  return <Section title="对齐与分布">
    <div className="grid grid-cols-4 gap-1">
      {alignments.map(([direction, name, Icon]) =>
        <button key={direction} type="button" aria-label={name} title={name} className={button}
          onClick={() => alignSelection(direction)}><Icon size={16} /></button>)}
      {([['horizontal', '水平等距分布', AlignHorizontalSpaceBetween], ['vertical', '垂直等距分布', AlignVerticalSpaceBetween]] as const)
        .map(([axis, name, Icon]) => <button key={axis} type="button" aria-label={name} title={name} className={button}
          disabled={selected.length < 3} onClick={() => distributeSelection(axis)}><Icon size={16} /></button>)}
    </div>
    <div className="grid grid-cols-2 gap-2">
      <button type="button" className={button} disabled={selected.filter(el => !el.locked).length < 2}
        onClick={groupSelection}><Group size={14} />成组</button>
      <button type="button" className={button} disabled={!selected.some(el => el.groupId !== null)}
        onClick={ungroupSelection}><Ungroup size={14} />解组</button>
    </div>
  </Section>;
}

function AppearanceFields({ selected }: { selected: CanvasElement[] }) {
  const update = useEditorStore(s => s.updateElements);
  const vectors = selected.filter(el => el.type !== 'image' && el.type !== 'text');
  const targets = (key: keyof ElementStyle) => key === 'opacity' || key === 'shadow' ? selected : vectors;
  function common<K extends keyof ElementStyle>(key: K): ElementStyle[K] | undefined {
    const elements = targets(key);
    const first = elements[0]?.style[key];
    return elements.every(el => el.style[key] === first) ? first : undefined;
  }
  function apply<K extends keyof ElementStyle>(key: K, value: ElementStyle[K]) {
    update(targets(key).map(el => el.id), el => el.style[key] === value ? el : { ...el, style: { ...el.style, [key]: value } });
  }
  const opacity = common('opacity');
  const editable = selected.filter(el => !el.locked);
  const shadowEnabled = (editable.length ? editable : selected).every(el => el.style.shadow === true);
  const quickPalette = COLOR_PALETTES.find(palette => palette.id === 'radix-studio') ?? COLOR_PALETTES[0];
  const strokeSwatches = [...new Set(['#303744', ...quickPalette.swatches.map(swatch => swatch.stroke)])];
  const fillSwatches = [...new Set(['#FFFFFF', ...quickPalette.swatches.map(swatch => swatch.fill)])].filter(color => color !== 'none');
  const selectionKey = selected.map(element => element.id).join(':');
  const advanced = <>
    <Slider label="不透明度" min={0} max={100} unit="%" value={opacity === undefined ? undefined : Math.round(opacity * 100)}
      onChange={v => apply('opacity', v / 100)} />
    <Switch label="柔和投影" checked={shadowEnabled} onChange={() => apply('shadow', !shadowEnabled)} />
  </>;
  if (!vectors.length) return <Disclosure title="更多外观">{advanced}</Disclosure>;
  return <Section title="外观样式">
    {vectors.length > 0 && <>
      <ColorField key={selectionKey + ':stroke'} label="描边色" value={common('stroke')} onChange={color => apply('stroke', color)} swatches={strokeSwatches} />
      <div className="flex items-start gap-2">
        <ColorField key={selectionKey + ':fill'} label="填充色" value={common('fill')} onChange={color => apply('fill', color)} swatches={fillSwatches} />
        <button type="button" className={button} title="无填充" aria-label="无填充" aria-pressed={common('fill') === 'none'}
          onClick={() => apply('fill', 'none')}><CircleSlash size={13} /></button>
      </div>
      <Slider label="线宽" min={1} max={16} unit=" px" value={common('strokeWidth')} onChange={v => apply('strokeWidth', v)} />
      <div role="group" aria-label="线型" className="grid grid-cols-3 gap-1">
        {([['solid', '实线'], ['dashed', '虚线'], ['dotted', '点线']] as const).map(([dash, name]) =>
          <button type="button" key={dash} className={button} aria-label={name} title={name} aria-pressed={common('strokeDash') === dash}
            onClick={() => apply('strokeDash', dash)}>
            <svg width="34" height="16" viewBox="0 0 34 16" aria-hidden="true" focusable="false">
              <path d="M3 8H31" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
                strokeDasharray={dash === 'dashed' ? '6 5' : dash === 'dotted' ? '1 5' : undefined} />
            </svg>
          </button>)}
      </div>
    </>}
    <Disclosure compact title="更多外观">{advanced}</Disclosure>
  </Section>;
}

function PaletteFields({ selected }: { selected: CanvasElement[] }) {
  const update = useEditorStore(s => s.updateElements);
  const vectors = selected.filter(el => el.type !== 'image');
  if (!vectors.length) return null;
  function apply(swatch: ColorPalette['swatches'][number]) {
    update(vectors.map(el => el.id), el => {
      const style = { ...el.style, stroke: swatch.stroke, fill: swatch.fill };
      if (isConnectableShape(el) || el.type === 'line' || el.type === 'arrow') {
        return { ...el, style, label: { ...shapeLabel(el), color: swatch.textColor } };
      }
      if (el.type === 'text') return { ...el, style, color: swatch.textColor };
      return { ...el, style };
    });
  }
  return <Disclosure title="配色预设">
    {COLOR_PALETTES.map(palette => <div className="space-y-2" key={palette.id} role="group" aria-label={palette.name}>
      <span className="text-[11px] text-(--muted)" title={palette.description}>{palette.name.split('（')[0]}</span>
      <div className="grid grid-cols-4 gap-2">
        {palette.swatches.map(swatch => <button type="button" key={swatch.name} title={swatch.name}
          aria-label={palette.name.split('（')[0] + ' · ' + swatch.name}
          className="grid h-8 min-w-0 place-items-center rounded-lg border border-(--border) outline-none outline-offset-2 hover:outline hover:outline-1 hover:outline-(--muted) focus-visible:outline-2 focus-visible:outline-(--primary)"
          style={{ backgroundColor: swatch.fill === 'none' ? 'transparent' : swatch.fill, borderColor: swatch.stroke }}
          onClick={() => apply(swatch)}>
          <svg width="30" height="20" viewBox="0 0 30 20" aria-hidden="true" focusable="false">
            <rect x="3" y="3" width="24" height="14" rx="3" fill="none" stroke={swatch.stroke} strokeWidth="1.5" />
            <path d="M10 10H20" stroke={swatch.textColor} strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>)}
      </div>
    </div>)}
  </Disclosure>;
}

interface InspectorPanelProps {
  canvasSettings?: boolean;
  onClose?: () => void;
}

export function InspectorPanel({ canvasSettings = false, onClose }: InspectorPanelProps) {
  const open = useEditorStore(s => s.rightPanelOpen);
  const theme = useEditorStore(s => s.document.canvas.theme);
  const elements = useEditorStore(s => s.document.elements);
  const selectedIds = useEditorStore(s => s.selectedIds);
  const selected = useMemo(() => {
    const ids = new Set(selectedIds);
    return elements.filter(el => ids.has(el.id));
  }, [elements, selectedIds]);
  if (!open || (!selected.length && !canvasSettings)) return null;
  const single = selected.length === 1 ? selected[0] : undefined;
  const locked = selected.length > 0 && selected.every(el => el.locked);
  const Icon = !selected.length ? PanelsTopLeft : single ? layerTypes[single.type].icon : BoxSelect;
  return <aside data-theme={theme} data-inspector-mode={selected.length ? 'object' : 'canvas'} aria-label="属性检视器"
    className="editor-inspector editor-surface flex min-h-0 flex-col overflow-hidden text-[13px] text-(--ink) [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-offset-1 [&_:focus-visible]:outline-(--primary)">
    <div className="flex min-h-11 shrink-0 items-center gap-1.5 border-b border-(--border) px-3">
      <Icon size={14} aria-hidden="true" className="shrink-0 text-(--muted)" />
      <h2 className="min-w-0 flex-1 truncate font-medium" title={single?.name}>{single?.name ?? (selected.length ? '已选 ' + selected.length + ' 个元素' : '画布属性')}</h2>
      {locked && <span title="已锁定" className="shrink-0 text-(--muted)"><LockKeyhole size={12} aria-hidden="true" /><span className="sr-only">已锁定</span></span>}
      <StyleClipboardActions />
      <IconButton label="关闭属性面板" icon={X} onClick={onClose ?? (() => useEditorStore.getState().setPanelOpen('right', false))} />
    </div>
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      {!selected.length ? <CanvasFields /> : <fieldset className="min-w-0 disabled:opacity-65" disabled={locked}>
        {selected.length >= 2 && <AlignFields selected={selected} />}
        {single && (single.type === 'text' || single.type === 'image') && <TypeFields key={'type-' + single.id} element={single} />}
        <ShapeTypeField selected={selected} />
        <AppearanceFields selected={selected} />
        {single && single.type !== 'text' && single.type !== 'image' && <TypeFields key={'type-' + single.id} element={single} />}
        {single && <TransformFields key={'transform-' + single.id} element={single} />}
        <PaletteFields selected={selected} />
      </fieldset>}
      {selected.length > 0 && <FrameProperties selected={selected} />}
    </div>
  </aside>;
}
