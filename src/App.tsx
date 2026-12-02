import { useCallback, useLayoutEffect, useRef } from 'react';
import { CanvasViewport } from './components/Canvas/CanvasViewport';
import { InspectorPanel } from './components/Inspector/InspectorPanel';
import { LayerPanel } from './components/LayerPanel/LayerPanel';
import { ContextMenu } from './components/Overlays/ContextMenu';
import { ExportModal } from './components/Overlays/ExportModal';
import { ShortcutModal } from './components/Overlays/ShortcutModal';
import { TemplateModal } from './components/Overlays/TemplateModal';
import { ToastContainer } from './components/Overlays/ToastContainer';
import { readDocument, saveLocalDocument } from './components/Toolbar/documentFiles';
import { TopToolbar } from './components/Toolbar/TopToolbar';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { useEditorStore } from './store/useEditorStore';

const compactScreen = '(max-width: 767px)';

export default function App() {
  const theme = useEditorStore(s => s.document.canvas.theme);
  const fileInput = useRef<HTMLInputElement>(null);
  const viewport = useRef<HTMLElement>(null);
  const openFile = useCallback(() => fileInput.current?.click(), []);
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
    if (width && height) state.zoomToFit(width, height);
  }, [getCanvasSize]);
  useKeyboardShortcuts({ onOpen: openFile, onSave: saveLocalDocument, getCanvasSize });

  useLayoutEffect(() => {
    const query = window.matchMedia(compactScreen);
    let desktopPanels = { left: true, right: true };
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
    const open = !(side === 'left' ? state.leftPanelOpen : state.rightPanelOpen);
    if (open && window.matchMedia(compactScreen).matches) {
      state.setPanelOpen(side === 'left' ? 'right' : 'left', false);
    }
    state.setPanelOpen(side, open);
  }

  return (
    <div data-theme={theme} className="flex h-dvh flex-col overflow-hidden bg-(--chrome) text-(--ink)">
      <TopToolbar onRequestOpenFile={openFile} onRequestSaveFile={saveLocalDocument} onTogglePanel={togglePanel} />
      <div className="editor-workspace relative flex min-h-0 flex-1">
        <LayerPanel />
        <main ref={viewport} aria-label="绘图工作区" className="min-w-0 flex-1">
          <CanvasViewport />
        </main>
        <InspectorPanel />
      </div>
      <input ref={fileInput} type="file" hidden accept=".vdraft.json,.json" aria-label="打开绘图文档"
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void readDocument(file, fitContent);
        }} />
      <ExportModal />
      <TemplateModal onAfterLoad={fitContent} />
      <ContextMenu />
      <ShortcutModal />
      <ToastContainer />
    </div>
  );
}
