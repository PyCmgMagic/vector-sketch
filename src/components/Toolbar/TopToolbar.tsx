import {
  ArrowUpRight, Blocks, Circle, CircleHelp, Command, Diamond, FileOutput, FilePlus2, FolderOpen,
  Grid2X2, Hand, ImagePlus, Workflow, LayoutTemplate, Magnet, Moon, MousePointer2, PanelLeft,
  PanelRight, Pencil, PenTool, Redo2, Save, Slash, Square, Sun, Type, Undo2,
  type LucideIcon,
} from 'lucide-react';
import type { Ref } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { ToolType } from '../../core/model/types';
import { useEditorStore } from '../../store/useEditorStore';
import { useCommandPaletteStore } from '../../store/useCommandPaletteStore';
import { executeEditorCommand } from '../../commands/editorCommands';

type ToolbarProps = {
  onRequestOpenFile: () => void;
  onRequestSaveFile: () => void;
  onInsertImage: () => void;
  onTogglePanel: (side: 'left' | 'right') => void;
  onToggleCommands: () => void;
  commandButtonRef: Ref<HTMLButtonElement>;
};

const drawingTools: ReadonlyArray<{
  tool: ToolType; label: string; key: string; icon: LucideIcon;
}> = [
  { tool: 'select', label: '选择', key: 'V', icon: MousePointer2 },
  { tool: 'hand', label: '抓手', key: 'H', icon: Hand },
  { tool: 'rect', label: '矩形', key: 'R', icon: Square },
  { tool: 'ellipse', label: '椭圆', key: 'O', icon: Circle },
  { tool: 'diamond', label: '菱形', key: 'D', icon: Diamond },
  { tool: 'line', label: '直线', key: 'L', icon: Slash },
  { tool: 'arrow', label: '箭头', key: 'A', icon: ArrowUpRight },
  { tool: 'freehand', label: '画笔', key: 'P', icon: Pencil },
  { tool: 'text', label: '文本', key: 'T', icon: Type },
];

type ButtonProps = {
  icon: LucideIcon;
  label: string;
  shortcut?: string;
  onClick: () => void;
  pressed?: boolean;
  disabled?: boolean;
  buttonRef?: Ref<HTMLButtonElement>;
  expanded?: boolean;
};

function ToolbarButton({ icon: Icon, label, shortcut, onClick, pressed, disabled, buttonRef, expanded }: ButtonProps) {
  return (
    <button ref={buttonRef} type="button" aria-label={label} aria-pressed={pressed} disabled={disabled}
      aria-expanded={expanded} aria-haspopup={expanded === undefined ? undefined : 'dialog'}
      aria-controls={expanded === undefined ? undefined : 'editor-command-palette'}
      title={shortcut ? `${label} (${shortcut})` : label} onClick={onClick}
      className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-(--ink)/80 hover:bg-(--border) focus-visible:outline-2 focus-visible:outline-(--primary) focus-visible:outline-offset-[-2px] disabled:pointer-events-none disabled:opacity-30 aria-pressed:bg-(--primary)/15 aria-pressed:text-(--primary)">
      <Icon size={16} strokeWidth={1.8} aria-hidden="true" />
    </button>
  );
}

function DocumentTitle() {
  const name = useEditorStore(state => state.document.name);
  return (
    <input key={name} type="text" defaultValue={name} aria-label="文档标题" title={`重命名「${name}」`}
      className="w-44 min-w-0 truncate rounded-md border border-transparent bg-transparent px-1.5 py-1 text-sm font-semibold hover:border-(--border) focus:border-(--primary) focus:bg-(--surface) focus:outline-none lg:w-56"
      onFocus={event => event.currentTarget.select()}
      onBlur={event => {
        const input = event.currentTarget;
        useEditorStore.getState().renameDocument(input.value);
        input.value = useEditorStore.getState().document.name;
      }}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing || (event.key !== 'Enter' && event.key !== 'Escape')) return;
        event.stopPropagation();
        event.preventDefault();
        if (event.key === 'Escape') event.currentTarget.value = name;
        event.currentTarget.blur();
      }} />
  );
}

function newDocument() {
  const state = useEditorStore.getState();
  if ((state.document.elements.length || state.history.past.length || state.history.future.length)
      && !window.confirm('新建将替换当前文档及本地草稿。若需保留，请先保存文件。继续新建？')) return;
  state.newDocument();
}

function Separator() {
  return <span aria-hidden="true" className="mx-1 h-4 w-px shrink-0 bg-(--border)" />;
}

export function TopToolbar({
  onRequestOpenFile, onRequestSaveFile, onInsertImage, onTogglePanel, onToggleCommands, commandButtonRef,
}: ToolbarProps) {
  const commandsOpen = useCommandPaletteStore(state => state.mounted && !state.closing);
  const { canvas, activeTool, canUndo, canRedo, leftOpen, rightOpen, libraryOpen } = useEditorStore(useShallow(state => ({
    canvas: state.document.canvas,
    activeTool: state.activeTool,
    canUndo: state.history.past.length > 0,
    canRedo: state.history.future.length > 0,
    leftOpen: state.leftPanelOpen,
    rightOpen: state.rightPanelOpen,
    libraryOpen: state.leftPanelOpen && state.leftPanelTab === 'library',
  })));
  const { setActiveTool, updateCanvasSettings, setModalOpen, setLeftPanelTab } = useEditorStore.getState();
  const dark = canvas.theme === 'dark';

  return (
    <header aria-label="顶部工具栏" data-theme={canvas.theme}
      className="w-full min-w-0 shrink-0 border-b border-(--border) bg-(--chrome) text-(--ink)">
      <div className="editor-tools">
        <div role="group" aria-label="文档" className="flex max-w-full items-center">
          <span role="img" aria-label="VectorDraft" title="VectorDraft"
            className="mr-1 inline-flex size-7 items-center justify-center rounded-lg bg-blue-700 text-white">
            <PenTool size={18} aria-hidden="true" />
          </span>
          <DocumentTitle />
          <Separator />
          <ToolbarButton icon={FilePlus2} label="新建文档" onClick={newDocument} />
          <ToolbarButton icon={FolderOpen} label="打开文件" shortcut="Ctrl/⌘+O" onClick={onRequestOpenFile} />
          <ToolbarButton icon={Save} label="保存文件" shortcut="Ctrl/⌘+S" onClick={onRequestSaveFile} />
          <ToolbarButton icon={FileOutput} label="导出" onClick={() => setModalOpen('export', true)} />
          <ToolbarButton icon={Workflow} label="导入 Mermaid" onClick={() => setModalOpen('mermaid', true)} />
          <ToolbarButton icon={LayoutTemplate} label="模板库" onClick={() => setModalOpen('template', true)} />
        </div>
        <div role="group" aria-label="绘图工具"
          className="flex max-w-full flex-wrap items-center justify-center rounded-lg border border-(--border) bg-(--surface) p-0.5">
          {drawingTools.map(({ tool, icon, label, key }) => (
            <ToolbarButton key={tool} icon={icon} label={label} shortcut={key}
              pressed={activeTool === tool} onClick={() => setActiveTool(tool)} />
          ))}
          <Separator />
          <ToolbarButton icon={ImagePlus} label="插入图片" onClick={onInsertImage} />
          <ToolbarButton icon={Blocks} label="组件库" pressed={libraryOpen} onClick={() => {
            setLeftPanelTab('library');
            if (!leftOpen) onTogglePanel('left');
          }} />
        </div>
        <div role="group" aria-label="工作区" className="flex items-center justify-self-end">
          <ToolbarButton icon={Command} label="命令菜单" shortcut="Ctrl/⌘+K" onClick={onToggleCommands}
            buttonRef={commandButtonRef} expanded={commandsOpen} />
          <Separator />
          <ToolbarButton icon={Undo2} label="撤销" shortcut="Ctrl/⌘+Z" disabled={!canUndo} onClick={() => executeEditorCommand('undo')} />
          <ToolbarButton icon={Redo2} label="重做" shortcut="Ctrl/⌘+Shift+Z" disabled={!canRedo} onClick={() => executeEditorCommand('redo')} />
          <Separator />
          <ToolbarButton icon={Grid2X2} label="网格" pressed={canvas.gridEnabled}
            onClick={() => updateCanvasSettings({ gridEnabled: !canvas.gridEnabled })} />
          <ToolbarButton icon={Magnet} label="智能吸附" pressed={canvas.snapEnabled}
            onClick={() => updateCanvasSettings({ snapEnabled: !canvas.snapEnabled })} />
          <ToolbarButton icon={dark ? Sun : Moon} label={dark ? '切换到亮色主题' : '切换到暗色主题'}
            onClick={() => updateCanvasSettings({ theme: dark ? 'light' : 'dark' })} />
          <ToolbarButton icon={CircleHelp} label="快捷键说明" shortcut="?" onClick={() => setModalOpen('shortcut', true)} />
          <Separator />
          <ToolbarButton icon={PanelLeft} label="图层面板" pressed={leftOpen}
            onClick={() => onTogglePanel('left')} />
          <ToolbarButton icon={PanelRight} label="属性面板" pressed={rightOpen}
            onClick={() => onTogglePanel('right')} />
        </div>
      </div>
    </header>
  );
}
