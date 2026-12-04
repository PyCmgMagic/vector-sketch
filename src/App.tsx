import { lazy, Suspense, useCallback, useLayoutEffect, useRef, useState } from 'react';
import { CanvasViewport } from './components/Canvas/CanvasViewport';
import { fitCanvas } from './components/Canvas/fitCanvas';
import { insertImageFiles } from './components/Canvas/imageImport';
import { PendingCommandPalette } from './components/Commands/PendingCommandPalette';
import { LayerPanel } from './components/LayerPanel/LayerPanel';
import { ContextMenu } from './components/Overlays/ContextMenu';
import { ShortcutModal } from './components/Overlays/ShortcutModal';
import { ToastContainer } from './components/Overlays/ToastContainer';
import { readDocument, saveLocalDocument } from './components/Toolbar/documentFiles';
import { TopToolbar } from './components/Toolbar/TopToolbar';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { retryDraftSave, useEditorStore } from './store/useEditorStore';
import { useCommandPaletteStore } from './store/useCommandPaletteStore';
import { openSceneSearch } from './store/useSceneSearchStore';
import { useAppearanceStore } from './store/useAppearanceStore';

const MermaidModal = lazy(() => import('./components/Overlays/MermaidModal').then(module => ({ default: module.MermaidModal })));
const ExportModal = lazy(() => import('./components/Overlays/ExportModal').then(module => ({ default: module.ExportModal })));
const TemplateModal = lazy(() => import('./components/Overlays/TemplateModal').then(module => ({ default: module.TemplateModal })));

const InspectorPanel = lazy(() => import('./components/Inspector/InspectorPanel').then(module => ({ default: module.InspectorPanel })));
const CommandPalette = lazy(() => import('./components/Commands/CommandPalette').then(module => ({ default: module.CommandPalette })));
const compactScreen = '(max-width: 767px)';

const draftSaveWarnings = {
  'tab-only': '已保存当前标签页的草稿，但无法保存供新标签页恢复的副本。建议下载项目文件。',
  'shared-only': '当前标签页的草稿保存失败。已保存共享恢复副本，建议下载项目文件。',
  failed: '草稿自动保存失败，请下载项目文件以保留当前修改。',
};

function DraftSaveNotice() {
  const status = useEditorStore(state => state.draftSaveStatus);
  const warning = status && status !== 'saved' ? draftSaveWarnings[status] : null;
  return <div className={warning
    ? 'absolute inset-x-2 top-2 z-20 mx-auto flex max-w-xl flex-wrap items-center justify-between gap-2 rounded-lg border border-(--border) bg-(--surface) px-3 py-2 text-sm shadow-sm'
    : 'sr-only'}>
    <p role="status">{warning}</p>
    {warning && <div className="flex flex-wrap gap-2">
      <button type="button" onClick={retryDraftSave} className="rounded-md px-3 py-1.5 font-medium hover:bg-(--chrome) focus-visible:outline-2 focus-visible:outline-(--primary)">重试自动保存</button>
      <button type="button" onClick={saveLocalDocument}
        className="rounded-md border border-(--border) px-3 py-1.5 font-medium hover:bg-(--chrome) focus-visible:outline-2 focus-visible:outline-(--primary)">
        下载项目文件
      </button>
    </div>}
  </div>;
}

export default function App() {
  const mermaidOpen = useEditorStore(s => s.mermaidModalOpen);
  const exportOpen = useEditorStore(s => s.exportModalOpen);
  const templateOpen = useEditorStore(s => s.templateModalOpen);
  const theme = useEditorStore(s => s.document.canvas.theme);
  const selectedCount = useEditorStore(s => s.selectedIds.length);
  const inspectorEnabled = useEditorStore(s => s.rightPanelOpen);
  const commandPaletteOpen = useCommandPaletteStore(s => s.mounted);
  const accent = useAppearanceStore(s => s.accent);
  const fileInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const imageTarget = useRef<number>(0);
  const viewport = useRef<HTMLElement>(null);
  const commandButton = useRef<HTMLButtonElement>(null);
  const [canvasSettings, setCanvasSettings] = useState(false);
  const inspectorVisible = inspectorEnabled && (selectedCount > 0 || canvasSettings);
  useLayoutEffect(() => { document.documentElement.dataset.accent = accent; }, [accent]);
  const toggleCommands = useCallback(() => {
    useEditorStore.getState().setContextMenu(null);
    if (commandButton.current) useCommandPaletteStore.getState().toggle(commandButton.current);
  }, []);
  const openFile = useCallback(() => fileInput.current?.click(), []);
  const openImages = () => {
    imageTarget.current = useEditorStore.getState().documentSession;
    imageInput.current?.click();
  };
  const getCanvasSize = useCallback(() => ({
    width: viewport.current?.clientWidth ?? 0,
    height: viewport.current?.clientHeight ?? 0,
  }), []);

  const fitContent = useCallback(() => {
    const state = useEditorStore.getState();
    if (window.matchMedia(compactScreen).matches) {
      state.setPanelOpen('left', false);
      state.setPanelOpen('right', false);
    }
    const { width, height } = getCanvasSize();
    if (width && height) fitCanvas(width, height);
  }, [getCanvasSize]);
  const openProject = useCallback((file: File) => { void readDocument(file, fitContent); }, [fitContent]);
  useKeyboardShortcuts({ onOpen: openFile, onSave: saveLocalDocument, getCanvasSize });

  useLayoutEffect(() => {
    function commandShortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.repeat
          || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'k') return;
      const state = useEditorStore.getState();
      if (state.exportModalOpen || state.templateModalOpen || state.mermaidModalOpen || state.shortcutModalOpen || state.contextMenu) return;
      if (!useCommandPaletteStore.getState().mounted) {
        const editing = (target: EventTarget | null) => target instanceof Element
          && Boolean(target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [data-editor-popover]'));
        if (state.editingElementId !== null || state.history.pendingSnapshot !== null
            || editing(event.target) || editing(document.activeElement)) return;
      }
      event.preventDefault(); event.stopPropagation(); toggleCommands();
    }
    window.addEventListener('keydown', commandShortcut, true);
    return () => window.removeEventListener('keydown', commandShortcut, true);
  }, [toggleCommands]);

  useLayoutEffect(() => {
    const query = window.matchMedia(compactScreen);
    let desktopPanels = { left: false, right: true };
    function syncPanels() {
      const state = useEditorStore.getState();
      if (query.matches) desktopPanels = { left: state.leftPanelOpen, right: state.rightPanelOpen };
      state.setPanelOpen('left', !query.matches && desktopPanels.left);
      state.setPanelOpen('right', !query.matches && desktopPanels.right);
    }
    if (query.matches) syncPanels();
    query.addEventListener('change', syncPanels);
    return () => {
      query.removeEventListener('change', syncPanels);
      if (query.matches) {
        const state = useEditorStore.getState();
        state.setPanelOpen('left', desktopPanels.left);
        state.setPanelOpen('right', desktopPanels.right);
      }
    };
  }, []);

  useLayoutEffect(() => {
    if (useEditorStore.getState().document.elements.length) fitContent();
  }, [fitContent]);

  function togglePanel(side: 'left' | 'right') {
    const state = useEditorStore.getState();
    const visible = side === 'left' ? state.leftPanelOpen
      : state.rightPanelOpen && (state.selectedIds.length > 0 || canvasSettings);
    const open = !visible;
    if (side === 'right') setCanvasSettings(open && state.selectedIds.length === 0);
    if (open && window.matchMedia(compactScreen).matches) {
      state.setPanelOpen(side === 'left' ? 'right' : 'left', false);
    }
    state.setPanelOpen(side, open);
  }

  return (
    <div data-theme={theme} className="editor-app relative h-dvh overflow-hidden bg-(--chrome) text-(--ink)">
      <TopToolbar onRequestOpenFile={openFile} onRequestSaveFile={saveLocalDocument} onInsertImage={openImages}
        onTogglePanel={togglePanel} onToggleCommands={toggleCommands} commandButtonRef={commandButton}
        rightPanelVisible={inspectorVisible} />
      <div className="editor-workspace absolute inset-0">
        <LayerPanel />
        <main ref={viewport} aria-label="绘图工作区" className="absolute inset-0 min-w-0">
          <CanvasViewport onOpenProject={openProject} />
          <DraftSaveNotice />
        </main>
        <Suspense fallback={inspectorVisible && <div aria-hidden="true" className="editor-inspector pointer-events-none"
          data-inspector-mode={selectedCount ? 'object' : 'canvas'} />}>
          {inspectorVisible && <InspectorPanel canvasSettings={canvasSettings} onClose={() => {
            setCanvasSettings(false);
            useEditorStore.getState().setPanelOpen('right', false);
            viewport.current?.querySelector<SVGSVGElement>('[aria-label="矢量绘图画布"]')?.focus();
          }} />}
        </Suspense>
      </div>
      <input ref={fileInput} type="file" hidden accept=".vdraft.json,.json" aria-label="打开绘图文档"
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) openProject(file);
        }} />
      <input ref={imageInput} type="file" hidden multiple accept="image/*" aria-label="选择图片文件"
        onChange={event => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = '';
          if (imageTarget.current === useEditorStore.getState().documentSession) {
            void insertImageFiles(files, getCanvasSize());
          }
        }} />
      <Suspense fallback={null}>
        {mermaidOpen && <MermaidModal getCanvasSize={getCanvasSize} />}
        {exportOpen && <ExportModal />}
        {templateOpen && <TemplateModal onAfterLoad={fitContent} />}
      </Suspense>
      {commandPaletteOpen && <Suspense fallback={<PendingCommandPalette />}>
        <CommandPalette onSearch={openSceneSearch} getCanvasSize={getCanvasSize} />
      </Suspense>}
      <ContextMenu />
      <ShortcutModal />
      <ToastContainer />
    </div>
  );
}
