import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { LIBRARY_KEY, MAX_LIBRARY_ITEMS, serializeLibrary, type LibraryItem } from '../../core/fragments/componentLibrary';
import { captureFragment, fragmentDocument, MAX_FRAGMENT_TEXT, type VectorFragment } from '../../core/fragments/vectorFragment';
import { screenToWorld } from '../../core/geometry/bounds';
import { generateCleanSvg } from '../../core/io/exportSvg';
import { triggerFileDownload } from '../../core/io/serializer';
import { useComponentLibraryStore } from '../../store/useComponentLibraryStore';
import { useEditorStore } from '../../store/useEditorStore';
import { LibraryPopover } from './LibraryPopover';

const buttonClass = 'inline-flex min-h-9 items-center justify-center gap-1 rounded-md border border-(--border) bg-(--surface) px-2 text-xs hover:border-(--primary) focus-visible:outline-2 focus-visible:outline-(--primary) disabled:opacity-40';
type EditMode = { kind: 'save'; fragment: VectorFragment } | { kind: 'rename'; id: string } | { kind: 'delete'; id: string; name: string };

function LibraryPreview({ item }: { item: LibraryItem }) {
  const src = useMemo(() => {
    try {
      const svg = generateCleanSvg(fragmentDocument(item.fragment), [], { scope: 'all', background: 'white', padding: 12 });
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    } catch { return undefined; }
  }, [item.fragment]);
  return src ? <img src={src} alt="" draggable={false} className="pointer-events-none h-14 w-full object-contain" />
    : <span className="text-xs">{item.fragment.elements.length} 个对象</span>;
}

export function PersonalLibrary() {
  const items = useComponentLibraryStore(state => state.items);
  const storageError = useComponentLibraryStore(state => state.error);
  const selectedCount = useEditorStore(state => state.selectedIds.length);
  const theme = useEditorStore(state => state.document.canvas.theme);
  const [mode, setMode] = useState<EditMode | null>(null);
  const [closing, setClosing] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const cancelDelete = useRef<HTMLButtonElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const importButton = useRef<HTMLButtonElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const returnFocus = useRef<HTMLButtonElement | null>(null);
  const restoreFocus = useRef(true);

  useEffect(() => {
    const hydrate = useComponentLibraryStore.getState().hydrate;
    hydrate();
    const changed = (event: StorageEvent) => { if (event.key === LIBRARY_KEY || event.key === null) hydrate(); };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, []);

  useEffect(() => {
    if (mode?.kind === 'delete') cancelDelete.current?.focus();
    else if (mode) { nameInput.current?.focus(); nameInput.current?.select(); }
  }, [mode]);

  function finishClose() {
    setMode(null); setError(null); setClosing(false);
    if (!restoreFocus.current) return;
    const target = [returnFocus.current, saveButton.current, importButton.current]
      .find(button => button?.isConnected && !button.disabled);
    (target ?? sectionRef.current)?.focus();
  }

  function closeEditor(shouldRestore = true) {
    restoreFocus.current = shouldRestore;
    setClosing(true);
  }

  function startSave(button: HTMLButtonElement) {
    try {
      const state = useEditorStore.getState();
      const fragment = captureFragment(state.document, state.selectedIds);
      if (!fragment) return;
      returnFocus.current = button;
      setClosing(false);
      setName(fragment.elements.length === 1 ? fragment.elements[0].name : '新组件');
      setError(null); setMode({ kind: 'save', fragment });
    } catch (cause) { setError(cause instanceof Error ? cause.message : '无法保存选区'); }
  }

  function saveName() {
    if (!mode || mode.kind === 'delete') return;
    const actions = useComponentLibraryStore.getState();
    const result = mode.kind === 'save' ? actions.add(name, mode.fragment) : actions.rename(mode.id, name);
    if (!result.ok) { setError(result.error); return; }
    useEditorStore.getState().pushToast('success', mode.kind === 'save' ? '已保存到个人组件库' : '组件已重命名');
    closeEditor();
  }

  function insert(item: LibraryItem) {
    const canvas = document.querySelector<HTMLElement>('[data-canvas-viewport]');
    if (!canvas) return;
    const state = useEditorStore.getState();
    const center = screenToWorld({ x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 }, state.viewport);
    state.insertFragment(item.fragment, center);
  }

  async function importPackage(file: File) {
    setError(null); setImporting(true);
    try {
      if (file.size > MAX_FRAGMENT_TEXT) throw new Error('组件包超过 16 MiB，请拆分后导入');
      const result = useComponentLibraryStore.getState().importText(await file.text());
      if (!result.ok) throw new Error(result.error);
      useEditorStore.getState().pushToast('success', result.count ? `已导入 ${result.count} 个组件` : '组件包中的组件已存在');
    } catch (cause) { setError(cause instanceof Error ? cause.message : '无法读取组件包'); }
    finally { setImporting(false); }
  }

  function exportPackage() {
    try { triggerFileDownload(serializeLibrary(items), '个人组件库.vdlib.json', 'application/json;charset=utf-8'); setError(null); }
    catch (cause) { setError(cause instanceof Error ? cause.message : '无法导出组件包'); }
  }

  return <section ref={sectionRef} tabIndex={-1} aria-label="个人组件库" className="border-b border-(--border) pb-4">
    <h3 className="mb-2 text-xs font-semibold">个人组件</h3>
    <div className="flex flex-wrap gap-1.5">
      <button ref={saveButton} type="button" className={`${buttonClass} grow`} disabled={!selectedCount || items.length >= MAX_LIBRARY_ITEMS}
        onClick={event => startSave(event.currentTarget)}><Plus size={14} aria-hidden="true" />保存选区</button>
      <button ref={importButton} type="button" className={buttonClass} disabled={importing} onClick={() => fileInput.current?.click()}>
        <Upload size={14} aria-hidden="true" />{importing ? '导入中' : '导入'}</button>
      <button type="button" className={buttonClass} disabled={!items.length} onClick={exportPackage}>
        <Download size={14} aria-hidden="true" />导出</button>
      <input ref={fileInput} type="file" accept=".json,.vdlib" className="hidden" aria-label="导入组件包"
        onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void importPackage(file); }} />
    </div>
    {mode && <LibraryPopover anchor={returnFocus.current} closing={closing} theme={theme} onRequestClose={closeEditor} onClosed={finishClose}>
      {mode.kind === 'delete' ? <div role="group" aria-label={`删除组件 ${mode.name}`}>
        <p className="mb-2 text-xs break-words">从个人组件库永久删除「{mode.name}」？画布中的对象会保留。</p>
        <div className="flex gap-1.5">
          <button ref={cancelDelete} type="button" className={buttonClass} onClick={() => closeEditor()}>取消</button>
          <button type="button" className={`${buttonClass} text-red-600 [[data-theme=dark]_&]:text-red-400`} onClick={() => {
            const result = useComponentLibraryStore.getState().remove(mode.id);
            if (!result.ok) setError(result.error);
            else closeEditor();
          }}>确认删除</button>
        </div>
      </div> : <form aria-label={mode.kind === 'save' ? '保存个人组件' : '重命名个人组件'} onSubmit={event => { event.preventDefault(); saveName(); }}>
        <label className="block text-xs">组件名称
          <input ref={nameInput} value={name} maxLength={80} required onChange={event => setName(event.target.value)}
            className="mt-1 h-9 w-full rounded border border-(--border) bg-(--surface) px-2 text-sm focus:outline-2 focus:outline-(--primary)" />
        </label>
        <div className="mt-2 flex gap-1.5">
          <button type="submit" className={buttonClass}>保存</button>
          <button type="button" className={buttonClass} onClick={() => closeEditor()}>取消</button>
        </div>
      </form>}
      {(error || storageError) && <p role="alert" className="mt-2 break-words text-xs text-red-600 [[data-theme=dark]_&]:text-red-400">{error || storageError}</p>}
    </LibraryPopover>}
    {!mode && (error || storageError) && <p role="alert" className="mt-2 break-words text-xs text-red-600 [[data-theme=dark]_&]:text-red-400">{error || storageError}</p>}
    {items.length >= MAX_LIBRARY_ITEMS && <p className="mt-2 text-xs opacity-70">已达到 100 个组件上限。</p>}
    <div className="mt-2 grid grid-cols-2 gap-1.5">
      {items.map(item => <div key={item.id} className="min-w-0 overflow-hidden rounded-md border border-(--border) bg-(--surface)">
        <button type="button" aria-label={`插入个人组件 ${item.name}`} onClick={() => insert(item)}
          className="flex min-h-24 w-full min-w-0 flex-col items-center gap-1 p-2 hover:bg-(--chrome) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--primary)">
          <LibraryPreview item={item} /><span className="w-full truncate text-xs" title={item.name}>{item.name}</span>
        </button>
        <div className="flex justify-end border-t border-(--border) px-1">
          <button type="button" className="flex size-9 items-center justify-center rounded hover:bg-(--chrome) focus-visible:outline-2 focus-visible:outline-(--primary)" aria-label={`重命名组件 ${item.name}`}
            onClick={event => { returnFocus.current = event.currentTarget; setClosing(false); setName(item.name); setError(null); setMode({ kind: 'rename', id: item.id }); }}><Pencil size={14} aria-hidden="true" /></button>
          <button type="button" className="flex size-9 items-center justify-center rounded hover:bg-(--chrome) focus-visible:outline-2 focus-visible:outline-(--primary)" aria-label={`删除组件 ${item.name}`}
            onClick={event => { returnFocus.current = event.currentTarget; setClosing(false); setError(null); setMode({ kind: 'delete', id: item.id, name: item.name }); }}><Trash2 size={14} aria-hidden="true" /></button>
        </div>
      </div>)}
    </div>
  </section>;
}
