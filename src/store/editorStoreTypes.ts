import type { DraftSaveStatus } from '../core/io/serializer';
import type { VectorFragment } from '../core/fragments/vectorFragment';
import type {
  AlignDirection,
  AnchorPoint,
  AnchorSide,
  CanvasElement,
  CanvasSettings,
  ContextMenuState,
  DistributeAxis,
  DocumentSchema,
  ElementGroup,
  HistoryState,
  Point,
  SnapGuide,
  ToastMessage,
  ToolType,
  ViewportState,
  ZOrderAction,
} from '../core/model/types';

export interface EditorStoreState {
  // 文档与历史
  document: DocumentSchema;
  documentSession: number;
  history: HistoryState;

  // 选区、剪贴板与交互态
  selectedIds: string[];
  activeTool: ToolType;
  viewport: ViewportState;
  editingElementId: string | null;
  clipboard: {
    elements: CanvasElement[];
    groups: Record<string, ElementGroup>;
  } | null;

  // 瞬时视觉叠加态
  grayscalePreview: boolean;
  setGrayscalePreview: (enabled: boolean) => void;
  activeGuides: SnapGuide[];
  hoveredAnchor: AnchorPoint | null;
  contextMenu: ContextMenuState | null;
  toasts: ToastMessage[];
  draftSaveStatus: DraftSaveStatus | null;

  // 弹窗与面板折叠态
  leftPanelOpen: boolean;
  leftPanelTab: 'layers' | 'library' | 'search';
  rightPanelOpen: boolean;
  mermaidModalOpen: boolean;
  exportModalOpen: boolean;
  templateModalOpen: boolean;
  shortcutModalOpen: boolean;

  // 文档级 Actions
  newDocument: () => void;
  loadDocument: (doc: DocumentSchema, options?: { silent?: boolean }) => void;
  renameDocument: (name: string) => void;
  updateCanvasSettings: (patch: Partial<CanvasSettings>) => void;

  // 元素 CRUD Actions
  importFlowchart: (source: string) => CanvasElement[];
  addElement: (el: CanvasElement, options?: { select?: boolean; recordHistory?: boolean }) => void;
  addElements: (elements: CanvasElement[], options?: { select?: boolean; recordHistory?: boolean }) => void;
  updateElements: (
    ids: string[],
    updater: (el: CanvasElement) => CanvasElement,
    options?: { recordHistory?: boolean; carryFrameMembers?: boolean }
  ) => void;
  deleteElements: (ids?: string[]) => void;
  copySelection: () => void;
  pasteClipboard: () => void;
  insertFragment: (fragment: VectorFragment, center?: Point) => boolean;
  pasteText: (text: string, center?: Point) => boolean;
  duplicateSelection: () => void;
  extendFromAnchor: (sourceId: string, side: AnchorSide) => string | null;
  assignSelectionToFrame: (frameId: string | null) => void;
  collectFrameMembers: (frameId: string) => void;
  selectFrameContent: (frameId: string, includeFrame?: boolean) => void;

  // 变换、层级与成组 Actions
  moveSelection: (dx: number, dy: number, options?: { recordHistory?: boolean }) => void;
  alignSelection: (direction: AlignDirection) => void;
  distributeSelection: (axis: DistributeAxis) => void;
  reorderElement: (id: string, action: ZOrderAction) => void;
  moveElementToIndex: (id: string, targetIndex: number) => void;
  toggleElementVisible: (id: string) => void;
  toggleElementLocked: (id: string) => void;
  renameElement: (id: string, name: string) => void;
  groupSelection: () => void;
  ungroupSelection: () => void;
  toggleGroupCollapsed: (groupId: string) => void;

  // 历史事务 Actions
  beginTransaction: () => void;
  commitTransaction: () => void;
  cancelTransaction: () => void;
  undo: () => void;
  redo: () => void;

  // 选区、工具与视口 Actions
  setActiveTool: (tool: ToolType) => void;
  setSelectedIds: (ids: string[]) => void;
  selectElementWithGroup: (id: string, options?: { additive?: boolean; bypassGroup?: boolean }) => void;
  selectAll: () => void;
  clearSelection: () => void;
  setViewport: (patch: Partial<ViewportState>) => void;
  zoomByFactor: (factor: number, focalScreenPoint?: Point) => void;
  zoomToFit: (viewportWidth: number, viewportHeight: number, elements?: CanvasElement[]) => void;
  setEditingElementId: (id: string | null) => void;

  // 瞬时 UI Actions
  setActiveGuides: (guides: SnapGuide[]) => void;
  setHoveredAnchor: (anchor: AnchorPoint | null) => void;
  setContextMenu: (menu: ContextMenuState | null) => void;
  pushToast: (type: ToastMessage['type'], message: string) => void;
  dismissToast: (id: string) => void;
  setPanelOpen: (side: 'left' | 'right', open: boolean) => void;
  setLeftPanelTab: (tab: 'layers' | 'library' | 'search') => void;
  setModalOpen: (modal: 'export' | 'template' | 'shortcut' | 'mermaid', open: boolean) => void;
}
