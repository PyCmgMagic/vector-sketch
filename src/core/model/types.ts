export type ElementType =
  | 'rect'
  | 'ellipse'
  | 'diamond'
  | 'cylinder'
  | 'parallelogram'
  | 'document'
  | 'frame'
  | 'line'
  | 'arrow'
  | 'freehand'
  | 'text'
  | 'image';

export type ToolType = 'select' | 'hand' | Exclude<ElementType, 'image'>;
export type StrokeDash = 'solid' | 'dashed' | 'dotted';
export type AnchorSide = 'top' | 'right' | 'bottom' | 'left';
export type RouteMode = 'straight' | 'orthogonal' | 'curved';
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
  shadow?: boolean;
}

export interface BaseElement {
  id: string;
  type: ElementType;
  name: string;
  groupId: string | null;
  frameId?: string | null;  // 单层容器成员关系；缺省不属于容器，Frame 自身不可嵌套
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
  padding?: number;         // 缺省 12，节点文字内边距
  maxWidth?: number;        // 连线标签的文本最大宽度，缺省 240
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

export interface CylinderElement extends BaseElement {
  type: 'cylinder';
  label?: ShapeLabel;
}

export interface ParallelogramElement extends BaseElement {
  type: 'parallelogram';
  skewRatio?: number;
  label?: ShapeLabel;
}

export interface DocumentElement extends BaseElement {
  type: 'document';
  label?: ShapeLabel;
}

export interface FrameElement extends BaseElement {
  type: 'frame';
  cornerRadius: number;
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
  label?: ShapeLabel;
  labelOffset?: Point;      // 相对于自动标签中心的世界坐标偏移
}

export interface FreehandElement extends BaseElement {
  type: 'freehand';
  points: Point[];          // 相对于 (x, y) 的局部坐标点列
}

export interface ImageElement extends BaseElement {
  type: 'image';
  src: string;
  originalWidth?: number;
  originalHeight?: number;
  aspectLocked?: boolean;   // 缺省 true，旧文件继续按当前比例调整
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

export type ConnectableShapeElement =
  | RectElement
  | EllipseElement
  | DiamondElement
  | CylinderElement
  | ParallelogramElement
  | DocumentElement
  | FrameElement;

export type CanvasElement =
  | ConnectableShapeElement
  | ConnectorElement
  | FreehandElement
  | TextElement
  | ImageElement;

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
  colorMode?: 'color' | 'grayscale';
  format: 'svg' | 'png';
  scope: 'all' | 'selection';
  background: 'transparent' | 'white' | 'canvas';
  scale: 1 | 2 | 3;
  padding: number;
  targetWidth?: number;     // 指定输出像素宽度；缺省沿用自然尺寸与倍率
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
