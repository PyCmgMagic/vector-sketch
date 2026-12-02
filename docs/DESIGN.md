# VectorDraft（图构）—— 赛道一全生命周期功能与架构设计总纲

> **项目名称**：VectorDraft（图构 —— 轻量级矢量绘图与学术示意图编辑器）  
> **所属赛道**：协同码力实践挑战 · 赛道一（原创项目 · 赛题 2：轻量级矢量绘图／示意图工具）  
> **技术栈**：React 19 + TypeScript (`strict: true`) + Vite + Tailwind CSS v4 + Zustand + Lucide React + Vitest  
> **交付形态**：100% 纯前端零后端依赖，本地 `pnpm install && pnpm dev` 一键运行复现  
> **配套设计文档**：
> - 冻结接口与数据契约：[CONTRACTS.md](./CONTRACTS.md)
> - 多会话并发开发与 Codex 指挥蓝图：[CODEX_ORCHESTRATION.md](./CODEX_ORCHESTRATION.md)

---

## 一、 需求分析、赛题映射与范围边界

### 1.1 目标用户与核心痛点
高校学生与开发者在撰写课程实验报告、毕业论文、技术方案文档和答辩 PPT 时，面临明显工具断层：
- **专业设计软件（Illustrator / Figma）**：学习成本高、重度依赖在线账号或桌面安装包；
- **普通画图板 / 手绘白板**：缺乏精准几何对齐、锚点跟随连线与学术风配色，导出图像易模糊或风格过于随意。

**VectorDraft 的核心定位**：面向高校与工程场景的**精准、极简、零配置矢量示意图编辑器**，专注于快速绘制**系统架构图、算法流程图、实验原理图与论文插图**，与赛道二（基于 Excalidraw 的手绘草图白板）在视觉气质、底层引擎与目标场景上彻底区隔。

### 1.2 赛题要求与评审维度逐项映射

| 赛题 / 评审项 | 类别 / 权重 | 本项目落地功能与验收证据 |
| --- | --- | --- |
| 基础图形绘制 | 基础必做 | 矩形（支持圆角）、椭圆、菱形（流程图判断框）、直线、箭头（直线/正交折线）、自由画笔（RDP 抽稀 + 二次贝塞尔平滑） |
| 文本工具 | 基础必做 | 独立文本块（字体族/字号/字重/颜色/对齐）+ 矩形/椭圆/菱形双击内嵌居中标签 |
| 对象操作 | 基础必做 | 点选、`Shift` 加选、框选、拖拽移动、旋转态 8 手柄稳定缩放、旋转手柄、复制/粘贴/复刻、删除、方向键微调 |
| 颜色与样式 | 基础必做 | 描边色、填充色（含无填充）、线宽、线型（实/虚/点）、不透明度、圆角、箭头端点、4 套学术/技术配色预设 |
| 画布管理 | 基础必做 | 无限画布平移缩放、适应内容、`.vdraft.json` 保存与打开（Schema 校验）、`localStorage` 自动草稿恢复 |
| 进阶功能全满 | 进阶加分 | 事务合并 Undo/Redo + 纯净 SVG / 2x PNG / 剪贴板导出 + 图层大纲树 + 智能对齐参考线与多选等距分布 |
| 创新与问题针对性 | 评审 15% | 4 方向锚点智能连线与正交折线自动跟随 + 成组/解组 + 3 套一键可编辑示意图模板 + 原生 SVG 纯 TS 自研内核 |
| 功能与可运行性 | 评审 30% | 纯前端零后端零 API Key 依赖，`pnpm install && pnpm dev` 一键跑通全部闭环 |
| 工程规范与文档 | 评审 25% | 单向分层架构、冻结契约、Vitest 完整单测、原子化 Git 提交历史、开源许可证台账、完备 7 项 README |
| AI 运用深度 | 评审 20% | 顶层架构设计 + 多会话并发工程治理 + 独立 `docs/AI_COLLABORATION.md` 真实技术纠偏案例 |
| 演示与表达 | 评审 10% | 3 分钟高密度分镜演示视频，覆盖核心闭环、亮点对比与本地复现验证 |

### 1.3 明确非目标（Non-Goals）
为严控工期与稳定性，以下内容明确不做：
- 不做后端服务器、数据库、账号体系与多人实时协同；
- 不做像素级位图滤镜、复杂布尔运算（Union/Subtract）或手动钢笔贝塞尔控制柄编辑；
- 不引入 `fabric.js` / `konva` / `tldraw` 等黑盒绘图引擎。

---

## 二、 视觉设计系统与交互规范（UI/UX Design System）

### 2.1 色彩 Design Tokens

| Token 类别 | 亮色模式（默认） | 暗色画布模式 | 用途 |
| --- | --- | --- | --- |
| 工作台背景 Chrome | `#F8FAFC` | `#0F172A` | 顶部栏、左侧图层栏、右侧属性栏 |
| 面板表面 Surface | `#FFFFFF` | `#1E293B` | 弹窗、菜单、输入框、工具分组 |
| 分割边框 Border | `#E2E8F0` | `#334155` | 区域分隔线、输入框描边 |
| 画布底色 Canvas | `#FFFFFF` | `#111827` | 主 SVG 画布背景 |
| 点阵网格 Dot | `#CBD5E1` | `#334155` | 坐标点阵背景 |
| 选中主色 Primary | `#2563EB` | `#3B82F6` | 选中边框、8 缩放手柄、框选矩形 |
| 智能参考线 Guide | `#EC4899` | `#F472B6` | 吸附对齐参考线与标尺标记 |
| 连线锚点 Anchor | `#10B981` | `#34D399` | 图形 4 方向可绑定锚点高亮 |

### 2.2 内置 4 套学术/技术配色预设

| 预设名称 | 适用场景 | 色板组合（描边 / 填充） |
| --- | --- | --- |
| **论文蓝灰（Academic Slate）** | 学位论文、系统架构图 | `#1E3A8A / #DBEAFE`、`#334155 / #F1F5F9`、`#0F766E / #CCFBF1`、`#B45309 / #FEF3C7` |
| **科研高对比（Nature Vivid）** | 实验原理、模块对比 | `#2563EB / #EFF6FF`、`#DC2626 / #FEF2F2`、`#059669 / #ECFDF5`、`#7C3AED / #F5F3FF` |
| **极简墨线（Minimal Ink）** | 黑白打印、算法流程 | `#0F172A / #FFFFFF`、`#334155 / #F8FAFC`、`#475569 / #E2E8F0`、`#0F172A / none` |
| **柔和演示（Pastel Studio）** | 课程答辩、PPT 插图 | `#4F46E5 / #EEF2FF`、`#DB2777 / #FDF2F8`、`#D97706 / #FFFBEB`、`#0891B2 / #ECFEFF` |

### 2.3 工作台布局规格

```text
+------------------------------------------------------------------------------------+
| [Logo] 文档名 | 新建 打开 保存 导出 模板 | [选择 抓手 矩形 椭圆 菱形 直线 箭头 画笔 文本] | 撤销 重做 网格 吸附 主题 ? |
+-------------------+------------------------------------------------+---------------+
| 图层大纲 (248px)   |                                                | 属性检视器     |
| [搜索图层...]      |                                                | (268px)       |
| ▼ 📁 核心服务组    |                                                | X / Y / W / H |
|   👁 🔒 ▭ API网关  |             中央点阵矢量画布 (SVG)             | 旋转 ° / 圆角  |
|   👁 🔒 ◇ 鉴权判断  |      无限平移缩放、框选、8手柄变换、旋转手柄      | 描边/填充/线宽 |
| 👁 🔒 ↗ 连接箭头   |      智能对齐洋红参考线、锚点连线吸附、行内文本   | 线型/不透明度  |
| 👁 🔒 T 标题说明   |                                                | 文本/连线/配色 |
| [置顶 上移 下移 置底] |  [ - | 100% | + | 适应画布 ]   [选中数 / 坐标]  | 多选对齐与分布 |
+-------------------+------------------------------------------------+---------------+
```

- **左右侧栏均支持一键折叠**，为小屏笔记本留出充足绘图区域。
- **未选中元素时**：右侧检视器展示「画布设置」（背景色、网格间距、吸附开关、快捷加载示例模板）。
- **单选元素时**：展示变换数值微调、外观样式、图形专属属性（圆角 / 字体排版 / 连线路由与起止箭头样式）与一键配色预设。
- **多选元素时**：顶部激活「6 向对齐 + 2 向等距分布」按钮组，支持批量修改共有样式与一键成组。

### 2.4 全局快捷键与修饰键矩阵

| 类别 | 快捷键 | 行为说明 |
| --- | --- | --- |
| **工具切换** | `V` / `H` / `R` / `O` / `D` / `L` / `A` / `P` / `T` | 选择 / 抓手 / 矩形 / 椭圆 / 菱形 / 直线 / 箭头 / 画笔 / 文本 |
| **撤销重做** | `Ctrl+Z` / `Ctrl+Shift+Z` (`Ctrl+Y`) | 撤销 / 重做（自动适配 macOS `Cmd`） |
| **剪贴板与选区** | `Ctrl+C` / `Ctrl+V` / `Ctrl+D` / `Ctrl+A` | 复制 / `+16px` 偏移粘贴 / 快速复刻 / 全选未锁定可见元素 |
| **删除与取消** | `Delete` / `Backspace` / `Esc` | 删除选中项 / 取消绘制或清空选区并切回选择工具 |
| **方向键微调** | `↑ ↓ ← →` / `Shift + 方向键` | 移动 `1px` / 移动 `10px`（同步更新已绑定连线） |
| **层级与成组** | `Ctrl+]` / `Ctrl+[` / `Ctrl+G` / `Ctrl+Shift+G` | 上移一层 / 下移一层 / 成组 / 解组 |
| **文件与视口** | `Ctrl+S` / `Ctrl+O` / `Ctrl+0` / `Ctrl+1` / `?` | 保存 JSON / 打开 JSON / 适应画布 / 重置 100% / 快捷键面板 |
| **绘制变换修饰键** | `Shift` / `Alt` / `Space` | 等比缩放或 15°/45° 吸附 / 中心对称绘制或临时关闭吸附 / 临时抓手平移 |

> **输入焦点防冲突规范**：当 `document.activeElement` 为 `INPUT`、`TEXTAREA` 或 `[contenteditable="true"]` 时，全局快捷键必须自动放行常规输入与退格键，避免编辑文字或修改数值时误删画布元素。

### 2.5 画布指针交互状态机

```mermaid
stateDiagram-v2
    [*] --> Idle: 默认等待输入

    Idle --> Panning: 抓手工具 或 Space+左键 或 鼠标中键
    Panning --> Idle: PointerUp

    Idle --> Drawing: 图形/画笔工具 PointerDown
    Drawing --> Idle: PointerUp (拖拽超过 3px 阈值才创建元素)

    Idle --> Connecting: 直线/箭头工具拖拽 (支持起止锚点吸附)
    Connecting --> Idle: PointerUp (写入 AnchorBinding 并入栈)

    Idle --> Marquee: 选择工具点击画布空白拖拽
    Marquee --> Idle: PointerUp (包围盒相交批量选中)

    Idle --> Dragging: 选择工具拖拽未锁定元素
    Dragging --> Idle: PointerUp (提交位移事务并同步连线)

    Idle --> Resizing: 拖拽 8 方向缩放手柄
    Resizing --> Idle: PointerUp (提交缩放事务并同步连线)

    Idle --> Rotating: 拖拽顶部旋转手柄
    Rotating --> Idle: PointerUp (提交旋转事务并同步连线)

    Idle --> EditingText: 文本工具点击 或 双击文本/基础图形
    EditingText --> Idle: 点击外部 / Esc / Ctrl+Enter 提交文字事务
```

---

## 三、 系统分层架构与三层坐标体系

### 3.1 单向依赖分层架构

严格遵循 `Components -> Hooks -> Store -> Core` 单向依赖方向；`src/core/` 内严禁引入 `react` 或直接依赖画布 DOM（除 `exportPng.ts` 中必要的浏览器 Canvas/Image 光栅化 API 外，其余全部为纯函数，可在 Node/Vitest 下直接单测）。

```mermaid
flowchart TD
    Components["视图组件层 src/components (Canvas / Toolbar / LayerPanel / Inspector / Overlays)"]
    Hooks["交互控制层 src/hooks (usePointerController / useKeyboardShortcuts)"]
    Store["状态与事务中心 src/store/useEditorStore.ts (Zustand)"]
    Core["纯 TypeScript 矢量引擎 src/core"]

    subgraph CoreModules["src/core 核心功能域"]
        Model["model: 冻结类型 / 工厂 / Schema 校验"]
        Geo["geometry: 坐标变换 / 旋转8手柄缩放 / 包围盒 / RDP贝塞尔平滑"]
        Snap["snap: 网格吸附 / 6特征线智能参考线 / 多选对齐分布"]
        Conn["connectors: 4锚点计算 / 命中吸附 / 直线与正交折线路由"]
        Hist["history: 不可变快照栈 / 手势事务合并"]
        IO["io: JSON持久化 / localStorage草稿 / 纯净SVG生成 / PNG光栅化"]
    end

    Components --> Hooks
    Components --> Store
    Hooks --> Store
    Store --> Core
    Core --> Model & Geo & Snap & Conn & Hist & IO
```

### 3.2 三层坐标体系规范

1. **屏幕坐标（Screen Space）**：指针事件相对 SVG 容器左上角的 CSS 像素坐标 `(sx, sy)`。
2. **世界坐标（World Space）**：画布逻辑坐标，所有元素存储、序列化与导出均使用世界坐标：
   - `wx = (sx - viewport.panX) / viewport.zoom`
   - `wy = (sy - viewport.panY) / viewport.zoom`
   - 滚轮缩放时锁定光标所在的世界坐标不动，反推新 `panX / panY`，实现丝滑的「以鼠标为中心缩放」。
3. **局部坐标（Local Space）**：以元素外接盒中心 `(cx, cy)` 为原点、逆旋转 `-rotation` 后的未旋转坐标系，用于旋转态 8 手柄缩放与自由画笔局部点列变换。
4. **缩放无关视觉恒定**：选中框线宽 `1.5 / zoom`、控制手柄半径 `4.5 / zoom`、参考线宽 `1 / zoom`、吸附容差 `6 / zoom`，确保任意缩放比例下手感一致。

---

## 四、 核心功能子系统与算法详设

### 4.1 旋转坐标系 8 手柄稳定缩放（`src/core/geometry/transform.ts`）
1. 缩放开始时锁定元素原始几何 `origin` 与旋转弧度 $\theta = \text{rotation} \cdot \pi / 180$，确定当前拖拽手柄的对角**固定锚点** `fixedLocal` 及世界坐标 `fixedWorld`。
2. 每次拖拽将世界位移 `(dx, dy)` 逆旋转 $-\theta$ 得到局部位移 `(localDx, localDy)`；按手柄方向计算新宽高（`minSize = 12`，按 `Shift` 保持原始宽高比）。
3. 令新局部外接盒中的固定锚点继续重合于 `fixedWorld`，反解新的世界中心与左上角 `(newX, newY)`，彻底消除旋转后缩放漂移问题。

### 4.2 自由画笔抽稀与贝塞尔平滑（`src/core/geometry/path.ts`）
1. 采集时过滤间距 `< 2px` 的抖动点；
2. 结束绘制时运行 **Ramer-Douglas-Peucker（RDP）** 算法（`epsilon = 1.5`）减少 60%–75% 冗余顶点；
3. 归一化到 `(0, 0)` 起始的局部包围盒，并用中点二次贝塞尔曲线（`M p0 Q p[i] mid ... L pLast`）渲染为顺滑的矢量路径。

### 4.3 智能吸附、对齐参考线与多选分布（`src/core/snap/`）
- **优先级**：`连线锚点吸附 > 6 特征线智能对齐 > 网格吸附`（按住 `Alt` 临时屏蔽吸附）。
- **智能对齐求解**：比对移动包围盒与画布内其他可见元素的 `{ left, centerX, right }` 和 `{ top, centerY, bottom }`，在 `6 / zoom` 阈值内取最近差值磁吸，并返回覆盖相关元素跨度（两端外延 `12px`）的 `SnapGuide[]`。
- **多选对齐与分布**：支持 6 向一键对齐（左/水平中/右/顶/垂直中/底）与 ≥3 元素的水平/垂直等距分布（锁定首尾，均分中间间隙），完成后自动同步关联连线。

### 4.4 锚点智能连线与正交折线路由（`src/core/connectors/`）
- **4 锚点世界坐标**：矩形、椭圆、菱形均暴露 `top / right / bottom / left` 4 个边缘中点锚点，随 `rotation` 实时旋转。
- **正交折线路由（Orthogonal）**：沿起止锚点法线方向各延伸 `stub = 24px` 后生成横平竖直的 2 段或 4 段正交折点，保证箭头始终垂直出入图形边框。
- **级联同步与删除安全**：任意被绑定图形移动、缩放、旋转或对齐时自动调用 `syncBoundConnectors` 刷新连线端点；删除被绑定图形时自动将关联连线的对应 `Binding` 置 `null` 并保留当前坐标，杜绝空引用崩溃。

### 4.5 撤销/重做与手势事务合并（`src/core/history/historyStack.ts`）
- 不可变快照栈（上限 100 步），快照仅包含 `{ elements, groups }`（视口平移缩放不进入历史栈）。
- 连续操作（拖拽、缩放、旋转、自由画笔、属性滑块）通过 `beginTransaction()` 缓存起始态、`commitTransaction()` 对比变更并合并为 **1 条**历史记录，防止一次拖拽塞满撤销栈。

### 4.6 图层大纲、成组与右键上下文菜单
- 数组末尾对应最高渲染层级；图层面板自顶向下倒序展示（最顶层在最上面），支持关键词搜索、双击重命名、显隐、锁定、层级排序（置顶/上移/下移/置底/拖拽）及分组树折叠。
- 成组（`Ctrl+G`）/ 解组（`Ctrl+Shift+G`）通过 `groupId` 与 `groups` 字典维护；单击选中整组，双击穿透编辑组内单个子元素。
- 画布与元素右键菜单提供高频操作直达（复制、粘贴、复刻、层级、成组/解组、锁定、仅导出选中项、删除）。

### 4.7 持久化、纯净 SVG / 高清 PNG 导出与内置模板（`src/core/io/` & `src/presets/`）
- **`.vdraft.json` 读写与校验**：带 `schemaVersion: 1`，导入经严格 `validator.ts` 校验，损坏文件给出友好 Toast 提示且不破坏当前画布；每次变更防抖 `500ms` 自动存入 `localStorage`。
- **纯净 SVG 导出**：根据范围（全部可见 / 仅选中）计算紧凑包围盒 + `padding`，动态生成按颜色去重的 `<defs><marker>`，多行文本自动拆分为 `<tspan dy="1.35em">`，输出零编辑辅助线的标准矢量文件。
- **高清 PNG 与剪贴板**：将同一份标准 SVG 经离屏 Canvas 按 `1x / 2x / 3x` 渲染（带 `8192px` 最大边长防溢出保护），支持透明/白底/画布底导出，并提供一键复制 SVG 代码或 PNG 图像到系统剪贴板。
- **3 套内置可编辑示意图模板**：
  1. `Web 三层系统架构图`（圆角矩形、分组、内置标签、正交箭头、论文蓝灰配色）；
  2. `算法执行流程图`（椭圆起止、菱形判断、分支回环箭头、`Yes/No` 标注）；
  3. `实验数据处理原理图`（水平等距模块、虚线分组框、科研高对比配色）。

---

## 五、 工程目录、依赖合规与质量门禁

### 5.1 完整目录结构

```text
赛道一-原创绘图工具/
├── docs/
│   ├── DESIGN.md                    # 本文档（全生命周期架构与功能总纲）
│   ├── CONTRACTS.md                 # 冻结的数据类型、核心纯函数与 Store 接口契约
│   ├── CODEX_ORCHESTRATION.md       # 多会话并发开发 DAG、文件写锁与 Codex 派发规范
│   ├── DEVELOPMENT.md               # 开发实现总结、测试报告与复现记录（Wave 4 产出）
│   └── AI_COLLABORATION.md          # 独立 AI 使用声明与技术纠偏案例（Wave 4 产出）
├── src/
│   ├── core/
│   │   ├── model/                   # types.ts, factory.ts, validator.ts
│   │   ├── geometry/                # bounds.ts, transform.ts, path.ts
│   │   ├── snap/                    # snapEngine.ts, alignDistribute.ts
│   │   ├── connectors/              # anchors.ts, router.ts
│   │   ├── history/                 # historyStack.ts
│   │   └── io/                      # serializer.ts, exportSvg.ts, exportPng.ts
│   ├── store/
│   │   ├── editorStoreTypes.ts      # 冻结 Store 接口类型
│   │   └── useEditorStore.ts        # Zustand 状态中心实现
│   ├── presets/
│   │   ├── palettes.ts              # 4 套学术/技术配色预设
│   │   └── templates.ts             # 3 套可编辑示意图模板
│   ├── hooks/
│   │   ├── usePointerController.ts  # 画布指针状态机控制器
│   │   └── useKeyboardShortcuts.ts  # 全局快捷键分发（含输入框防冲突）
│   ├── components/
│   │   ├── Canvas/                  # SVG 视口、图形渲染、选中变换层、锚点参考线、行内文本编辑
│   │   ├── Toolbar/                 # 顶部工具栏与底部缩放状态条
│   │   ├── LayerPanel/              # 左侧可折叠图层大纲树
│   │   ├── Inspector/               # 右侧属性检视器、配色预设、多选对齐分布
│   │   └── Overlays/                # 导出弹窗、模板弹窗、右键菜单、快捷键面板、Toast
│   ├── __tests__/                   # Vitest 单元与 Store 集成测试
│   ├── App.tsx
│   ├── main.tsx
│   └── index.css
├── package.json
├── tsconfig.json
├── vite.config.ts
├── vitest.config.ts
└── README.md
```

### 5.2 第三方依赖与许可证台账

| 依赖包 | 类型 | 用途 | 开源许可证 |
| --- | --- | --- | --- |
| `react` / `react-dom` | 运行时 | React 19 UI 渲染框架 | MIT |
| `zustand` | 运行时 | 轻量级状态管理 | MIT |
| `lucide-react` | 运行时 | 界面矢量图标集 | ISC |
| `vite` / `@vitejs/plugin-react` | 开发构建 | 前端构建与热更新 | MIT |
| `typescript` | 开发构建 | 静态类型检查（`strict: true`） | Apache-2.0 |
| `tailwindcss` / `@tailwindcss/vite` | 样式 | Tailwind CSS v4 原子化样式 | MIT |
| `vitest` | 测试 | 单元与集成测试框架 | MIT |
| `eslint` / `typescript-eslint` | 代码质量 | 静态语法与规范检查 | MIT |

### 5.3 质量门禁命令与 Git 规范
- **统一验证门禁**：`pnpm typecheck && pnpm lint && pnpm test && pnpm build`
- **提交规范**：Conventional Commits（`chore / feat / fix / refactor / test / docs`），按功能波次与子系统原子提交，保证 `git log` 清晰呈现架构演进与各模块完整贡献。

---

## 六、 全链路测试、AI 协作治理与演示交付

### 6.1 自动化单测覆盖矩阵（`src/__tests__/`）
- `model.test.ts`：元素工厂默认值、合法 JSON 解析、缺失字段/非法版本/损坏 JSON 容错校验；
- `geometry.test.ts`：旋转 `0° / 30° / 45° / 90°` 下 8 手柄缩放对角不动校验、`Shift` 等比、`minSize = 12`、RDP 抽稀缩减与合法 SVG Path 生成；
- `snap.test.ts`：网格吸附、6 特征线智能对齐命中与阈值过滤、多选 6 向对齐与 3+ 元素等距分布；
- `connectors.test.ts`：旋转图形 4 锚点坐标、节点拖动连线自动跟随、删除节点优雅解绑、正交折线端点方向检查；
- `history.test.ts`：Undo/Redo 往返、手势事务合并为单条记录、超 100 步裁剪、新写入清空 `future`；
- `io.test.ts`：`.vdraft.json` 无损往返、纯净 SVG 不含编辑层与唯一 `<marker>` 生成、多行 `<tspan>` 换行输出；
- `store.test.ts`：完整 Store 动作链集成验证（创建 → 成组 → 连线 → 移动 → 撤销/重做 → 删除）。

### 6.2 端到端验收清单（E2E）
1. 绘制全部 7 类元素 + 双击图形内置文字；
2. 旋转 30° 后缩放对角稳固不飘移；`Ctrl+C/V` / `Ctrl+D` / 方向键微调正常；
3. 保存 `.vdraft.json` → 刷新验证 `localStorage` 草稿恢复 → 清空画布 → 打开 `.vdraft.json` 验证无损还原；
4. 连续拖拽后按 1 次 `Ctrl+Z` 验证事务合并生效；
5. 图层面板重命名/显隐/锁定/层级调整与画布双向联动；拖拽弹出洋红对齐参考线并吸附；多选对齐分布准确；
6. 正交箭头绑定两图形锚点并随拖动自动重路由；`Ctrl+G` 成组与双击穿透编辑正常；
7. 加载 3 套内置模板 → 导出纯净 `.svg`（浏览器放大 500% 无锯齿）与 2x 透明 `.png` / 剪贴板复制；
8. 故意导入损坏 JSON 验证友好错误提示不崩溃；在新目录按 README 从零执行安装构建启动全流程零报错。

### 6.3 AI 协作透明化治理（`docs/AI_COLLABORATION.md`）
开发过程中同步沉淀人机协作证据：
- 明确列出所用 AI 工具、顶层架构师与编码执行模型分工、接入环节与人工核心决策边界；
- 至少记录 4 个真实技术决策与纠偏案例（拒绝黑盒库选原生 SVG、旋转缩放局部坐标系数学纠偏、手势事务合并防历史栈膨胀、SVG 多色箭头 Marker ID 去重与多行文本排版修复）。

### 6.4 3 分钟演示视频分镜脚本

| 时间段 | 演示画面 | 核心传达价值 |
| --- | --- | --- |
| **0:00 – 0:20** | 终端 `pnpm dev` 秒开并展示清爽工作台 | 零后端依赖一键复现，精准工程/学术矢量定位 |
| **0:20 – 1:05** | 绘制矩形（双击输标签）、菱形、椭圆、自由画笔与独立文本；演示旋转 30° 稳定缩放、学术配色与复制粘贴 | 基础功能 100% 闭环，自研矢量引擎手感顺滑 |
| **1:05 – 1:50** | 智能对齐参考线磁吸 → 多选等距分布 → 正交箭头锚点绑定与节点拖动自动跟随 → 成组与图层控制 → 一步撤销 | 4 大进阶全满 + 锚点连线差异化杀手锏 |
| **1:50 – 2:30** | 加载「Web 三层架构图」模板微调 → `.vdraft.json` 保存清空重开 → 导出 `.svg` 放大验清晰度 & 2x 透明 `.png` | 完整持久化闭环与论文/PPT 级无损导出质感 |
| **2:30 – 3:00** | 展示分层源码目录、`pnpm test` 单测全绿与规范 `git log` | 证明自研工程质量、测试覆盖与可追溯研发规范 |
