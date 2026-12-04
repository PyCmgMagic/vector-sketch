import {
  ArrowUpRight, Blocks, Circle, CircleHelp, Command, Contrast, Database, Diamond, Ellipsis, FileOutput, FilePlus2, FileText, FolderOpen,
  Frame, Grid2X2, Hand, ImagePlus, LayoutTemplate, Magnet, Maximize, Menu, Moon, MousePointer2, PanelLeft,
  PanelRight, Palette, Pencil, RectangleHorizontal, Save, Settings2, Slash, Square, Sun, Type, Workflow,
  type LucideIcon,
} from 'lucide-react';
import { useId, useRef, useState, useSyncExternalStore, type KeyboardEvent, type Ref } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { ToolType } from '../../core/model/types';
import { useEditorStore } from '../../store/useEditorStore';
import { useCommandPaletteStore } from '../../store/useCommandPaletteStore';
import { fitCanvas } from '../Canvas/fitCanvas';
import { IconButton } from '../UI/IconButton';
import { AppearancePicker } from '../UI/AppearancePicker';
import { DrawingSettings } from './DrawingSettings';
import { ToolbarMenu, type ToolbarMenuItem } from './ToolbarMenu';

type ToolbarProps = {
  onRequestOpenFile: () => void;
  onRequestSaveFile: () => void;
  onInsertImage: () => void;
  onTogglePanel: (side: 'left' | 'right') => void;
  onToggleCommands: () => void;
  commandButtonRef: Ref<HTMLButtonElement>;
  rightPanelVisible: boolean;
};

const drawingTools: ReadonlyArray<{ tool: ToolType; label: string; key: string; icon: LucideIcon }> = [
  { tool: 'select', label: '选择', key: 'V', icon: MousePointer2 },
  { tool: 'hand', label: '抓手', key: 'H', icon: Hand },
  { tool: 'rect', label: '矩形', key: 'R', icon: Square },
  { tool: 'ellipse', label: '椭圆', key: 'O', icon: Circle },
  { tool: 'arrow', label: '箭头', key: 'A', icon: ArrowUpRight },
  { tool: 'freehand', label: '画笔', key: 'P', icon: Pencil },
  { tool: 'text', label: '文本', key: 'T', icon: Type },
];

type MenuName = 'document' | 'view' | 'tools';
type MenuState = { name: MenuName; anchor: HTMLButtonElement; closing: boolean; restoreFocus: boolean; focusLast: boolean };
type AppearanceState = { anchor: HTMLButtonElement; closing: boolean; restoreFocus: boolean };
const menuLabels: Record<MenuName, string> = { document: '文档菜单', view: '视图菜单', tools: '更多工具' };
const compactQuery = '(max-width: 767px)';
function subscribeCompact(onChange: () => void) {
  const query = window.matchMedia(compactQuery);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

function mayRestoreFocus(anchor: HTMLButtonElement, surfaceId: string) {
  const active = document.activeElement;
  return anchor.isConnected && (active === document.body || active === anchor
    || document.getElementById(surfaceId)?.contains(active));
}

function DocumentTitle() {
  const name = useEditorStore(state => state.document.name);
  return <input key={name} type="text" defaultValue={name} aria-label="文档标题" title={'重命名「' + name + '」'}
    className="editor-document-title min-w-0 rounded-lg border border-transparent bg-transparent px-2 py-1.5 text-[13px] font-medium text-(--ink) hover:bg-(--chrome) focus:border-(--primary) focus:outline-none"
    onFocus={event => event.currentTarget.select()}
    onBlur={event => {
      const input = event.currentTarget;
      useEditorStore.getState().renameDocument(input.value);
      input.value = useEditorStore.getState().document.name;
    }}
    onKeyDown={event => {
      if (event.nativeEvent.isComposing || (event.key !== 'Enter' && event.key !== 'Escape')) return;
      event.stopPropagation(); event.preventDefault();
      if (event.key === 'Escape') event.currentTarget.value = name;
      event.currentTarget.blur();
    }} />;
}

function newDocument() {
  const state = useEditorStore.getState();
  if ((state.document.elements.length || state.history.past.length || state.history.future.length)
      && !window.confirm('新建将替换当前文档及本地草稿。若需保留，请先保存文件。继续新建？')) return;
  state.newDocument();
}

export function TopToolbar({ onRequestOpenFile, onRequestSaveFile, onInsertImage, onTogglePanel,
  onToggleCommands, commandButtonRef, rightPanelVisible }: ToolbarProps) {
  const commandsOpen = useCommandPaletteStore(state => state.mounted && !state.closing);
  const compact = useSyncExternalStore(subscribeCompact, () => window.matchMedia(compactQuery).matches, () => false);
  const { canvas, activeTool, leftOpen, libraryOpen, grayscale } = useEditorStore(useShallow(state => ({
    canvas: state.document.canvas, activeTool: state.activeTool,
    leftOpen: state.leftPanelOpen,
    libraryOpen: state.leftPanelOpen && state.leftPanelTab === 'library',
    grayscale: state.grayscalePreview,
  })));
  const [menu, setMenu] = useState<MenuState | null>(null);
  const currentMenu = useRef(menu); currentMenu.current = menu;
  const [appearance, setAppearance] = useState<AppearanceState | null>(null);
  const currentAppearance = useRef(appearance); currentAppearance.current = appearance;
  const [drawingSettings, setDrawingSettings] = useState<AppearanceState | null>(null);
  const currentDrawingSettings = useRef(drawingSettings); currentDrawingSettings.current = drawingSettings;
  const menuId = useId();
  const { setActiveTool, updateCanvasSettings, setModalOpen, setLeftPanelTab, setGrayscalePreview } = useEditorStore.getState();
  const dark = canvas.theme === 'dark';

  function requestClose(restoreFocus = true) {
    setMenu(current => current ? { ...current, closing: true, restoreFocus } : null);
  }
  function showMenu(name: MenuName, anchor: HTMLButtonElement, focusLast = false) {
    useEditorStore.getState().setContextMenu(null);
    useCommandPaletteStore.getState().completeClose();
    setAppearance(null);
    setDrawingSettings(null);
    setMenu({ name, anchor, closing: false, restoreFocus: true, focusLast });
  }
  function toggleMenu(name: MenuName, anchor: HTMLButtonElement) {
    if (name === 'tools' && drawingSettings) {
      setDrawingSettings({ ...drawingSettings, closing: !drawingSettings.closing, restoreFocus: true });
      return;
    }
    if (name === 'view' && appearance) {
      setAppearance({ ...appearance, closing: !appearance.closing, restoreFocus: true });
      return;
    }
    if (menu?.name === name && !menu.closing) requestClose();
    else showMenu(name, anchor);
  }
  function openWithArrow(event: KeyboardEvent<HTMLButtonElement>, name: MenuName) {
    if (event.nativeEvent.isComposing || event.repeat || !['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    event.preventDefault(); event.stopPropagation();
    showMenu(name, event.currentTarget, event.key === 'ArrowUp');
  }
  function finishClose() {
    const current = currentMenu.current;
    if (!current?.closing) return;
    setMenu(null);
    if (current.restoreFocus && mayRestoreFocus(current.anchor, menuId)) current.anchor.focus({ preventScroll: true });
  }
  function finishAppearanceClose() {
    const current = currentAppearance.current;
    if (!current?.closing) return;
    setAppearance(null);
    if (current.restoreFocus && mayRestoreFocus(current.anchor, 'editor-appearance-picker')) current.anchor.focus({ preventScroll: true });
  }
  function openAppearance() {
    const current = currentMenu.current;
    if (current) setAppearance({ anchor: current.anchor, closing: false, restoreFocus: true });
  }
  function openDrawingSettings() {
    const current = currentMenu.current;
    if (current) setDrawingSettings({ anchor: current.anchor, closing: false, restoreFocus: true });
  }
  function finishDrawingSettingsClose() {
    const current = currentDrawingSettings.current;
    if (!current?.closing) return;
    setDrawingSettings(null);
    if (current.restoreFocus && mayRestoreFocus(current.anchor, 'editor-drawing-settings')) current.anchor.focus({ preventScroll: true });
  }
  function selectItem(item: ToolbarMenuItem) {
    const current = currentMenu.current;
    if (!current || current.closing || item.disabled) return;
    if (item.opensSurface) {
      // Modal/file-picker actions need a durable return-focus target first.
      current.anchor.focus({ preventScroll: true });
      setMenu(null);
      item.run();
    } else {
      item.run();
      requestClose();
    }
  }
  function openLibrary() {
    setLeftPanelTab('library');
    if (!leftOpen) onTogglePanel('left');
  }
  function fitArtwork() {
    const viewport = document.querySelector<HTMLElement>('[data-canvas-viewport]');
    if (viewport) fitCanvas(viewport.clientWidth, viewport.clientHeight);
  }

  const documentItems: ToolbarMenuItem[] = [
    { id: 'new', label: '新建文档', icon: FilePlus2, run: newDocument, opensSurface: true },
    { id: 'open', label: '打开文件', icon: FolderOpen, shortcut: 'Ctrl/⌘+O', run: onRequestOpenFile, opensSurface: true },
    { id: 'save', label: '保存文件', icon: Save, shortcut: 'Ctrl/⌘+S', run: onRequestSaveFile },
    { id: 'templates', label: '模板库', icon: LayoutTemplate, separatorBefore: true, run: () => setModalOpen('template', true), opensSurface: true },
    { id: 'mermaid', label: '导入 Mermaid', icon: Workflow, run: () => setModalOpen('mermaid', true), opensSurface: true },
  ];
  const viewItems: ToolbarMenuItem[] = [
    { id: 'layers', label: '图层面板', icon: PanelLeft, checked: leftOpen, run: () => onTogglePanel('left') },
    { id: 'properties', label: '属性面板', icon: PanelRight, checked: rightPanelVisible, run: () => onTogglePanel('right') },
    { id: 'library', label: '组件库', icon: Blocks, checked: libraryOpen, run: openLibrary, opensSurface: true },
    { id: 'fit', label: '适应画布', icon: Maximize, shortcut: 'Ctrl/⌘+0', separatorBefore: true, run: fitArtwork },
    { id: 'grayscale', label: '灰度打印预览', icon: Contrast, checked: grayscale, run: () => setGrayscalePreview(!grayscale) },
    { id: 'grid', label: '网格', icon: Grid2X2, checked: canvas.gridEnabled, separatorBefore: true,
      run: () => updateCanvasSettings({ gridEnabled: !canvas.gridEnabled }) },
    { id: 'snap', label: '智能吸附', icon: Magnet, checked: canvas.snapEnabled,
      run: () => updateCanvasSettings({ snapEnabled: !canvas.snapEnabled }) },
    { id: 'theme', label: dark ? '切换到亮色主题' : '切换到暗色主题', icon: dark ? Sun : Moon,
      separatorBefore: true, run: () => updateCanvasSettings({ theme: dark ? 'light' : 'dark' }) },
    { id: 'appearance', label: '界面配色', icon: Palette, run: openAppearance, opensSurface: true },
    { id: 'shortcuts', label: '快捷键说明', icon: CircleHelp, shortcut: '?', run: () => setModalOpen('shortcut', true), opensSurface: true },
  ];
  const extraTools: ToolbarMenuItem[] = [
    { id: 'hand', label: '抓手', icon: Hand, shortcut: 'H', mobileOnly: true, checked: activeTool === 'hand', run: () => setActiveTool('hand') },
    { id: 'diamond', label: '菱形', icon: Diamond, shortcut: 'D', checked: activeTool === 'diamond', run: () => setActiveTool('diamond') },
    { id: 'line', label: '直线', icon: Slash, shortcut: 'L', checked: activeTool === 'line', run: () => setActiveTool('line') },
    { id: 'cylinder', label: '数据库', icon: Database, checked: activeTool === 'cylinder', run: () => setActiveTool('cylinder') },
    { id: 'parallelogram', label: '输入输出', icon: RectangleHorizontal, checked: activeTool === 'parallelogram', run: () => setActiveTool('parallelogram') },
    { id: 'document', label: '文档卡片', icon: FileText, checked: activeTool === 'document', run: () => setActiveTool('document') },
    { id: 'frame', label: '模块容器', icon: Frame, checked: activeTool === 'frame', run: () => setActiveTool('frame') },
    { id: 'image', label: '插入图片', icon: ImagePlus, separatorBefore: true, run: onInsertImage, opensSurface: true },
    { id: 'drawing-settings', label: '绘图设置', icon: Settings2, run: openDrawingSettings, opensSurface: true },
    { id: 'library', label: '组件库', icon: Blocks, checked: libraryOpen, run: openLibrary, opensSurface: true },
  ];
  const extraTool = extraTools.find(item => item.id === activeTool && (!item.mobileOnly || compact));
  const moreActive = Boolean(extraTool);
  const moreIcon = extraTool?.icon ?? Ellipsis;

  return <header aria-label="顶部工具栏" data-theme={canvas.theme} className="editor-tools">
    <div role="group" aria-label="文档" className="editor-document-island editor-surface flex min-w-0 items-center gap-1 p-1.5">
      <IconButton icon={Menu} label="文档菜单" aria-haspopup="menu" aria-expanded={menu?.name === 'document' && !menu.closing}
        aria-controls={menu?.name === 'document' ? menuId : undefined}
        onClick={event => toggleMenu('document', event.currentTarget)} onKeyDown={event => openWithArrow(event, 'document')} />
      <DocumentTitle />
    </div>
    <div role="group" aria-label="绘图工具" className="editor-drawing-island editor-surface flex items-center gap-1 p-1.5">
      {drawingTools.map(({ tool, icon, label, key }) => <IconButton key={tool} icon={icon} label={label} shortcut={key}
        size="tool" active={activeTool === tool} className={tool === 'hand' ? 'editor-desktop-tool' : undefined}
        onClick={() => setActiveTool(tool)} />)}
      <span className="editor-divider" aria-hidden="true" />
      <IconButton icon={moreIcon} label="更多工具" size="tool" active={moreActive}
        aria-haspopup={drawingSettings ? 'dialog' : 'menu'} aria-expanded={drawingSettings ? !drawingSettings.closing : menu?.name === 'tools' && !menu.closing}
        aria-controls={drawingSettings ? 'editor-drawing-settings' : menu?.name === 'tools' ? menuId : undefined}
        onClick={event => toggleMenu('tools', event.currentTarget)} onKeyDown={event => openWithArrow(event, 'tools')} />
    </div>
    <div role="group" aria-label="工作区" className="editor-actions-island editor-surface flex items-center gap-1 p-1.5">
      <IconButton ref={commandButtonRef} icon={Command} label="命令菜单" shortcut="Ctrl/⌘+K"
        aria-expanded={commandsOpen} aria-haspopup="dialog" aria-controls="editor-command-palette" onClick={() => { setMenu(null); setAppearance(null); setDrawingSettings(null); onToggleCommands(); }} />
      <IconButton icon={PanelLeft} label="图层面板" active={leftOpen} className="editor-desktop-action" onClick={() => onTogglePanel('left')} />
      <IconButton icon={PanelRight} label="属性面板" active={rightPanelVisible} className="editor-desktop-action" onClick={() => onTogglePanel('right')} />
      <IconButton icon={Settings2} label="视图菜单" aria-haspopup={appearance ? 'dialog' : 'menu'}
        aria-expanded={appearance ? !appearance.closing : menu?.name === 'view' && !menu.closing}
        aria-controls={appearance ? 'editor-appearance-picker' : menu?.name === 'view' ? menuId : undefined}
        onClick={event => toggleMenu('view', event.currentTarget)} onKeyDown={event => openWithArrow(event, 'view')} />
      <span className="editor-divider" aria-hidden="true" />
      <button type="button" aria-label="导出" className="editor-export-button" onClick={() => setModalOpen('export', true)}>
        <FileOutput size={16} strokeWidth={1.7} aria-hidden="true" /><span>导出</span>
      </button>
    </div>
    {menu && <ToolbarMenu key={menu.name} id={menuId} label={menuLabels[menu.name]} anchor={menu.anchor}
      closing={menu.closing} focusLast={menu.focusLast} theme={canvas.theme}
      items={menu.name === 'document' ? documentItems : menu.name === 'view' ? viewItems : extraTools}
      onRequestClose={requestClose} onClosed={finishClose} onSelect={selectItem} />}
    {appearance && <AppearancePicker anchor={appearance.anchor} closing={appearance.closing} theme={canvas.theme}
      onRequestClose={restoreFocus => setAppearance(current => current ? { ...current, closing: true, restoreFocus } : null)}
      onClosed={finishAppearanceClose} />}
    {drawingSettings && <DrawingSettings anchor={drawingSettings.anchor} closing={drawingSettings.closing} theme={canvas.theme}
      onRequestClose={restoreFocus => setDrawingSettings(current => current ? { ...current, closing: true, restoreFocus } : null)}
      onClosed={finishDrawingSettingsClose} />}
  </header>;
}
