# VectorDraft V2 升级刚性设计规范（UPGRADE_V2_SPEC）

> **设计原则**：本文档由顶层架构师冻结，所有执行开发的 Codex 会话必须**严格按本文档落地，严禁擅自更改类型字段名、路由算法、视觉 Token 或新增未约定依赖**。  
> **兼容性红线**：保持 `schemaVersion: 1` 向后兼容，已有 V1 `.vdraft.json` 文档必须 100% 无损打开；所有已有 276 项单元测试必须继续通过并补充 V2 覆盖测试。

---

## 一、 核心数据模型增量契约（`src/core/model/types.ts` & `editorStoreTypes.ts`）

### 1.1 新增 4 类专业示意图元素（均属于可连接图形）
将 `ElementType` 扩展为 11 类：
```ts
export type ElementType =
  | 'rect'
  | 'ellipse'
  | 'diamond'
  | 'cylinder'       // 数据库 / 存储圆柱
  | 'parallelogram'  // 流程图输入/输出框
  | 'document'       // 文档 / 报告产物卡片
  | 'frame'          // 架构模块 / 泳道虚线分组容器
  | 'line'
  | 'arrow'
  | 'freehand'
  | 'text';
```
新增接口（均继承 `BaseElement` 并支持 `label?: ShapeLabel`）：
```ts
export interface CylinderElement extends BaseElement {
  type: 'cylinder';
  label?: ShapeLabel;
}

export interface ParallelogramElement extends BaseElement {
  type: 'parallelogram';
  skewRatio?: number; // 默认 0.16
  label?: ShapeLabel;
}

export interface DocumentElement extends BaseElement {
  type: 'document';
  label?: ShapeLabel;
}

export interface FrameElement extends BaseElement {
  type: 'frame';
  cornerRadius: number;
  label?: ShapeLabel; // 渲染在左上角标题胶囊内
}
```
更新联合类型：
```ts
export type ConnectableShapeElement =
  | RectElement
  | EllipseElement
  | DiamondElement
  | CylinderElement
  | ParallelogramElement
  | DocumentElement
  | FrameElement;
```

### 1.2 柔和阴影、贝塞尔曲线连线与连线中点标签
1. `ElementStyle` 增加可选字段：`shadow?: boolean;`（默认 `false`）。
2. `RouteMode` 扩展为：`export type RouteMode = 'straight' | 'orthogonal' | 'curved';`。
3. `ConnectorElement` 增加可选字段：`label?: ShapeLabel;`（渲染在连线路径几何中点处，带圆角背景胶囊防止线条穿字）。

### 1.3 Store 增量契约（`src/store/editorStoreTypes.ts`）
在 `EditorStoreState` 中严格仅增加以下 3 个状态/动作（不破坏任何原有 58 个成员）：
- `leftPanelTab: 'layers' | 'library';`（默认 `'layers'`）
- `setLeftPanelTab: (tab: 'layers' | 'library') => void;`
- `extendFromAnchor: (sourceId: string, side: AnchorSide) => string | null;`
  - 精确行为：根据 `sourceId`（必须是未锁定的可连接图形）沿 `side` 方向偏移 `140px`（若目标位置与现有元素中心距离 `< 32px` 则向垂直方向错开 `48px`），克隆源图形同类型与同样式创建新节点（坐标规整取整），同时创建一条 `orthogonal` 箭头从 `sourceId[side]` 绑定到 `newId[oppositeSide]`；将两者原子写入历史栈，选中新节点并返回 `newId`。

---

## 二、 核心几何与导出精准规范（防自由发挥）

### 2.1 四种新图形的标准 SVG 几何定义（画布与 `exportSvg.ts` 必须像素一致）
- **`cylinder`（数据库圆柱）**：顶部椭圆半径 `rx = w / 2, ry = Math.min(14, h * 0.18)`。
  - 外轮廓路径：`M x (y+ry) A rx ry 0 0 1 (x+w) (y+ry) L (x+w) (y+h-ry) A rx ry 0 0 1 x (y+h-ry) Z`；
  - 顶部内弧装饰线：`M x (y+ry) A rx ry 0 0 0 (x+w) (y+ry)`（无填充，仅描边）；
  - `label` 垂直居中于 `(y + ry * 1.4)` 至 `(y + h)` 之间。
- **`parallelogram`（平行四边形）**：偏移量 `skew = Math.min(w * (skewRatio ?? 0.16), w * 0.3)`；四顶点：`(x + skew, y)`, `(x + w, y)`, `(x + w - skew, y + h)`, `(x, y + h)`。
- **`document`（文档卡片）**：底部波浪高度 `wave = Math.min(14, h * 0.16)`；
  - 路径：`M x y L (x+w) y L (x+w) (y+h-wave) Q (x+w*0.75) (y+h-wave*2.1) (x+w*0.5) (y+h-wave) Q (x+w*0.25) (y+h+wave*0.2) x (y+h-wave) Z`。
- **`frame`（模块容器）**：圆角矩形（默认 `strokeDash: 'dashed'`, `cornerRadius: 12`, 半透明浅色填充）；顶部左上角 `(x + 12, y - 10)` 渲染圆角标题胶囊（展示 `label?.text || name`），点击容器内部或边框均可选中，且模板中置于组内子元素下方（数组较小索引）。

### 2.2 贝塞尔曲线连线（`routeMode === 'curved'`）与中点标签
- 新增导出纯函数（`src/core/connectors/router.ts`）：
  - `computeConnectorSvgPath(connector: ConnectorElement, elements: CanvasElement[]): { d: string; midpoint: Point }`
  - `straight` / `orthogonal`：复用折点列表生成 `M ... L ...`，`midpoint` 取路径总弧长 50% 处的精确坐标；
  - `curved`：从 `startPoint` 沿 `startBinding.side`（无绑定则按水平/垂直主方向）法线偏移控制距 `offset = Math.max(48, Math.min(180, dist * 0.4))` 得 `cp1`，从 `endPoint` 沿 `endBinding.side` 法线偏移得 `cp2`，输出 `M sx sy C cp1x cp1y cp2x cp2y ex ey`，`midpoint` 取三次贝塞尔 `t = 0.5` 处的精确点 `0.125*P0 + 0.375*P1 + 0.375*P2 + 0.125*P3`。
- 渲染与导出时，若 `connector.label?.text.trim()` 非空，在 `midpoint` 处绘制带 `4px 8px` 内边距的圆角底色矩形（填画布底色）+ 居中文字。

### 2.3 柔和阴影（`style.shadow === true`）
- 画布与 `exportSvg.ts` 均在 `<defs>` 中声明共享轻量滤镜 `<filter id="{prefix}-shadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="#0F172A" flood-opacity="0.12" /></filter>`，当 `element.style.shadow` 为 `true` 时在 `<g>` 上附加 `filter="url(#...)"`。

### 2.4 坐标规整规范
- 新增 `roundCoord(value: number): number => Math.round(value)`（在绘制完成、拖拽结束、缩放结束与 Inspector 展示时对 `x / y / width / height / rotation` 规整至整数，彻底消灭 `85.66919575113805` 长小数）。

---

## 三、 6 套高颜值硬核模板规格（`src/presets/templates.ts`）

`DIAGRAM_TEMPLATES` 升级为 **6 套**结构严谨、元素不重叠、全锚点绑定、全中文高清晰标签的示范模板：
1. **`microservices-arch`**（分类：`系统架构`）—— **云原生微服务架构图**：包含 3 个 `frame` 分层容器（接入网关层 / 核心微服务层 / 数据存储层）、多个带 `shadow: true` 的 `rect` 服务节点、2 个 `cylinder` 数据库（MySQL 主从 / Redis 集群），以及带 `HTTPS` / `gRPC` / `SQL` / `Cache` 中点标签的 `orthogonal` 与 `curved` 箭头。
2. **`transformer-arch`**（分类：`科研学术`）—— **Transformer 核心结构原理图**：包含 `frame` 编码器块（Encoder Block × N）、输入嵌入与位置编码、多头注意力（Multi-Head Attention）、Add & Norm、前馈网络（FFN），并用 **`curved` 曲线箭头**优雅表现残差跳跃连接（`Residual`）。
3. **`algorithm-flow`**（分类：`算法流程`）—— **算法执行流程图**：包含 `ellipse` 起止节点、`parallelogram` 输入/输出节点、`rect` 计算步骤、`diamond` 条件判断、`document` 评估报告，以及带 `Yes` / `No` / `迭代收敛` 标签的正交箭头。
4. **`experiment-pipeline`**（分类：`科研学术`）—— **实验数据处理与评估管线**：`cylinder` 原始数据集 → 清洗归一化 → 特征提取 → 模型对比评估 → `document` 实验报告，展示整齐水平等距分布与科研高对比配色。
5. **`order-state-machine`**（分类：`工程建模`）—— **订单支付状态流转图**：待支付 → 支付中 → 已完成 / 已取消 / 已退款，使用圆角状态节点与带事件名标签（`发起支付` / `回调成功` / `超时关闭` / `申请退款`）的 `curved` 曲线双向箭头。
6. **`course-er-diagram`**（分类：`工程建模`）—— **教务选课系统 E-R 关系图**：学生 / 课程 / 教师实体矩形、`diamond` 选修与授课关系节点、`cylinder` 成绩归档库，配 `1:N` / `M:N` 关系标签连线。

---

## 四、 UI 交互升级与 6 项缺陷精确修复清单

### 4.1 画布新增交互组件（`src/components/Canvas/`）
1. **`EmptyCanvasWelcome.tsx`**：仅当 `document.elements.length === 0` 时居中浮现的克制引导卡片（`pointer-events-none` 外层 + `pointer-events-auto` 卡片体，不阻挡用户直接在画布其他区域起笔）；展示项目副标题、3 个一键载入热门模板按钮（微服务架构 / Transformer 原理图 / 算法流程图）与快捷键提示。
2. **`FloatingActionBar.tsx`**：当 `selectedIds.length >= 1` 且处于 `idle` 状态（非拖拽/缩放/旋转/编辑文字）且选中元素含未锁定项时，在选区联合外接盒上方 `14px` 处（自动防顶边/左右溢出）渲染胶囊式快捷工具条：
   - 4 个学术配色快选色点（直接应用 `stroke / fill / label.color`）
   - 柔和投影开关（`style.shadow`）
   - 复刻（`duplicateSelection`）
   - 置于顶层（`reorderElement(..., 'front')`）
   - 成组/解组（满足条件时显示）
   - 删除（`deleteElements`）
3. **`CanvasMiniMap.tsx`**：右下角状态栏正上方可折叠的 `164 × 104 px` 迷你小地图（默认展开，支持收起为小按钮），渲染所有可见元素简化图形与蓝色当前视口框，支持点击或拖拽小地图平移主画布。
4. **锚点一键 `+` 延伸节点（`SelectionOverlay.tsx`）**：单选未锁定可连接图形时，在其外接盒四边外侧 `18px` 处呈现 4 个柔和圆点 `+` 按钮（悬停高亮为主色），点击调用 `extendFromAnchor(id, side)` 一键生成下一个相连节点。

### 4.2 左侧双 Tab 工作栏（`src/components/LayerPanel/`）
- 顶部增加分段切换器：**`组件库`** | **`图层 (N)`**（绑定 `store.leftPanelTab`）。
- 新增 **`ComponentLibrary.tsx`**：分 4 组展示可点击插入或拖入画布的构件（基础图形 / 流程图节点 / 架构与数据 / 连线预设），带微型 SVG 示意图预览：
  - 点击构件：插入至当前视口中心（连续点击微偏移 `+20px` 防重叠）并选中；
  - 拖拽构件（`dataTransfer` MIME: `application/x-vectordraft-stencil`）：拖至画布释放时在精确指针世界坐标创建元素！

### 4.3 6 项实测缺陷精确修复（100% 强制落地）
1. **`ExportModal.tsx` 修复 PNG 切换与暗色预览**：
   - 将 `OptionField` 改为标准 `<button type="button" role="radio" aria-checked={...} onClick={() => onChange(option.value)}>`（彻底消除 `sr-only` radio 在部分场景下点击切换失效的问题）；
   - 导出尺寸统一整数显示 `Math.round(n)`；
   - 增加可编辑**导出文件名输入框**；
   - 透明预览区统一使用浅中性棋盘格底纹（`#F1F5F9` / `#FFFFFF`），确保暗色模式下深色文字/线条清晰可读。
2. **`LayerRow.tsx` 修复组内子元素单选**：
   - 行点击改为 `store().selectElementWithGroup(id, { additive: event.shiftKey, bypassGroup: true })`；点击分组头仍选中整组。
3. **`InlineTextEditor.tsx` 修复 `Enter` 提交与连线标签编辑**：
   - 支持双击 `line / arrow` 在中点处打开行内编辑修改 `connector.label`；
   - 对图形标签与连线标签：`Enter` 直接提交，`Shift+Enter` 换行；对独立 `text` 元素：`Ctrl/Cmd+Enter` 或失焦提交、`Enter` 换行、`Esc` 提交退出；
   - 修改图形内置标签后，若原 `element.name` 等于旧标签文本或默认前缀名，则自动同步更新图层名 `element.name`！
4. **坐标规整（`usePointerController.ts` & `ElementProperties.tsx`）**：
   - 绘制、拖拽、缩放落库时对坐标和尺寸做整数取整，消灭长小数。
5. **`TemplateModal.tsx` 分类筛选与按钮对齐**：
   - 卡片容器采用 `flex flex-col`，底部按钮加 `mt-auto` 严格底对齐；
   - 顶部增加分类筛选胶囊（`全部 / 系统架构 / 科研学术 / 算法流程 / 工程建模`）；
   - 当前画布非空时展示温和提示条「载入模板将替换当前画布，可通过撤销恢复」（并确保 `loadDocument` 后历史可追踪或给出清晰提示）。
6. **`TopToolbar.tsx` 与 `CanvasStatusBar.tsx` 视觉细节**：
   - 放宽顶部文档标题输入框宽度（`w-44 lg:w-56`），避免 `Web 三层系统架构图` 被过早截断；
   - 修复右侧「网格大小」`<select>` 的垂直居中对齐；
   - `CanvasStatusBar` 在指针离开画布且单选元素时，显示选中元素的整数 `X · Y · W×H`，不再只显示 `X — · Y —`。

---

## 五、 V2 并发执行波次（3 波次，严格文件隔离）

| 波次 | 任务 ID | 独占写权限白名单 | 验收门禁 |
| --- | --- | --- | --- |
| **Wave V2-1**（串行内核） | `Task-V2-Core` | `src/core/model/*`, `src/core/geometry/*`, `src/core/snap/*`, `src/core/connectors/*`, `src/core/io/*`, `src/presets/*`, `src/store/*`, `src/__tests__/*` | `pnpm typecheck && pnpm lint && pnpm test` |
| **Wave V2-2**（3 路并发 UI） | `Task-V2-Canvas` | `src/components/Canvas/**`, `src/hooks/usePointerController.ts` | `pnpm typecheck && pnpm exec eslint src/components/Canvas src/hooks/usePointerController.ts` |
| **Wave V2-2**（3 路并发 UI） | `Task-V2-Panels` | `src/components/Toolbar/**`, `src/components/LayerPanel/**`, `src/components/Inspector/**`, `src/hooks/useKeyboardShortcuts.ts` | `pnpm typecheck && pnpm exec eslint src/components/Toolbar src/components/LayerPanel src/components/Inspector src/hooks/useKeyboardShortcuts.ts` |
| **Wave V2-2**（3 路并发 UI） | `Task-V2-Overlays` | `src/components/Overlays/**` | `pnpm typecheck && pnpm exec eslint src/components/Overlays` |
| **Wave V2-3**（总装与 E2E） | `Task-V2-QA` | `src/App.tsx`, `src/index.css`, `scripts/acceptance.cjs`, `README.md`, `docs/DEVELOPMENT.md`, `docs/AI_COLLABORATION.md` | `pnpm typecheck && pnpm lint && pnpm test && pnpm build` + Chromium E2E |
