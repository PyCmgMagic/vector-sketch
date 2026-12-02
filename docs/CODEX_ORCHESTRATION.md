# VectorDraft 多会话并发开发与 Codex 指挥蓝图

> **指挥角色**：顶层架构师（负责任务拆解、契约冻结、波次调度、结果审查、合并集成与质量门禁）  
> **执行模型**：Codex（目标模型：`6.2astra`，实际执行前先校验本地 Codex CLI 支持的精确模型标识与并发参数）  
> **工作目录**：`d:\综测\大三\码力协同\赛道一-原创绘图工具`  
> **并发铁律**：同一波次（Wave）内并发运行的 Codex 会话拥有**100% 互不重叠的文件写权限白名单**，并统一只读遵循 [DESIGN.md](./DESIGN.md) 与 [CONTRACTS.md](./CONTRACTS.md)。

---

## 一、 并发执行 DAG 拓扑（5 个波次，最多 4 路并发）

```mermaid
flowchart TD
    W0["Wave 0 (单会话基座): Task-00 工程脚手架 + 冻结契约 types.ts / editorStoreTypes.ts"]

    subgraph W1["Wave 1 (4 路全并发 · 零文件重叠)"]
        T1A["Task-1A: Model + Validator + History + 单测"]
        T1B["Task-1B: Geometry 旋转缩放与路径平滑 + 单测"]
        T1C["Task-1C: Snap 吸附对齐 + Connectors 锚点路由 + 单测"]
        T1D["Task-1D: IO 序列化导出 + 配色与 3 套模板 + 单测"]
    end

    W2["Wave 2 (单会话核心集成): Task-20 Zustand Store 实现 + store.test.ts"]

    subgraph W3["Wave 3 (3 路全并发 · 组件目录隔离)"]
        T3A["Task-3A: Canvas SVG 视口 + 渲染器 + 变换覆盖层 + Pointer 状态机"]
        T3B["Task-3B: Toolbar + LayerPanel + Inspector + 快捷键 Hook"]
        T3C["Task-3C: Overlays (导出弹窗 / 模板弹窗 / 右键菜单 / 快捷键面板 / Toast)"]
    end

    W4["Wave 4 (单会话总装与交付): Task-40 App 装配 + 联调修复 + 全量门禁 + 参赛文档"]

    W0 --> T1A & T1B & T1C & T1D
    T1A & T1B & T1C & T1D --> W2
    W2 --> T3A & T3B & T3C
    T3A & T3B & T3C --> W4
```

---

## 二、 并发防冲突与质量治理协议

1. **严格文件写锁（Write-Scope Allowlist）**：每个 Codex 会话只允许新建或修改其任务卡列出的路径；禁止修改 `package.json`、`tsconfig.json`、`src/core/model/types.ts`、`src/store/editorStoreTypes.ts` 等共享基座文件（除非是 Wave 0 或 Wave 4 显式授权）。
2. **波次门禁（Wave Gate）**：
   - 每个并发会话结束前必须自跑其对应单测与类型检查；
   - 架构师在每个 Wave 全部会话完成后统一运行 `pnpm typecheck && pnpm test`，确认零类型错误、零回归、零越界改动后，**按功能域提交规范 Git Commit**，再放行下一 Wave。
3. **代码隔离方式**：
   - 方案 A（轻量推荐）：在同仓库内严格按文件写白名单并发执行（Wave 1 与 Wave 3 的写路径 100% 互斥，无需反复 merge）；
   - 方案 B（强隔离可选）：如涉及同时修改配置文件或需要按分支留痕，可为每个并发任务开独立 `git worktree`，完成后由架构师逐个 fast-forward/merge 并清理 worktree。

---

## 三、 分波次任务卡与 Codex 派发规范

### Wave 0 · 串行基座（1 个会话）

#### `Task-00`: 工程脚手架与冻结契约落地
- **写权限白名单**：
  - `package.json`, `pnpm-lock.yaml`, `index.html`, `vite.config.ts`, `vitest.config.ts`, `tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json`, `eslint.config.js`, `.gitignore`
  - `src/main.tsx`, `src/index.css`, `src/App.tsx`（占位骨架）
  - `src/core/model/types.ts`（严格照 [CONTRACTS.md](./CONTRACTS.md) 落地）
  - `src/store/editorStoreTypes.ts`（严格照 [CONTRACTS.md](./CONTRACTS.md) 落地）
- **核心任务**：
  1. 在 `赛道一-原创绘图工具/` 初始化 Vite + React 19 + TypeScript (`strict: true`) + Tailwind CSS v4 + Zustand + Lucide React + Vitest + ESLint；
  2. 原样落地冻结契约 `src/core/model/types.ts` 与 `src/store/editorStoreTypes.ts`；
  3. 配置 `src/index.css`（Tailwind v4 + 亮暗主题 CSS 变量 + 禁用画布区域文本误选工具类）。
- **验收门禁**：`pnpm typecheck && pnpm lint && pnpm build` 全绿。
- **建议 Commit**：`chore(init): scaffold Vite + React 19 + TS + Tailwind v4 workspace and freeze core contracts`

---

### Wave 1 · 纯引擎 4 路并发（同时启动 4 个 Codex 会话）

> 所有 Wave 1 会话只读 `docs/DESIGN.md`、`docs/CONTRACTS.md`、`src/core/model/types.ts`，互相零依赖。

#### `Task-1A`: Model 工厂、Schema 校验与 History 事务引擎
- **写权限白名单**：
  - `src/core/model/factory.ts`
  - `src/core/model/validator.ts`
  - `src/core/history/historyStack.ts`
  - `src/__tests__/model.test.ts`
  - `src/__tests__/history.test.ts`
- **实现要点**：
  - `cloneElementsWithOffset` 必须重映射所有新元素 ID、分组 ID，并保持选区内部连线绑定的 `elementId` 指向克隆后的新元素，外部绑定置 `null`；
  - `validateDocument` 对非对象、错误 `schemaVersion`、缺失必需字段、非法元素类型返回明确中文错误信息；
  - `historyStack.ts` 实现 `maxDepth = 100` 裁剪、深拷贝隔离、事务合并（若 `commit` 与 `pending` 实质无变更则不入栈）。
- **验收门禁**：`pnpm typecheck && pnpm vitest run src/__tests__/model.test.ts src/__tests__/history.test.ts`

#### `Task-1B`: Geometry 坐标变换、旋转 8 手柄缩放与路径平滑引擎
- **写权限白名单**：
  - `src/core/geometry/bounds.ts`
  - `src/core/geometry/transform.ts`
  - `src/core/geometry/path.ts`
  - `src/__tests__/geometry.test.ts`
- **实现要点**：
  - `computeResizedElement` 必须基于局部逆旋转坐标系锁死对角固定锚点，保证旋转 `30° / 45° / 135°` 后拖拽任意 8 手柄对角不动；
  - 支持 `keepAspect` 等比缩放与 `minSize = 12` 下限；
  - `simplifyPointsRDP` + `pointsToSmoothSvgPath` 输出合法、平滑的二次贝塞尔 SVG `d` 字符串。
- **验收门禁**：`pnpm typecheck && pnpm vitest run src/__tests__/geometry.test.ts`

#### `Task-1C`: Snap 智能吸附对齐与 Connectors 锚点正交路由引擎
- **写权限白名单**：
  - `src/core/snap/snapEngine.ts`
  - `src/core/snap/alignDistribute.ts`
  - `src/core/connectors/anchors.ts`
  - `src/core/connectors/router.ts`
  - `src/__tests__/snap.test.ts`
  - `src/__tests__/connectors.test.ts`
- **实现要点**：
  - 网格吸附 + 6 特征线智能对齐（阈值 `6 / zoom`），输出带跨度端点的 `SnapGuide[]`；
  - 6 向对齐 + ≥3 元素等距分布（不破坏元素原有宽高与旋转）；
  - 4 锚点随旋转角实时计算；`orthogonal` 路由沿法线延伸 `24px` 生成干净正交折线；`syncBoundConnectors` 同步更新移动节点并安全解绑已删除节点。
- **验收门禁**：`pnpm typecheck && pnpm vitest run src/__tests__/snap.test.ts src/__tests__/connectors.test.ts`

#### `Task-1D`: IO 持久化、纯净 SVG / 高清 PNG 导出与学术配色/模板库
- **写权限白名单**：
  - `src/core/io/serializer.ts`
  - `src/core/io/exportSvg.ts`
  - `src/core/io/exportPng.ts`
  - `src/presets/palettes.ts`
  - `src/presets/templates.ts`
  - `src/__tests__/io.test.ts`
- **实现要点**：
  - `exportSvg.ts` 按颜色哈希去重生成 `<defs><marker>`，多行文本拆分 `<tspan>`，不输出任何编辑辅助线，正确渲染矩形圆角、椭圆、菱形、自由画笔、直线/正交箭头与图形内置 `label`；
  - `exportPng.ts` 支持 `1x / 2x / 3x` 渲染、最大边长 `8192px` 保护及剪贴板写入；
  - `palettes.ts` 完整落地 4 套学术/技术配色；`templates.ts` 完整落地 3 套结构工整、坐标精准、带真实锚点绑定与分组的示意图模板。
- **验收门禁**：`pnpm typecheck && pnpm vitest run src/__tests__/io.test.ts`

---

### Wave 2 · 状态中心串行集成（1 个会话）

#### `Task-20`: Zustand Store 实现与核心集成测试
- **写权限白名单**：
  - `src/store/useEditorStore.ts`
  - `src/__tests__/store.test.ts`
- **实现要点**：
  - 严格实现 `EditorStoreState` 全部状态与 Actions，串联 Wave 1 全部纯引擎模块；
  - 任何元素移动、缩放、旋转、对齐、分布、删除操作后自动触发 `syncBoundConnectors`；
  - 订阅变更实现 `500ms` 防抖自动写入 `localStorage` 草稿，启动时自动恢复草稿；
  - `selectElementWithGroup` 默认连选同组全部元素，`bypassGroup: true` 时穿透单选子元素。
- **验收门禁**：`pnpm typecheck && pnpm test`（Wave 1 + Wave 2 全量单测全绿）。

---

### Wave 3 · 视图与交互 3 路并发（同时启动 3 个 Codex 会话）

> 所有 Wave 3 会话基于已经验证通过的 `src/core/*` 与 `src/store/useEditorStore.ts` 开发，组件目录 100% 物理隔离。

#### `Task-3A`: Canvas 矢量画布、图形渲染层、变换覆盖层与指针状态机
- **写权限白名单**：
  - `src/hooks/usePointerController.ts`
  - `src/components/Canvas/**`（如 `CanvasViewport.tsx`, `ElementRenderer.tsx`, `SelectionOverlay.tsx`, `GuidesOverlay.tsx`, `AnchorsOverlay.tsx`, `InlineTextEditor.tsx`, `GridBackground.tsx`）
- **实现要点**：
  - 完整落地 [DESIGN.md](./DESIGN.md) 中的 9 状态画布指针状态机；
  - 滚轮以光标为中心缩放、Space/中键/抓手平移、3px 防误触绘制阈值、旋转态 8 手柄稳定缩放与 15° 旋转吸附、框选、智能对齐洋红参考线与锚点绿点高亮；
  - 独立文本与图形双击内置标签均采用与世界坐标精确对齐的行内输入框编辑；
  - 画布与元素右键自动触发 `setContextMenu`。
- **验收门禁**：`pnpm typecheck && pnpm lint`

#### `Task-3B`: 工作台外框组件（Toolbar / LayerPanel / Inspector）与全局快捷键
- **写权限白名单**：
  - `src/hooks/useKeyboardShortcuts.ts`
  - `src/components/Toolbar/**`（顶部工具栏、文件操作菜单、底部缩放状态条）
  - `src/components/LayerPanel/**`（可折叠图层大纲、搜索、双击重命名、显隐、锁定、层级排序与分组折叠）
  - `src/components/Inspector/**`（上下文属性面板、数值微调、样式/字体/连线设置、4 套配色预设、多选 6 向对齐 + 2 向分布）
- **实现要点**：
  - 精致克制的 Figma/Linear 风格视觉，支持亮/暗画布主题自适应；
  - 连续滑块（如不透明度/线宽）使用 `beginTransaction / commitTransaction` 避免污染历史栈；
  - `useKeyboardShortcuts` 完整实现快捷键矩阵，且在 `INPUT / TEXTAREA / contenteditable` 聚焦时自动避让。
- **验收门禁**：`pnpm typecheck && pnpm lint`

#### `Task-3C`: 浮层与辅助交互组件（Overlays）
- **写权限白名单**：
  - `src/components/Overlays/ExportModal.tsx`（实时预览导出尺寸、SVG/PNG 切换、1x/2x/3x、透明/白底/画布底、全部/仅选区、下载 + 一键复制剪贴板）
  - `src/components/Overlays/TemplateModal.tsx`（3 套内置模板卡片预览与一键加载）
  - `src/components/Overlays/ContextMenu.tsx`（画布/元素右键上下文菜单，自动防屏幕边缘溢出）
  - `src/components/Overlays/ShortcutModal.tsx`（分类快捷键速查面板）
  - `src/components/Overlays/ToastContainer.tsx`（右上角自动消失反馈提示）
- **验收门禁**：`pnpm typecheck && pnpm lint`

---

### Wave 4 · 总装联调、验收与参赛文档收口（1 个会话）

#### `Task-40`: App 总装、交互联调、全量验收与参赛文档
- **写权限白名单**：
  - `src/App.tsx`, `src/index.css`（及联调发现的少量跨模块 Bug 修复）
  - `README.md`
  - `docs/DEVELOPMENT.md`
  - `docs/AI_COLLABORATION.md`
- **核心任务**：
  1. 在 `src/App.tsx` 装配顶部栏、左右可折叠侧栏、中央 Canvas、底部状态条、全部 Overlays 与全局快捷键 Hook；
  2. 执行全量门禁：`pnpm typecheck && pnpm lint && pnpm test && pnpm build`；
  3. 启动本地开发服做完整 E2E 交互回归，修复发现的边界体验问题；
  4. 补全符合赛题 7 项必备要求的 `README.md`、技术细节与测试报告 `docs/DEVELOPMENT.md`、以及真实人机协作与纠偏日志 `docs/AI_COLLABORATION.md`。

---

## 四、 Codex 单会话标准派发提示词模板

每次架构师向 Codex 派发任务时，使用以下统一结构，确保高一次通过率：

```text
你是 VectorDraft（赛道一：轻量级矢量绘图与示意图工具）项目的专项开发工程师。
工作目录：d:\综测\大三\码力协同\赛道一-原创绘图工具

【必读上下文】
1. 请先阅读 docs/DESIGN.md 与 docs/CONTRACTS.md，严格遵循其中的设计规范与冻结类型契约。
2. 你的任务编号：<Task-XX>（详见 docs/CODEX_ORCHESTRATION.md 对应任务卡）。

【严格边界约束】
- 你只允许创建或修改以下白名单路径：<写入白名单路径列表>
- 严禁修改任何白名单之外的文件（尤其是 types.ts、editorStoreTypes.ts、package.json）。
- 所有代码必须通过 TypeScript strict 检查，禁止使用 any 与未处理异常。

【验收标准】
完成后必须运行以下命令并确保全部通过：
<对应验收门禁命令>

【回复格式】
完成后请简洁汇报：1) 新增/修改的文件清单；2) 实现的核心要点；3) 门禁命令执行结果。
```
