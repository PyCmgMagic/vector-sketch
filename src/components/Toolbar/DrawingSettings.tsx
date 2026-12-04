import { Copy, RotateCcw, X } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ElementStyle, FontFamilyKey } from '../../core/model/types';
import { captureDrawingPreset, DRAWING_TOOLS, isDrawingTool, type DrawingTool } from '../../core/styles/drawingPreferences';
import { getElementLabel } from '../../core/text/layout';
import { useDrawingPreferencesStore } from '../../store/useDrawingPreferencesStore';
import { useEditorStore } from '../../store/useEditorStore';
import { ConnectorMarkerDefs, ElementRenderer } from '../Canvas/ElementRenderer';
import { createDrawingElement } from '../Canvas/createDrawingElement';
import { button, ColorField, NumberField, row, SelectField } from '../Inspector/Fields';
import { AnchoredPopover } from '../Overlays/AnchoredPopover';
import { IconButton } from '../UI/IconButton';

interface DrawingSettingsProps {
  anchor: HTMLButtonElement;
  closing: boolean;
  theme: 'light' | 'dark';
  onRequestClose: (restoreFocus: boolean) => void;
  onClosed: () => void;
}

function initialTool(): DrawingTool {
  const state = useEditorStore.getState();
  if (isDrawingTool(state.activeTool)) return state.activeTool;
  const selected = state.selectedIds.length === 1 && state.document.elements.find(item => item.id === state.selectedIds[0]);
  return selected && isDrawingTool(selected.type) ? selected.type : 'rect';
}

export function DrawingSettings({ anchor, closing, theme, onRequestClose, onClosed }: DrawingSettingsProps) {
  const [tool, setTool] = useState<DrawingTool>(initialTool);
  const preferences = useDrawingPreferencesStore();
  const elements = useEditorStore(state => state.document.elements);
  const selection = useEditorStore(state => state.selectedIds);
  const busy = useEditorStore(state => state.history.pendingSnapshot !== null || state.editingElementId !== null);
  const background = useEditorStore(state => state.document.canvas.background);
  const selectRef = useRef<HTMLSelectElement>(null);
  const source = selection.length === 1 ? elements.find(item => item.id === selection[0] && item.visible && item.type !== 'image') : undefined;
  const preset = preferences.presets[tool];
  const element = useMemo(() => createDrawingElement(tool, {
    id: 'drawing-preview', x: 50, y: 16, width: 180, height: tool === 'text' ? 40 : 60,
  }, { background, theme }, preset), [tool, preset, background, theme]);
  const text = element.type === 'freehand' || element.type === 'image' ? undefined : getElementLabel(element);
  const preview = useMemo(() => element.type === 'text' ? { ...element, text: '示例文字' }
    : element.type === 'freehand' || element.type === 'image' ? element
      : { ...element, label: { ...getElementLabel(element), text: '示例' } }, [element]);
  const toolName = DRAWING_TOOLS.find(item => item.tool === tool)!.label;
  const lineLike = tool === 'line' || tool === 'arrow' || tool === 'freehand';

  useLayoutEffect(() => { if (!closing) selectRef.current?.focus(); }, [anchor, closing]);

  function appearance(patch: Partial<ElementStyle>) {
    preferences.setPreset(tool, { ...preset, appearance: { ...preset?.appearance, ...patch } });
  }
  function typography(patch: { fontFamily?: FontFamilyKey; fontSize?: number; color?: string }) {
    preferences.setPreset(tool, { ...preset, appearance: preset?.appearance ?? {}, typography: { ...preset?.typography, ...patch } });
  }
  function startDrawing() {
    useEditorStore.getState().setActiveTool(tool);
    onRequestClose(false);
    document.querySelector<SVGSVGElement>('[aria-label="矢量绘图画布"]')?.focus({ preventScroll: true });
  }

  return <AnchoredPopover anchor={anchor} closing={closing} onRequestClose={onRequestClose} onClosed={onClosed}
    theme={theme} role="dialog" label="绘图设置" id="editor-drawing-settings" className="w-80 p-4 text-xs">
    <div className="mb-3 flex items-center justify-between">
      <h2 className="text-sm font-medium">绘图设置</h2>
      <IconButton icon={X} label="关闭绘图设置" onClick={() => onRequestClose(true)} />
    </div>
    <label className={row}>工具
      <SelectField ref={selectRef} aria-label="预设绘图工具" value={tool} onChange={event => setTool(event.target.value as DrawingTool)}>
        {DRAWING_TOOLS.map(item => <option key={item.tool} value={item.tool}>{item.label}</option>)}
      </SelectField>
    </label>
    <svg role="img" aria-label={toolName + '样式预览'} viewBox="0 0 280 96"
      className="pointer-events-none my-3 w-full overflow-hidden rounded-lg border border-(--border)" style={{ background }}>
      <ConnectorMarkerDefs prefix="drawing-settings" elements={[preview]} />
      <ElementRenderer element={preview} elements={[preview]} markerPrefix="drawing-settings" zoom={1} background={background} />
    </svg>
    <div key={tool} className="space-y-3">
      {tool !== 'text' && <>
        <ColorField label="新图形描边色" value={element.style.stroke} onChange={stroke => appearance({ stroke })} />
        {!lineLike && <div className="flex items-start gap-2">
          <ColorField label="新图形填充色" value={element.style.fill} onChange={fill => appearance({ fill })} />
          <button type="button" className={button} aria-pressed={element.style.fill === 'none'} onClick={() => appearance({ fill: 'none' })}>无填充</button>
        </div>}
        <div className="grid grid-cols-2 gap-2">
          <NumberField label="新图形线宽" value={element.style.strokeWidth} min={1} onCommit={strokeWidth => appearance({ strokeWidth: Math.min(16, strokeWidth) })} />
          <SelectField aria-label="新图形线型" value={element.style.strokeDash}
            onChange={event => appearance({ strokeDash: event.target.value as ElementStyle['strokeDash'] })}>
            <option value="solid">实线</option><option value="dashed">虚线</option><option value="dotted">点线</option>
          </SelectField>
        </div>
      </>}
      {text && <>
        <ColorField label="新文字颜色" value={text.color} onChange={color => typography({ color })} />
        <div className="grid grid-cols-2 gap-2">
          <SelectField aria-label="新文字字体" value={text.fontFamily} onChange={event => typography({ fontFamily: event.target.value as FontFamilyKey })}>
            <option value="sans">无衬线</option><option value="serif">衬线</option><option value="mono">等宽</option>
          </SelectField>
          <NumberField label="新文字字号" value={text.fontSize} min={8} onCommit={fontSize => typography({ fontSize })} />
        </div>
      </>}
      <div className="grid grid-cols-2 gap-2 border-t border-(--border) pt-3">
        <button type="button" className={button} disabled={!source || busy}
          onClick={() => { if (source) preferences.setPreset(tool, captureDrawingPreset(source, tool)); }}><Copy size={13} aria-hidden="true" />采用选中样式</button>
        <button type="button" className={button} disabled={!preset} onClick={() => preferences.resetPreset(tool)}><RotateCcw size={13} aria-hidden="true" />恢复工具默认</button>
      </div>
      {tool !== 'text' && <label className={row + ' cursor-pointer'}>连续绘制
        <input type="checkbox" role="switch" aria-label="连续绘制" checked={preferences.continuousDrawing}
          onChange={event => preferences.setContinuousDrawing(event.target.checked)} className="size-4 accent-(--primary)" />
      </label>}
      {preferences.error && <p role="alert" className="text-xs text-red-600 [[data-theme=dark]_&]:text-red-400">{preferences.error}</p>}
      <button type="button" className="flex min-h-10 w-full items-center justify-center rounded-lg bg-(--primary) px-3 text-sm font-medium whitespace-nowrap text-(--on-primary) hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--primary)" onClick={startDrawing}>使用{toolName}绘制</button>
    </div>
  </AnchoredPopover>;
}
