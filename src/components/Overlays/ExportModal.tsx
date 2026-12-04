import { getInitialExportScope } from '../../store/exportModalScope';
import { filterFilename, filenameForDownload } from '../../core/io/filename';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Clipboard, Download, LoaderCircle } from 'lucide-react';
import { copyPngToClipboard, copySvgToClipboard, svgStringToPngBlob } from '../../core/io/exportPng';
import { generateCleanSvg } from '../../core/io/exportSvg';
import { inspectExportReadability, MAX_EXPORT_EDGE, rasterOutputSize } from '../../core/io/exportDimensions';
import { readExportSettings, saveExportSettings } from '../../core/io/exportSettings';
import { expandFrameSelection } from '../../core/frames/membership';
import { triggerFileDownload } from '../../core/io/serializer';
import type { ExportOptions } from '../../core/model/types';
import { useEditorStore } from '../../store/useEditorStore';
import { OverlayDialog } from './ShortcutModal';

type Option<T> = { value: T; label: string; disabled?: boolean };

function OptionField<T extends string | number>({ legend, options, value, onChange }: {
  legend: string;
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const labelId = useId();
  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled')];
    const current = buttons.findIndex(button => button === event.target);
    if (current < 0) return;
    let next: number;
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowUp': next = (current + buttons.length - 1) % buttons.length; break;
      case 'ArrowRight':
      case 'ArrowDown': next = (current + 1) % buttons.length; break;
      case 'Home': next = 0; break;
      case 'End': next = buttons.length - 1; break;
      default: return;
    }
    event.preventDefault();
    buttons[next].focus();
    buttons[next].click();
  }

  return (
    <div className="min-w-0">
      <div id={labelId} className="mb-2 text-sm font-semibold">{legend}</div>
      <div role="radiogroup" aria-labelledby={labelId} onKeyDown={navigate}
        className="flex gap-1 rounded-lg border border-(--border) bg-(--chrome) p-1">
        {options.map(option => (
          <button key={option.value} type="button" role="radio" aria-checked={value === option.value}
            tabIndex={value === option.value ? 0 : -1} disabled={option.disabled}
            onClick={() => onChange(option.value)}
            className="min-h-8 min-w-0 flex-1 rounded-md border border-transparent px-1 py-1.5 text-center text-xs font-medium transition-colors hover:bg-(--surface) aria-checked:border-(--border) aria-checked:bg-(--surface) aria-checked:font-semibold aria-checked:text-(--primary) aria-checked:shadow-sm focus-visible:outline-2 focus-visible:outline-(--primary) disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none">
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

type Raster = { svg: string; scale: ExportOptions['scale']; result: Blob | Error };

function ExportForm() {
  const previewErrorId = useId();
  const previewImage = useRef<HTMLImageElement>(null);
  const doc = useEditorStore(state => state.document);
  const selectedIds = useEditorStore(state => state.selectedIds);
  const setModalOpen = useEditorStore(state => state.setModalOpen);
  const pushToast = useEditorStore(state => state.pushToast);
  const [savedSettings] = useState(readExportSettings);
  const [format, setFormat] = useState<ExportOptions['format']>(savedSettings.format);
  const [filenameInput, setFilenameInput] = useState(() => filenameForDownload(doc.name));
  const filename = filenameForDownload(filenameInput);
  const [scope, setScope] = useState<ExportOptions['scope']>(getInitialExportScope);
  const [background, setBackground] = useState<ExportOptions['background']>(savedSettings.background);
  const [scale, setScale] = useState<ExportOptions['scale']>(savedSettings.scale);
  const [grayscale, setGrayscale] = useState(() => useEditorStore.getState().grayscalePreview);
  const [padding, setPadding] = useState(savedSettings.padding);
  const [sizeMode, setSizeMode] = useState<'original' | 'target'>(savedSettings.targetWidth === undefined ? 'original' : 'target');
  const [widthInput, setWidthInput] = useState(String(savedSettings.targetWidth ?? 1200));
  const [settingsSaved, setSettingsSaved] = useState(true);
  const [raster, setRaster] = useState<Raster | null>(null);
  const [busy, setBusy] = useState(false);
  const effectiveScope = selectedIds.length ? scope : 'all';
  const targetWidth = sizeMode === 'target' ? Number(widthInput) : undefined;
  const rasterScale = sizeMode === 'target' ? 1 : scale;
  const selectedContent = useMemo(() => new Set(expandFrameSelection(doc.elements, selectedIds)), [doc.elements, selectedIds]);
  const extraMembers = selectedContent.size - new Set(selectedIds).size;
  const exportedElements = useMemo(() => doc.elements.filter(element => element.visible
    && (effectiveScope === 'all' || selectedContent.has(element.id))), [doc.elements, effectiveScope, selectedContent]);
  const vectorPreview = useMemo(() => {
    try {
      const svg = generateCleanSvg(doc, selectedIds, { scope: effectiveScope, background, padding,
        colorMode: grayscale ? 'grayscale' : 'color', targetWidth });
      const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
      const naturalWidth = Number(root.getAttribute('viewBox')?.split(' ')[2]);
      const dimensions = { width: Number(root.getAttribute('width')), height: Number(root.getAttribute('height')) };
      return { ok: true as const, svg, dimensions, naturalWidth };
    } catch (cause) { return { ok: false as const, error: cause instanceof Error ? cause.message : '无法生成导出预览。' }; }
  }, [doc, selectedIds, effectiveScope, background, padding, grayscale, targetWidth]);
  const preview = useMemo(() => {
    if (!vectorPreview.ok) return vectorPreview;
    try {
      const { dimensions, naturalWidth, svg } = vectorPreview;
      const output = format === 'png' ? rasterOutputSize(dimensions, rasterScale) : { ...dimensions, limited: false };
      return { ok: true as const, svg, output, factor: output.width / naturalWidth };
    } catch (cause) {
      return { ok: false as const, error: cause instanceof Error ? cause.message : '无法计算导出尺寸。' };
    }
  }, [vectorPreview, format, rasterScale]);
  const svg = preview.ok ? preview.svg : '';
  useEffect(() => {
    const image = previewImage.current;
    const win = image?.ownerDocument.defaultView;
    if (!svg || !image || !win) return;
    const url = win.URL.createObjectURL(new win.Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    image.src = url;
    return () => {
      image.removeAttribute('src');
      win.URL.revokeObjectURL(url);
    };
  }, [svg]);
  const exportScale = preview.ok ? preview.factor : 1;
  const readability = useMemo(() => inspectExportReadability(exportedElements, exportScale), [exportedElements, exportScale]);

  useEffect(() => {
    if (targetWidth !== undefined && (!Number.isInteger(targetWidth) || targetWidth < 1 || targetWidth > MAX_EXPORT_EDGE)) return;
    setSettingsSaved(saveExportSettings({ format, background, scale, padding, targetWidth }));
  }, [format, background, scale, padding, targetWidth]);

  // Prepare PNG before the click so clipboard.write retains user activation.
  useEffect(() => {
    if (format !== 'png' || !svg) return;
    const controller = new AbortController();
    const { signal } = controller;
    void svgStringToPngBlob(svg, rasterScale, signal).then(
      blob => { if (!signal.aborted) setRaster({ svg, scale: rasterScale, result: blob }); },
      (error: unknown) => {
        if (!signal.aborted) setRaster({ svg, scale: rasterScale, result: error instanceof Error ? error : new Error('PNG 编码失败') });
      },
    );
    return () => controller.abort();
  }, [format, svg, rasterScale]);

  const pngResult = raster?.svg === svg && raster.scale === rasterScale ? raster.result : null;
  const preparing = preview.ok && format === 'png' && !pngResult;
  const blocked = !preview.ok || (format === 'png' && pngResult instanceof Error);
  const size = (n: number) => n > 0 && n < 0.01 ? '<0.01'
    : Number(n.toFixed(2)).toLocaleString('zh-CN', { maximumFractionDigits: 2, useGrouping: false });
  const formatLabel = format.toUpperCase();

  async function handleExport(action: 'download' | 'copy') {
    if (busy || preparing || blocked) return;
    setBusy(true);
    try {
      const file = format === 'svg' ? svg : pngResult;
      if (!file) throw new Error('PNG 图像尚未就绪。');
      if (file instanceof Error) throw file;
      if (action === 'download') {
        triggerFileDownload(file, `${filename}.${format}`, typeof file === 'string' ? 'image/svg+xml;charset=utf-8' : file.type);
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
            <span role="status" aria-label="导出尺寸" className="text-xs tabular-nums opacity-75">
              {preview.ok ? `${size(preview.output.width)} × ${size(preview.output.height)} px` : '尺寸无效'}
            </span>
          </figcaption>
          <div className="flex h-40 items-center justify-center overflow-hidden rounded-xl border border-(--border) bg-(--chrome) p-4 sm:h-auto sm:min-h-64 sm:flex-1"
            style={background === 'transparent' ? {
              backgroundColor: '#FFFFFF',
              backgroundImage: 'repeating-conic-gradient(#E2E8F0 0% 25%, transparent 0% 50%)',
              backgroundSize: '16px 16px',
            } : undefined}>
            {preview.ok && <img ref={previewImage} alt={`${doc.name}的导出预览`} className="h-full max-h-72 w-full object-contain" />}
          </div>
          {!preview.ok && <p id={previewErrorId} role="alert" className="mt-2 text-xs text-red-600 [[data-theme=dark]_&]:text-red-400">{preview.error}</p>}
          {format === 'png' && pngResult instanceof Error && <p role="alert" className="mt-2 text-xs text-red-600 [[data-theme=dark]_&]:text-red-400">{pngResult.message}</p>}
          {preview.ok && preview.output.limited && <p role="status" className="mt-2 text-xs">PNG 已按最长边 8192 px、总像素 32 MP 限制缩小。</p>}
          {preview.ok && (readability.smallText.length > 0 || readability.thinStroke.length > 0) && <details className="mt-3 rounded-lg border border-(--border) p-2 text-xs">
            <summary className="cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-(--primary)">出图检查</summary>
            <div className="mt-2 space-y-1 break-words">
              {readability.smallText.length > 0 && <p>{readability.smallText.length} 个对象的文字小于 10 px：{readability.smallText.slice(0, 5).join('、')}{readability.smallText.length > 5 ? '…' : ''}</p>}
              {readability.thinStroke.length > 0 && <p>{readability.thinStroke.length} 个对象的线宽小于 1 px：{readability.thinStroke.slice(0, 5).join('、')}{readability.thinStroke.length > 5 ? '…' : ''}</p>}
            </div>
          </details>}
        </figure>
        <div className="grid content-start gap-4">
          <label className="grid gap-2 text-sm font-semibold">
            文件名
            <span className="flex items-center gap-2 rounded-lg border border-(--border) px-3 focus-within:outline-2 focus-within:outline-(--primary)">
              <input type="text" value={filenameInput}
                onChange={event => setFilenameInput(filterFilename(event.target.value))}
                onBlur={() => setFilenameInput(filename)}
                className="h-9 min-w-0 flex-1 bg-transparent font-normal outline-none" />
              <span aria-hidden="true" className="text-xs font-normal opacity-75">.{format}</span>
            </span>
          </label>
          <OptionField legend="格式" value={format} onChange={setFormat} options={[
            { value: 'svg', label: 'SVG 矢量' }, { value: 'png', label: 'PNG 位图' },
          ]} />
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={grayscale} onChange={event => setGrayscale(event.currentTarget.checked)}
              className="size-4 accent-(--primary)" />
            灰度导出
          </label>
          <OptionField legend="范围" value={effectiveScope} onChange={setScope} options={[
            { value: 'all', label: '全部可见内容' },
            { value: 'selection', label: '仅选中对象', disabled: !selectedIds.length },
          ]} />
          {effectiveScope === 'selection' && extraMembers > 0 && <p className="-mt-2 text-xs">包含 {extraMembers} 个容器成员</p>}
          <OptionField legend="背景" value={background} onChange={setBackground} options={[
            { value: 'transparent', label: '透明' }, { value: 'white', label: '纯白' },
            { value: 'canvas', label: '画布底色' },
          ]} />
          <OptionField legend="尺寸" value={sizeMode} onChange={setSizeMode} options={[
            { value: 'original', label: '原始尺寸' }, { value: 'target', label: '指定宽度' },
          ]} />
          {sizeMode === 'target' && <div className="space-y-2">
            <label className="flex items-center justify-between gap-2 text-sm font-medium">目标宽度
              <span className="flex items-center gap-2 rounded-lg border border-(--border) px-2 focus-within:outline-2 focus-within:outline-(--primary)">
                <input type="number" min={1} max={MAX_EXPORT_EDGE} step={1} value={widthInput} aria-label="目标宽度"
                  aria-invalid={!preview.ok} aria-describedby={!preview.ok ? previewErrorId : undefined}
                  onChange={event => setWidthInput(event.target.value)}
                  className="h-9 w-24 min-w-0 bg-transparent text-right font-mono font-normal outline-none" />
                <span className="text-xs font-normal">px</span>
              </span>
            </label>
            <div role="group" aria-label="报告插图宽度预设" className="flex gap-1.5">
              {[800, 1200, 1600].map(width => <button key={width} type="button" onClick={() => setWidthInput(String(width))}
                aria-pressed={Number(widthInput) === width}
                className="min-h-8 flex-1 rounded-md border border-(--border) text-xs hover:bg-(--chrome) aria-pressed:border-(--primary) aria-pressed:text-(--primary) focus-visible:outline-2 focus-visible:outline-(--primary)">{width} px</button>)}
            </div>
          </div>}
          {format === 'png' && sizeMode === 'original' && <OptionField legend="PNG 倍率" value={scale} onChange={setScale}
            options={([1, 2, 3] as const).map(value => ({ value, label: `${value}x` }))} />}
          <OptionField legend="留白边距" value={padding} onChange={setPadding}
            options={[0, 16, 24, 48].map(value => ({ value, label: `${value} px` }))} />
          {!settingsSaved && <p role="status" className="text-xs">无法保存导出设置</p>}
        </div>
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-(--border) px-5 py-4 sm:px-6">
        <button type="button" disabled={busy || preparing || blocked} onClick={() => void handleExport('copy')}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-(--border) px-3 py-2 text-sm font-medium hover:bg-(--chrome) focus-visible:outline-2 focus-visible:outline-(--primary) disabled:opacity-50">
          <Clipboard size={16} aria-hidden="true" />复制到剪贴板
        </button>
        <button type="button" disabled={busy || preparing || blocked} onClick={() => void handleExport('download')}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-(--primary) px-4 py-2 text-sm font-semibold text-(--on-primary) hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--primary) disabled:opacity-60">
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
