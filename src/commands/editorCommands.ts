import { reorderSelection } from '../components/LayerPanel/layerOrder';
import { fitCanvas } from '../components/Canvas/fitCanvas';
import { openSelectionExport } from '../store/exportModalScope';
import { isConnectableShape } from '../core/connectors/anchors';
import { SHAPE_CONVERSIONS } from '../core/model/shapeConversion';
import { canConvertSelectedShapes, convertSelectedShapes } from './shapeCommands';
import { expandFrameSelection } from '../core/frames/membership';
import type { ZOrderAction } from '../core/model/types';
import { fitShapeToText, sizeShapeToLabel } from '../core/text/layout';
import type { EditorStoreState } from '../store/editorStoreTypes';
import { useEditorStore } from '../store/useEditorStore';
import { canCopyStyle, canPasteStyle, copySelectedStyle, pasteSelectedStyle, useStyleClipboardStore } from '../store/useStyleClipboardStore';
import { focusCanvasElement } from './canvasNavigation';
import { canEditSelectedLabel, canExtendFlow, canNavigateFlow, editSelectedLabel, extendFlow, navigateFlow } from './flowCommands';

export interface EditorCommandContext {
  onSearch?: () => void;
  getCanvasSize?: () => { width: number; height: number };
}

interface EditorCommand {
  id: string;
  label: string;
  keywords: readonly string[];
  shortcut?: string;
  opensSurface?: boolean;
  isEnabled: (state: EditorStoreState, context: EditorCommandContext) => boolean;
  run: (state: EditorStoreState, context: EditorCommandContext) => void;
}

function selected(state: EditorStoreState) {
  const ids = new Set(state.selectedIds);
  return state.document.elements.filter(element => ids.has(element.id));
}

function editable(state: EditorStoreState) {
  return selected(state).filter(element => element.visible && !element.locked);
}

function canReorder(state: EditorStoreState, action: ZOrderAction) {
  const targets = selected(state).filter(element => !element.locked);
  const elements = state.document.elements;
  const toFront = action === 'front' || action === 'forward';
  const start = toFront ? elements.length - targets.length : 0;
  return targets.some((element, index) => element !== elements[start + index]);
}

const always = () => true;
const flowDirections = [
  { side: 'top', title: '上', key: '↑' }, { side: 'right', title: '右', key: '→' },
  { side: 'bottom', title: '下', key: '↓' }, { side: 'left', title: '左', key: '←' },
] as const;

function focusFlowResult(id: string | null) {
  if (id) focusCanvasElement(id);
}

// UI entry points share descriptions and availability. Store actions remain the
// authority for document invariants; execution always reads the current state.
export const editorCommands = [
  { id: 'search-scene', label: '查找画布文字', keywords: ['搜索', '查找', '文字', 'find', 'search'], shortcut: 'Ctrl/⌘+F', opensSurface: true,
    isEnabled: (_state, context) => Boolean(context.onSearch), run: (_state, context) => context.onSearch?.() },
  { id: 'copy-style', label: '复制样式', keywords: ['格式', '外观', 'copy style'], shortcut: 'Ctrl/⌘+Alt+C',
    isEnabled: state => canCopyStyle(state), run: () => { copySelectedStyle(); } },
  { id: 'paste-style', label: '粘贴样式', keywords: ['格式', '外观', 'paste style'], shortcut: 'Ctrl/⌘+Alt+V',
    isEnabled: state => canPasteStyle(state, useStyleClipboardStore.getState().snapshot), run: () => { pasteSelectedStyle(); } },
  ...flowDirections.map(({ side, title, key }) => ({
    id: `extend-${side}` as const, label: `向${title}延伸节点`, keywords: ['流程图', '创建连接', `extend ${side}`], shortcut: `Ctrl/⌘+${key}`,
    isEnabled: () => canExtendFlow(side), run: () => focusFlowResult(extendFlow(side)),
  })),
  ...flowDirections.map(({ side, title, key }) => ({
    id: `navigate-${side}` as const, label: `选择${title}侧节点`, keywords: ['流程图', '导航', `navigate ${side}`], shortcut: `Alt+${key}`,
    isEnabled: () => canNavigateFlow(side), run: () => focusFlowResult(navigateFlow(side)),
  })),
  { id: 'edit-label', label: '编辑文字或标签', keywords: ['标题', '文字', '标签', 'edit text label'], shortcut: 'Enter', opensSurface: true,
    isEnabled: () => canEditSelectedLabel(), run: () => { editSelectedLabel(); } },
  { id: 'duplicate', label: '复刻', keywords: ['复制副本', 'duplicate'], shortcut: 'Ctrl/⌘+D',
    isEnabled: state => selected(state).some(element => element.visible), run: state => state.duplicateSelection() },
  { id: 'delete', label: '删除', keywords: ['移除', 'delete', 'remove'], shortcut: 'Delete',
    isEnabled: state => selected(state).some(element => !element.locked), run: state => state.deleteElements() },
  { id: 'group', label: '成组', keywords: ['组合', 'group'], shortcut: 'Ctrl/⌘+G',
    isEnabled: state => {
      const members = selected(state).filter(element => !element.locked);
      return members.length >= 2 && (members[0].groupId === null || members.some(element => element.groupId !== members[0].groupId));
    }, run: state => state.groupSelection() },
  { id: 'ungroup', label: '解组', keywords: ['取消组合', 'ungroup'], shortcut: 'Ctrl/⌘+Shift+G',
    isEnabled: state => selected(state).some(element => element.groupId !== null), run: state => state.ungroupSelection() },
  { id: 'bring-front', label: '置于顶层', keywords: ['置顶', '图层', 'front'],
    isEnabled: state => canReorder(state, 'front'), run: () => reorderSelection('front') },
  { id: 'bring-forward', label: '上移一层', keywords: ['图层', 'forward'], shortcut: 'Ctrl/⌘+]',
    isEnabled: state => canReorder(state, 'forward'), run: () => reorderSelection('forward') },
  { id: 'send-backward', label: '下移一层', keywords: ['图层', 'backward'], shortcut: 'Ctrl/⌘+[',
    isEnabled: state => canReorder(state, 'backward'), run: () => reorderSelection('backward') },
  { id: 'send-back', label: '置于底层', keywords: ['置底', '图层', 'back'],
    isEnabled: state => canReorder(state, 'back'), run: () => reorderSelection('back') },
  ...SHAPE_CONVERSIONS.map(({ type, label }) => ({
    id: `convert-shape-${type}` as const, label: `转换为${label}`, keywords: ['图形', '节点', '类型', '转换', 'convert shape', type],
    isEnabled: (state: EditorStoreState) => canConvertSelectedShapes(type, state), run: () => { convertSelectedShapes(type); },
  })),
  { id: 'fit-text', label: '适应文字', keywords: ['自动尺寸', '文本', 'fit text'],
    isEnabled: state => editable(state).some(element => isConnectableShape(element) && fitShapeToText(element) !== element),
    run: state => state.updateElements(state.selectedIds, element => element.visible && isConnectableShape(element) ? fitShapeToText(element) : element,
      { carryFrameMembers: false }) },
  { id: 'size-to-label', label: '按文字适配尺寸', keywords: ['收紧', '缩小', '标签尺寸', 'fit label'],
    isEnabled: state => editable(state).some(element => isConnectableShape(element) && sizeShapeToLabel(element) !== element),
    run: state => state.updateElements(state.selectedIds, element => element.visible && isConnectableShape(element) ? sizeShapeToLabel(element) : element,
      { carryFrameMembers: false }) },
  { id: 'reset-label-position', label: '恢复自动标签位置', keywords: ['连线', '标签偏移', 'reset label'],
    isEnabled: state => editable(state).some(element => (element.type === 'arrow' || element.type === 'line')
      && Boolean(element.labelOffset?.x || element.labelOffset?.y)),
    run: state => state.updateElements(state.selectedIds, element => {
      if (!element.visible || (element.type !== 'line' && element.type !== 'arrow') || !element.labelOffset) return element;
      const result = { ...element }; delete result.labelOffset; return result;
    }) },
  { id: 'export-selection', label: '导出选中对象', keywords: ['容器', '图片', 'SVG', 'PNG', 'export'], opensSurface: true,
    isEnabled: state => {
      const ids = new Set(expandFrameSelection(state.document.elements, state.selectedIds));
      return state.document.elements.some(element => element.visible && ids.has(element.id));
    }, run: () => openSelectionExport() },
  { id: 'open-library', label: '打开组件库', keywords: ['个人组件', '构件', 'library', 'component'],
    isEnabled: always, run: state => {
      if (typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches) state.setPanelOpen('right', false);
      state.setLeftPanelTab('library'); state.setPanelOpen('left', true);
    } },
  { id: 'fit-content', label: '适应全部内容', keywords: ['缩放', '全图', 'fit', 'zoom'], shortcut: 'Ctrl/⌘+0',
    isEnabled: (_state, context) => Boolean(context.getCanvasSize),
    run: (_state, context) => {
      const size = context.getCanvasSize?.();
      if (size && size.width > 0 && size.height > 0) fitCanvas(size.width, size.height);
    } },
  { id: 'undo', label: '撤销', keywords: ['返回', 'undo'], shortcut: 'Ctrl/⌘+Z',
    isEnabled: state => state.history.past.length > 0 || state.history.pendingSnapshot !== null, run: state => state.undo() },
  { id: 'redo', label: '重做', keywords: ['恢复', 'redo'], shortcut: 'Ctrl/⌘+Shift+Z',
    isEnabled: state => state.history.future.length > 0, run: state => state.redo() },
  { id: 'toggle-grid', label: '切换网格', keywords: ['显示', '隐藏', 'grid'],
    isEnabled: always, run: state => state.updateCanvasSettings({ gridEnabled: !state.document.canvas.gridEnabled }) },
  { id: 'toggle-snap', label: '切换智能吸附', keywords: ['对齐', 'snap'],
    isEnabled: always, run: state => state.updateCanvasSettings({ snapEnabled: !state.document.canvas.snapEnabled }) },
] as const satisfies readonly EditorCommand[];

export type EditorCommandId = typeof editorCommands[number]['id'];

export function queryEditorCommands(query: string): readonly EditorCommand[] {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return editorCommands.filter(command => {
    const text = `${command.label} ${command.keywords.join(' ')}`.toLocaleLowerCase();
    return terms.every(term => text.includes(term));
  });
}

export function canExecuteEditorCommand(id: string, context: EditorCommandContext = {}): boolean {
  const command: EditorCommand | undefined = editorCommands.find(item => item.id === id);
  const state = useEditorStore.getState();
  return (id === 'undo' || state.history.pendingSnapshot === null) && Boolean(command?.isEnabled(state, context));
}

export function executeEditorCommand(id: string, context: EditorCommandContext = {}): boolean {
  const command: EditorCommand | undefined = editorCommands.find(item => item.id === id);
  const state = useEditorStore.getState();
  if (!command || !canExecuteEditorCommand(id, context)) return false;
  command.run(state, context);
  return true;
}
