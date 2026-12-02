import { useEffect, useId, useMemo, useState } from 'react';
import { Clipboard, Download, LoaderCircle } from 'lucide-react';
import { copyPngToClipboard, copySvgToClipboard, svgStringToPngBlob } from '../../core/io/exportPng';
import { generateCleanSvg } from '../../core/io/exportSvg';
import { triggerFileDownload } from '../../core/io/serializer';
import type { ExportOptions } from '../../core/model/types';
import { useEditorStore } from '../../store/useEditorStore';
import { OverlayDialog } from './ShortcutModal';

let initialScope: ExportOptions['scope'] = 'all';

// The store exposes one open flag for both entry points. Keep the menu's
// requested scope for this opening, including a React StrictMode remount.
export function openSelectionExport() {
  const store = useEditorStore.getState();
  if (store.exportModalOpen) return;
  initialScope = 'selection';
  const unsubscribe = useEditorStore.subscribe(state => {
    if (!state.exportModalOpen) {
      initialScope = 'all';
      unsubscribe();
    }
  });
  store.setModalOpen('export', true);
}

type Option<T> = { value: T; label: string; disabled?: boolean };

function OptionField<T extends string | number>({ legend, options, value, onChange }: {
  legend: string;
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-semibold">{legend}</legend>
      <div className="flex gap-1 rounded-lg border border-(--border) bg-(--chrome) p-1">
        {options.map(option => (
          <label key={option.value} className="min-w-0 flex-1">
            <input className="peer sr-only" type="radio" name={name}
              checked={value === option.value} disabled={option.disabled}
              value={option.value} onChange={() => onChange(option.value)} />
            <span className="flex h-full min-h-8 cursor-pointer items-center justify-center rounded-md border border-transparent px-1 py-1.5 text-center text-xs font-medium transition-colors hover:bg-(--surface) peer-checked:border-(--border) peer-checked:bg-(--surface) peer-checked:font-semibold peer-checked:text-(--primary) peer-checked:shadow-sm peer-focus-visible:outline-2 peer-focus-visible:outline-(--primary) peer-disabled:cursor-not-allowed peer-disabled:opacity-45 motion-reduce:transition-none">
              {option.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

type Raster = { svg: string; scale: ExportOptions['scale']; result: Blob | Error };

function ExportForm() {
  const doc = useEditorStore(state => state.document);
  const selectedIds = useEditorStore(state => state.selectedIds);
  const setModalOpen = useEditorStore(state => state.setModalOpen);
  const pushToast = useEditorStore(state => state.pushToast);
  const [format, setFormat] = useState<ExportOptions['format']>('svg');
  const [scope, setScope] = useState<ExportOptions['scope']>(initialScope);
  const [background, setBackground] = useState<ExportOptions['background']>('transparent');
  const [scale, setScale] = useState<ExportOptions['scale']>(2);
  const [padding, setPadding] = useState(24);
  const [raster, setRaster] = useState<Raster | null>(null);
  const [busy, setBusy] = useState(false);
  const effectiveScope = selectedIds.length ? scope : 'all';
  const preview = useMemo(() => {
    const svg = generateCleanSvg(doc, selectedIds, { scope: effectiveScope, background, padding });
    const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
    return {
      svg, uri: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
      width: Number(root.getAttribute('width')), height: Number(root.getAttribute('height')),
    };
  }, [doc, selectedIds, effectiveScope, background, padding]);
  const { svg, uri, width, height } = preview;

  // Prepare PNG before the click so clipboard.write retains user activation.
  useEffect(() => {
    if (format !== 'png') return;
    let active = true;
    void svgStringToPngBlob(svg, scale).then(
      blob => { if (active) setRaster({ svg, scale, result: blob }); },
      (error: unknown) => {
        if (active) setRaster({ svg, scale, result: error instanceof Error ? error : new Error('PNG 编码失败') });
      },
    );
    return () => { active = false; };
  }, [format, svg, scale]);

  const pngResult = raster?.svg === svg && raster.scale === scale ? raster.result : null;
  const preparing = format === 'png' && !pngResult;
  // Match the rasterizer's documented maximum edge and pixel rounding.
  const factor = Math.min(scale, 8192 / Math.max(width, height));
  const size = (n: number) => format === 'png' ? Math.max(1, Math.round(n * factor)) : Number(n.toFixed(2));
  const formatLabel = format.toUpperCase();

  async function handleExport(action: 'download' | 'copy') {
    if (busy || preparing) return;
    setBusy(true);
    try {
      const file = format === 'svg' ? svg : pngResult;
      if (!file) throw new Error('PNG 图像尚未就绪。');
      if (file instanceof Error) throw file;
      if (action === 'download') {
        triggerFileDownload(file, `${doc.name}.${format}`, typeof file === 'string' ? 'image/svg+xml;charset=utf-8' : file.type);
        pushToast('success', `已开始下载 ${formatLabel} 文件`);
      } else {
        if (typeof file === 'string') await copySvgToClipboard(file);
        else await copyPngToClipboard(file);
        pushToast('success', format === 'png' ? 'PNG 图像已复制到剪贴板' : 'SVG 代码已复制到剪贴板');
      }
    } catch (error) {
      const detail = error instanceof Error && error.name === 'NotAllowedError'
        ? '请允许浏览器访问剪贴板后重试。'
        : error instanceof Error ? error.message : '请重试。';
      pushToast('error', `${formatLabel} ${action === 'copy' ? '复制' : '下载'}失败，${detail}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <OverlayDialog title="导出图像" onClose={() => setModalOpen('export', false)} className="max-w-3xl">
      <div className="grid gap-6 p-5 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] sm:p-6">
        <figure className="flex min-w-0 flex-col">
          <figcaption className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2">
            <span className="text-sm font-semibold">导出预览</span>
            <span className="text-xs tabular-nums opacity-75">{size(width)} × {size(height)} px</span>
          </figcaption>
          <div className="flex h-40 items-center justify-center overflow-hidden rounded-xl border border-(--border) bg-(--chrome) p-4 sm:h-auto sm:min-h-64 sm:flex-1"
            style={background === 'transparent' ? {
              backgroundImage: 'repeating-conic-gradient(var(--border) 0% 25%, transparent 0% 50%)',
              backgroundSize: '16px 16px',
            } : undefined}>
            <img src={uri} alt={`${doc.name}的导出预览`} className="h-full max-h-72 w-full object-contain" />
          </div>
        </figure>
        <div className="grid content-start gap-4">
          <OptionField legend="格式" value={format} onChange={setFormat} options={[
            { value: 'svg', label: 'SVG 矢量' }, { value: 'png', label: 'PNG 位图' },
          ]} />
          <OptionField legend="范围" value={effectiveScope} onChange={setScope} options={[
            { value: 'all', label: '全部可见内容' },
            { value: 'selection', label: '仅选中对象', disabled: !selectedIds.length },
          ]} />
          <OptionField legend="背景" value={background} onChange={setBackground} options={[
            { value: 'transparent', label: '透明' }, { value: 'white', label: '纯白' },
            { value: 'canvas', label: '画布底色' },
          ]} />
          {format === 'png' && <OptionField legend="PNG 倍率" value={scale} onChange={setScale}
            options={([1, 2, 3] as const).map(value => ({ value, label: `${value}x` }))} />}
          <OptionField legend="留白边距" value={padding} onChange={setPadding}
            options={[0, 16, 24, 48].map(value => ({ value, label: `${value} px` }))} />
        </div>
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-(--border) px-5 py-4 sm:px-6">
        <button type="button" disabled={busy || preparing} onClick={() => void handleExport('copy')}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-(--border) px-3 py-2 text-sm font-medium hover:bg-(--chrome) focus-visible:outline-2 focus-visible:outline-(--primary) disabled:opacity-50">
          <Clipboard size={16} aria-hidden="true" />复制到剪贴板
        </button>
        <button type="button" disabled={busy || preparing} onClick={() => void handleExport('download')}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--primary) disabled:opacity-60">
          {preparing ? <LoaderCircle size={16} className="motion-safe:animate-spin" aria-hidden="true" />
            : <Download size={16} aria-hidden="true" />}
          {preparing ? '正在生成 PNG' : `下载 ${formatLabel}`}
        </button>
      </div>
    </OverlayDialog>
  );
}

export function ExportModal() {
  const open = useEditorStore(state => state.exportModalOpen);
  return open ? <ExportForm /> : null;
}
