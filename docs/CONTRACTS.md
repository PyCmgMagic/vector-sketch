# VectorDraft 冻结接口与数据契约（CONTRACTS）

## 2026-12-02 容器、标签与出图契约

以下扩展由主会话协调实现，不改变 `schemaVersion: 1`；缺省字段继续按旧文件语义处理。

- `BaseElement.frameId?: string | null`：单层成员引用，仅非 Frame 对象可指向文档内存在的 Frame。校验拒绝悬空、自指和嵌套关系。`core/frames/membership.ts` 统一处理成员展开、平移与绘制顺序；边框保持在成员下方。
- Frame 平移携带未锁定成员，显式同时更新的成员不重复平移。`updateElements(..., { carryFrameMembers: false })` 用于边框尺寸／旋转和已经计算整个选区的变换；默认启用纯平移携带。删除 Frame 只释放引用。显隐、锁定和裁剪不由父级继承。
- 复制、组件保存、选区导出通过 `expandFrameSelection` 扩展成员；插入片段重映射 `frameId`，只复制成员时移除片段外的容器引用。导出只绘制可见元素，继续使用完整文档计算走线。
- `ConnectorElement.labelOffset?: Point`：相对稳定自动排版基准的世界坐标偏移，两个分量均为有限数。`computeConnectorLabelBase` 返回基准；`computeConnectorSvgPath().midpoint` 返回最终标签中心，调用方不得再次叠加偏移。手调不修改路径、绑定或端点；整体缩放／旋转通过 `transformLabelOffset` 变换偏移向量。
- `ExportOptions.targetWidth?: number`：指定输出像素宽度，整数 1–8192，高度按裁剪后比例计算；目标尺寸最长边不超过 8192 px，总像素不超过 32,000,000。原始 PNG 按 1×／2×／3× 计算并受同样上限约束；指定宽度不再叠加倍率。尺寸计算集中于 `core/io/exportDimensions.ts`。
- 导出设置保存为 `vectordraft:export-settings:v1`，只包含格式、背景、边距、倍率与目标宽度；不保存文件名、选区或文档数据。读取损坏设置回退默认值，存储不可用不会阻止下载。

## 2026-12-02 编辑增强契约

本轮由主会话统一协调以下兼容扩展，旧版类型示意作为历史记录保留；完整类型以 `src/core/model/types.ts` 为准。

- `ShapeLabel.padding?: number`：有限非负数，缺省 12。图形文字依据内部可用区域换行；连线标签 `maxWidth?: number` 为有限正数，缺省 240。
- `ImageElement.originalWidth? / originalHeight?`：原始像素尺寸，均为有限正数；`aspectLocked?: boolean` 缺省 `true`。旧文件无原始尺寸时按当前比例锁定。
- 文字排版集中在 `src/core/text/layout.ts`，编辑态、画布及导出调用同一规则；图形适应文字通过既有 `updateElements` 保持一次撤销。
- 多选整体变换只提供等比缩放和旋转，以保持当前模型可准确表示的几何。手势开始时冻结原始几何，每帧从原始状态计算；一整个手势提交一次历史。锁定、隐藏对象不变，绑定连线通过既有统一同步更新。
- 剪贴板与个人组件共用版本化 `vectordraft-fragment`；插入必须校验、重映射元素/组 ID，并断开片段之外的锚点引用。实例为独立可编辑对象，不引入母组件联动语义。
- 文档校验仍严格验证已知字段，额外 JSON 数据递归安全复制并保留，不参与编辑行为；未知非 JSON 值、访问器、循环引用及过深对象被拒绝。正常打开、编辑和保存使用相同校验结果，不再返回未经校验的原始对象。

这些接口改动不更改 `schemaVersion: 1`，未提供新可选字段的文件继续可用。

> **权威性说明**：本文档是所有并发开发会话必须严格遵守的**接口宪法**。  
> 在 Wave 0 落地 `src/core/model/types.ts` 与 `src/store/editorStoreTypes.ts` 后，**任何并发会话不得擅自修改、重命名或删除本文档中已冻结的类型字段与导出函数签名**。若确需变更契约，必须停止并发并由架构师统一升级本文档后再同步。

---

## 一、 核心数据模型契约（`src/core/model/types.ts`）

```ts
export type ElementType =
  | 'rect'
  | 'ellipse'
  | 'diamond'
  | 'line'
  | 'arrow'
  | 'freehand'
  | 'text';

export type ToolType = 'select' | 'hand' | ElementType;
export type StrokeDash = 'solid' | 'dashed' | 'dotted';
export type AnchorSide = 'top' | 'right' | 'bottom' | 'left';
export type RouteMode = 'straight' | 'orthogonal';
export type ArrowHead = 'none' | 'arrow' | 'dot';
export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export type AlignDirection = 'left' | 'center-h' | 'right' | 'top' | 'center-v' | 'bottom';
export type DistributeAxis = 'horizontal' | 'vertical';
export type ZOrderAction = 'front' | 'forward' | 'backward' | 'back';
export type FontFamilyKey = 'sans' | 'serif' | 'mono';

export interface Point {
  x: number;
  y: number;
}

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ViewportState {
  panX: number;
  panY: number;
  zoom: number; // 范围 [0.1, 5.0]
}

export interface ElementStyle {
  stroke: string;
  fill: string;             // 'none' 表示无填充
  strokeWidth: number;      // 1 ~ 16
  strokeDash: StrokeDash;
  opacity: number;          // 0 ~ 1
}

export interface BaseElement {
  id: string;
  type: ElementType;
  name: string;
  groupId: string | null;
  x: number;                // 世界坐标外接盒左上角 X
  y: number;                // 世界坐标外接盒左上角 Y
  width: number;
  height: number;
  rotation: number;         // 顺时针旋转角度（度），绕外接盒中心旋转
  visible: boolean;
  locked: boolean;
  style: ElementStyle;
}

export interface ShapeLabel {
  text: string;
  fontFamily: FontFamilyKey;
  fontSize: number;
  color: string;
}

export interface RectElement extends BaseElement {
  type: 'rect';
  cornerRadius: number;
  label?: ShapeLabel;
}

export interface EllipseElement extends BaseElement {
  type: 'ellipse';
  label?: ShapeLabel;
}

export interface DiamondElement extends BaseElement {
  type: 'diamond';
  label?: ShapeLabel;
}

export interface AnchorBinding {
  elementId: string;
  side: AnchorSide;
}

export interface ConnectorElement extends BaseElement {
  type: 'line' | 'arrow';
  startPoint: Point;
  endPoint: Point;
  startBinding: AnchorBinding | null;
  endBinding: AnchorBinding | null;
  startHead: ArrowHead;
  endHead: ArrowHead;
  routeMode: RouteMode;
}

export interface FreehandElement extends BaseElement {
  type: 'freehand';
  points: Point[];          // 相对于 (x, y) 的局部坐标点列
}

export interface TextElement extends BaseElement {
  type: 'text';
  text: string;
  fontFamily: FontFamilyKey;
  fontSize: number;
  fontWeight: 'normal' | 'bold';
  textAlign: 'left' | 'center' | 'right';
  color: string;
}

export type CanvasElement =
  | RectElement
  | EllipseElement
  | DiamondElement
  | ConnectorElement
  | FreehandElement
  | TextElement;

export type ConnectableShapeElement = RectElement | EllipseElement | DiamondElement;

export interface ElementGroup {
  id: string;
  name: string;
  collapsed: boolean;
}

export interface CanvasSettings {
  background: string;
  theme: 'light' | 'dark';
  gridEnabled: boolean;
  gridSize: number;         // 默认 20
  snapEnabled: boolean;
}

export interface DocumentSchema {
  schemaVersion: 1;
  name: string;
  updatedAt: string;
  canvas: CanvasSettings;
  elements: CanvasElement[]; // 数组顺序即 Z-index（索引越大越靠上）
  groups: Record<string, ElementGroup>;
}

export interface DocumentSnapshot {
  elements: CanvasElement[];
  groups: Record<string, ElementGroup>;
}

export interface HistoryState {
  past: DocumentSnapshot[];
  future: DocumentSnapshot[];
  pendingSnapshot: DocumentSnapshot | null;
  maxDepth: number;
}

export interface SnapGuide {
  orientation: 'vertical' | 'horizontal';
  position: number;
  start: number;
  end: number;
}

export interface SnapResult {
  dx: number;
  dy: number;
  guides: SnapGuide[];
}

export interface AnchorPoint {
  elementId: string;
  side: AnchorSide;
  x: number;
  y: number;
}

export interface ExportOptions {
  format: 'svg' | 'png';
  scope: 'all' | 'selection';
  background: 'transparent' | 'white' | 'canvas';
  scale: 1 | 2 | 3;
  padding: number;
}

export interface ContextMenuState {
  screenX: number;
  screenY: number;
  worldPoint: Point;
  targetElementId: string | null;
}

export interface ToastMessage {
  id: string;
  type: 'info' | 'success' | 'error';
  message: string;
}

export interface ColorPalette {
  id: string;
  name: string;
  description: string;
  swatches: Array<{
    name: string;
    stroke: string;
    fill: string;
    textColor: string;
  }>;
}

export interface DiagramTemplate {
  id: string;
  name: string;
  category: string;
  description: string;
  document: DocumentSchema;
}
```

---

## 二、 核心纯引擎函数签名契约（`src/core/*`）

### 2.1 Model 与校验（`src/core/model/`）
- `factory.ts`
  - `createId(prefix?: string): string`
  - `createDefaultStyle(overrides?: Partial<ElementStyle>): ElementStyle`
  - `createDefaultDocument(name?: string): DocumentSchema`
  - `createElement(type: ElementType, partial: Partial<CanvasElement> & { x: number; y: number }): CanvasElement`
  - `cloneElementsWithOffset(elements: CanvasElement[], groups: Record<string, ElementGroup>, offset?: Point): { elements: CanvasElement[]; groups: Record<string, ElementGroup> }`（自动重映射 ID、组 ID 与内部锚点绑定）
- `validator.ts`
  - `export type ValidationResult<T> = { ok: true; data: T } | { ok: false; error: string };`
  - `validateDocument(raw: unknown): ValidationResult<DocumentSchema>`

### 2.2 Geometry 引擎（`src/core/geometry/`）
- `bounds.ts`
  - `screenToWorld(point: Point, viewport: ViewportState): Point`
  - `worldToScreen(point: Point, viewport: ViewportState): Point`
  - `rotatePoint(point: Point, center: Point, angleDeg: number): Point`
  - `getElementCenter(el: Bounds): Point`
  - `getElementAABB(el: CanvasElement): Bounds`（考虑旋转后的轴对齐外接盒，用于吸附、框选、导出裁剪）
  - `getUnionBounds(elements: CanvasElement[]): Bounds | null`
  - `boundsIntersect(a: Bounds, b: Bounds): boolean`
  - `normalizeRectBounds(start: Point, end: Point, options?: { keepSquare?: boolean; fromCenter?: boolean }): Bounds`
- `transform.ts`
  - `computeResizedElement(origin: Bounds & { rotation: number }, handle: ResizeHandle, worldDelta: Point, options?: { keepAspect?: boolean; minSize?: number }): Bounds`
  - `computeRotationAngle(center: Point, pointerWorld: Point, options?: { snapDeg?: number }): number`
  - `scaleFreehandPoints(points: Point[], oldWidth: number, oldHeight: number, newWidth: number, newHeight: number): Point[]`
- `path.ts`
  - `simplifyPointsRDP(points: Point[], epsilon?: number): Point[]`
  - `pointsToSmoothSvgPath(points: Point[]): string`
  - `normalizeFreehandPoints(worldPoints: Point[]): { x: number; y: number; width: number; height: number; points: Point[] }`

### 2.3 Snap 与对齐分布引擎（`src/core/snap/`）
- `snapEngine.ts`
  - `snapToGrid(value: number, gridSize: number): number`
  - `computeDragSnap(movingBounds: Bounds, rawDelta: Point, otherElements: CanvasElement[], options: { gridEnabled: boolean; gridSize: number; snapEnabled: boolean; zoom: number }): SnapResult`
- `alignDistribute.ts`
  - `alignElements(elements: CanvasElement[], selectedIds: string[], direction: AlignDirection): CanvasElement[]`
  - `distributeElements(elements: CanvasElement[], selectedIds: string[], axis: DistributeAxis): CanvasElement[]`

### 2.4 Connectors 锚点与折线路由引擎（`src/core/connectors/`）
- `anchors.ts`
  - `isConnectableShape(el: CanvasElement): el is ConnectableShapeElement`
  - `getShapeAnchors(shape: ConnectableShapeElement): AnchorPoint[]`
  - `getAnchorWorldPoint(shape: ConnectableShapeElement, side: AnchorSide): Point`
  - `findNearestAnchor(point: Point, elements: CanvasElement[], threshold: number, excludeIds?: string[]): AnchorPoint | null`
- `router.ts`
  - `computeConnectorPathPoints(connector: ConnectorElement, elements: CanvasElement[]): Point[]`（直线返回 2 点，正交折线返回 4～6 个正交折点）
  - `pointsToPolylineSvgPath(points: Point[]): string`
  - `computeConnectorBounds(points: Point[]): Bounds`
  - `syncBoundConnectors(elements: CanvasElement[], changedIds?: Set<string>): CanvasElement[]`（同步已绑定节点坐标变化，并自动解绑已不存在的目标节点）

### 2.5 History 历史与事务引擎（`src/core/history/historyStack.ts`）
- `cloneSnapshot(snapshot: DocumentSnapshot): DocumentSnapshot`
- `createHistoryState(maxDepth?: number): HistoryState`
- `pushHistory(history: HistoryState, previous: DocumentSnapshot): HistoryState`
- `beginHistoryTransaction(history: HistoryState, snapshot: DocumentSnapshot): HistoryState`
- `commitHistoryTransaction(history: HistoryState, current: DocumentSnapshot): HistoryState`
- `cancelHistoryTransaction(history: HistoryState): { history: HistoryState; restoreSnapshot: DocumentSnapshot | null }`
- `undoHistory(history: HistoryState, current: DocumentSnapshot): { history: HistoryState; snapshot: DocumentSnapshot | null }`
- `redoHistory(history: HistoryState, current: DocumentSnapshot): { history: HistoryState; snapshot: DocumentSnapshot | null }`

### 2.6 IO 持久化与导出引擎（`src/core/io/`）
- `serializer.ts`
  - `serializeDocument(doc: DocumentSchema): string`
  - `deserializeDocument(jsonText: string): ValidationResult<DocumentSchema>`
  - `saveDraftToStorage(doc: DocumentSchema): DraftSaveStatus`，返回 `saved`、`tab-only`、`shared-only` 或 `failed`。
  - `loadDraftFromStorage(): DocumentSchema | null`
  - `clearDraftFromStorage(): void`
  - `triggerFileDownload(blobOrText: Blob | string, filename: string, mimeType?: string): void`
- `exportSvg.ts`
  - `FONT_FAMILY_STACKS: Record<FontFamilyKey, string>`
  - `generateCleanSvg(doc: DocumentSchema, selectedIds: string[], options: Omit<ExportOptions, 'format' | 'scale'>): string`
- `exportPng.ts`
  - `svgStringToPngBlob(svgString: string, scale: 1 | 2 | 3): Promise<Blob>`
  - `exportDocumentToPng(doc: DocumentSchema, selectedIds: string[], options: ExportOptions): Promise<Blob>`
  - `copySvgToClipboard(svgString: string): Promise<void>`
  - `copyPngToClipboard(pngBlob: Blob): Promise<void>`

---

## 三、 Zustand Store 契约（`src/store/editorStoreTypes.ts`）

```ts
export interface EditorStoreState {
  // 文档与历史
  document: DocumentSchema;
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
  activeGuides: SnapGuide[];
  hoveredAnchor: AnchorPoint | null;
  contextMenu: ContextMenuState | null;
  toasts: ToastMessage[];

  // 弹窗与面板折叠态
  leftPanelOpen: boolean;
  rightPanelOpen: boolean;
  exportModalOpen: boolean;
  templateModalOpen: boolean;
  shortcutModalOpen: boolean;

  // 文档级 Actions
  newDocument: () => void;
  loadDocument: (doc: DocumentSchema, options?: { silent?: boolean }) => void;
  renameDocument: (name: string) => void;
  updateCanvasSettings: (patch: Partial<CanvasSettings>) => void;

  // 元素 CRUD Actions
  addElement: (el: CanvasElement, options?: { select?: boolean; recordHistory?: boolean }) => void;
  updateElements: (
    ids: string[],
    updater: (el: CanvasElement) => CanvasElement,
    options?: { recordHistory?: boolean }
  ) => void;
  deleteElements: (ids?: string[]) => void;
  copySelection: () => void;
  pasteClipboard: () => void;
  duplicateSelection: () => void;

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
  zoomToFit: (viewportWidth: number, viewportHeight: number) => void;
  setEditingElementId: (id: string | null) => void;

  // 瞬时 UI Actions
  setActiveGuides: (guides: SnapGuide[]) => void;
  setHoveredAnchor: (anchor: AnchorPoint | null) => void;
  setContextMenu: (menu: ContextMenuState | null) => void;
  pushToast: (type: ToastMessage['type'], message: string) => void;
  dismissToast: (id: string) => void;
  setPanelOpen: (side: 'left' | 'right', open: boolean) => void;
  setModalOpen: (modal: 'export' | 'template' | 'shortcut', open: boolean) => void;
}
```
