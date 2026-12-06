# VectorDraft · 图构

协同码力实践挑战｜赛道一 · 原创项目｜赛题 2 · 轻量级矢量绘图／示意图工具

[演示视频](docs/demo.mp4) · [开发文档](#4-开发文档) · [成员排名](#成员排名与核心编码分工)

## 1. 项目简介

VectorDraft 是一款在浏览器中运行的矢量编辑器，适合绘制课程报告中的系统架构图、算法流程图和实验原理图。用图形和文字描述节点，用锚点表达连接关系。移动节点时连线端点随之更新。项目文件保留这些可编辑关系，也可以单独导出用于排版的 SVG 或 PNG。编辑、保存与导出均在本机完成。

## 2. 功能说明

| 工作环节 | 编辑器支持 |
| --- | --- |
| 绘制与标注 | 11 类矢量元素：矩形、椭圆、菱形、数据库圆柱、平行四边形（输入/输出）、文档卡片、模块容器（Frame）、直线、箭头、平滑画笔与独立文本。双击 7 类图形可编辑内置标签，双击连线可编辑中点标签（`Enter` 提交、`Shift+Enter` 换行）。 |
| 对象编辑与快捷交互 | 点选、加选、框选、移动、旋转、八方向稳定缩放、复制粘贴、复刻与成组。选中元素上方提供悬浮快捷条（配色快选、柔和投影、复刻、置顶、成组/解组、删除），四侧提供 `+` 一键延伸相连节点。 |
| 排版与样式 | 六向对齐、三个及以上对象等距分布、智能参考线及网格吸附。支持描边、填充、线型、柔和投影、透明度、字体与 9 套绘图色卡，精确输入 HEX（含透明度）。 |
| 连线、组件库与图层 | 图形四侧可绑定直线、正交折线或三次贝塞尔曲线连线并支持中点标签。左侧提供「组件库 / 图层 / 查找」三个页签：15 个预置构件可点击或拖放插入；图层支持重命名、组内单选、显隐、锁定与排序；查找支持正文及标签定位。 |
| 画布与历史 | 全幅画布、浮动工具栏与按需面板；平移、缩放、适应内容、亮暗主题、6 套可记忆的界面配色和可折叠小地图。一段连续手势计为一次撤销，支持重做与模板替换撤销。 |
| 模板与文件 | 提供 6 套可分类筛选的硬核可编辑模板（云原生微服务架构、Transformer 核心结构、算法执行流程、实验数据处理管线、订单支付状态流转、教务选课 E-R 图）。支持自动草稿、`.vdraft.json` 读写、自定义文件名导出 SVG 和 1×／2×／3× PNG 及剪贴板复制。 |

## 3. 使用方式与快捷键

**绘制一张“输入 → 处理”图**

1. 按 `R` 在画布上拖出第一个矩形，或切换至左侧「组件库」直接点击／拖放微服务模块、数据库圆柱等预置构件。切换到选择工具 `V`，双击图形输入标签并按 `Enter` 提交（`Shift+Enter` 换行）。点击节点右侧的 `+`，新节点会接在右边，两者边缘间隔 40 个画布单位。其他三侧也可以延伸。
2. 按 `A` 可手动画箭头，从一个图形的锚点拖到另一个图形的锚点。按 `V` 选中箭头，可在属性面板切换「直线 / 正交 / 曲线」，双击连线可添加中点标签（如 `HTTPS`、`gRPC`、`Yes`）。选择「正交」后，将第三个节点拖到连线路径上，箭头会绕过它；将节点移开，路径会随之缩短。
3. 使用选区上方的悬浮快捷条或右侧属性面板快速切换配色预设与柔和投影。按住 `Shift` 多选图形后按 `Ctrl+G` 成组；左侧图层列表会显示可展开的组，点击组内具体图层可直接单选子元素。
4. 修改左上角文档标题，在「文档菜单 → 保存文件」下载 `.vdraft.json`，以后用同一菜单中的「打开文件」继续编辑，也可以将单个项目文件拖入画布。浏览器也会在最后一次文档修改约 500 ms 后保存本地草稿，并在离开页面时落盘兜底。
5. 点击「导出」，自由输入文件名并选择 SVG 矢量或 1×／2×／3× PNG 位图（支持全部或仅选区、透明／纯白／画布背景），可下载或一键复制到剪贴板。若要从模板开始，可点击空画布引导卡或顶部「模板库」按分类筛选并一键载入 6 套模板，载入后支持按 `Ctrl+Z` 撤销恢复原画布。

**正交连线分道**　当多条正交连线共用一段路径时，编辑器会在可通行区域内将它们错开，并为连线标签选择位置。微服务模板中可以先交换 MySQL 和 Redis 的纵坐标，再把商品服务拖向订单服务。在实测布局里，原本重叠 80 个画布单位的 SQL 和 Cache 线段分到了两条相距 10 个单位的中心线上。导出 SVG 使用画布上的走线。

**从 Mermaid 导入流程图**　点击「导入 Mermaid」并粘贴代码。支持 `flowchart TD` 和 `flowchart LR`、矩形 `[]`、圆角矩形 `()`、判断 `{}`、数据库 `[()]` 和带文字的连线。下面的例子会生成四个独立节点和三条绑定箭头。原画布有内容时，新图排在原图下方；按一次撤销可以取回原来的画布。

长中文节点会自动折行。也可以在节点或连线标签中写 `<br/>` 指定换行位置，例如 `A[归还设备<br/>核对编号与配件]`。修改节点文字后，如需把图形收紧，选中节点，在属性面板的「图形标签 → 文字布局」中点击「按文字适配尺寸」。

```mermaid
flowchart LR
  A(收到申请) --> B{资料齐全？}
  B -->|是| C[(归档)]
  B -->|否| D[补充资料]
```

**在图中插入图片**　点击工具栏「插入图片」、把图片文件拖到画布，或复制截图后按 `Ctrl/⌘+V`。每张图片最多 5 MiB。图片有自己的图层，可移动、缩放、旋转和撤销；保存的 `.vdraft.json`、SVG 和 PNG 都包含图片。

**工作台与配色**　文档菜单包含新建、打开、保存、模板及 Mermaid 导入；视图菜单包含图层、属性、网格、吸附、主题与快捷键。「视图 → 界面配色」可切换鸢尾、晴蓝、梅紫、绯红、琥珀、石墨，自动记住偏好。界面配色独立于作品文件，已有图形颜色保持原值。选中对象后右侧显示常用属性；「位置与变换」「配色预设」等按需展开。绘图色卡的描边、填充和文字成套应用，可撤销。

**字体与排版**　界面采用 IBM Plex Sans 与 Noto Sans SC，尺寸、坐标、HEX 和快捷键使用 IBM Plex Mono，字体随应用本地提供。属性面板与绘图设置用带真实字样的卡片选择无衬线、衬线或等宽，支持键盘方向键。界面字体与作品字体分开，旧图和导出保持原有字体语义。

**灰度打印预览**　使用画布左下角的「灰度打印预览」或「视图菜单 → 灰度打印预览」查看配色在黑白纸上的效果，关掉后恢复原色。打开导出窗口时，「灰度导出」会沿用当前预览状态；也可以单独切换，导出彩色或灰度 SVG、PNG。

**主题与纸张颜色**　亮色和暗色主题作用于整个工作台，包括工具栏、侧栏和浮层。空白文档使用默认纸张时，纸张随主题切换。文档已有图形或已选自定义背景时，切换主题会保留纸张背景和作品配色，因此导出效果也能保持一致。新建文本、直线、箭头和画笔笔迹会根据纸张明度选择初始文字或描边色。需要指定颜色时，可在属性面板修改。

下表使用 Windows 键名。macOS 将组合键中的 `Ctrl` 换成 `⌘`。

| 操作 | 快捷键或手势 |
| --- | --- |
| 选择、抓手、矩形、椭圆、菱形 | `V`、`H`、`R`、`O`、`D` |
| 直线、箭头、画笔、文本 | `L`、`A`、`P`、`T` |
| 撤销、重做 | `Ctrl+Z`、`Ctrl+Shift+Z` 或 `Ctrl+Y` |
| 全选、复制、粘贴、复刻 | `Ctrl+A`、`Ctrl+C`、`Ctrl+V`、`Ctrl+D` |
| 成组、解组、上移一层、下移一层 | `Ctrl+G`、`Ctrl+Shift+G`、`Ctrl+]`、`Ctrl+[` |
| 保存、打开、适应内容、100% 缩放 | `Ctrl+S`、`Ctrl+O`、`Ctrl+0`、`Ctrl+1` |
| 全文查找、命令菜单、复制／粘贴样式 | `Ctrl+F`、`Ctrl+K`、`Ctrl+Alt+C/V` |
| 延伸节点、方向导航、编辑文字 | `Ctrl+方向键`、`Alt+方向键`、`Enter` |
| 微调 1／10 个画布单位 | 方向键／`Shift` 加方向键 |
| 平移、轴向拖动、约束缩放、临时关闭吸附 | 空格加拖动或中键拖动、按住 `Shift` 拖动或缩放、按住 `Alt` 移动 |
| 画布导航 | 滚轮／触控板滑动平移，`Shift`＋滚轮水平平移，`Ctrl/⌘`＋滚轮围绕指针缩放；触屏双指捏合缩放并平移 |
| 删除选中对象、结束当前操作、快捷键面板 | `Delete` 或 `Backspace`、`Esc`、`?` |

### 编辑增强

- **节点换形**：选中一个或多个普通节点，在属性面板「图形类型」中切换矩形、椭圆、菱形、数据库圆柱、平行四边形、文档卡片，也可在命令菜单搜索「转换」。保留文字、样式、尺寸、旋转、分组和容器归属，绑定连线自动跟随轮廓；整次操作可一次撤销。锁定、隐藏对象与 Frame 容器不会被转换。
- **绘图偏好**：「更多工具 → 绘图设置」按工具保存颜色、线宽、线型和字体，预览后直接开始绘制，也可采用当前单选对象的样式或恢复默认。关闭「连续绘制」后，每次成功绘制自动返回选择；文本保持单次编辑。设置仅作用于新绘制对象，独立于作品和撤销历史，刷新后保留；只改字号或线宽不会固定默认墨水色。更多工具中可直接选择数据库、输入输出、文档卡片和模块容器。
- **键盘流程绘图**：单选未锁定的流程节点后，`Ctrl/⌘+方向键` 创建同类型节点及绑定箭头，沿用样式和容器归属，一步撤销。`Alt+方向键` 选择该方向的节点，优先已连接邻居；Enter 编辑单选对象的文字或标签。命令菜单提供同样的九项动作，普通方向键保持微调。
- **命令菜单**：点击顶部「命令菜单」或按 `Ctrl/⌘+K`，按中文／英文关键词查找操作，通过上下键、Enter 执行，Esc 返回入口。菜单、快捷键、工具栏和选区快捷条复用命令目录，执行前检查当前对象状态；不可用操作保留禁用显示。
- **样式复用**：右侧属性中的「复制样式／粘贴样式」或 `Ctrl/⌘+Alt+C/V` 复用颜色、线型、字体等兼容外观。单个可见对象可复制，批量粘贴跳过隐藏和锁定对象，一次撤销完整还原。文字、位置、连线关系和图片内容保持原值；样式快照可跨文档复用，不占用系统剪贴板。
- **全文查找**：左侧「查找」或画布焦点下 `Ctrl/⌘+F` 搜索正文、节点／连线标签、对象名和分组。点击结果或按 Enter、上下键定位，支持上一项／下一项。隐藏对象只显示定位边界，不自动显示；锁定对象不解锁。查找不修改文件或撤销历史。
- **长标签排版**：图形标签按内部可用宽度自动换行，属性面板可调内边距并点击「适应文字」扩充图形；连线标签支持最大宽度。画布与 SVG / PNG 使用同一套断行规则。
- **整体变换**：多选或成组后，拖四角等比缩放，拖旋转手柄整体旋转。文字、图片和节点间距同比调整，绑定连线跟随，整个手势可一次撤销。锁定及隐藏元素保持不变。
- **精确操控**：Shift 拖动锁定水平／垂直方向；Alt 缩放固定中心，可与 Shift 等比缩放组合。变换时显示宽高或连续角度，Shift 旋转吸附到 15°。修饰键可在指针静止时切换，松手保留精确位置与比例。
- **图片比例**：图片默认锁定比例，拖动手柄和输入宽高均生效。图片属性可解除锁定、恢复原始比例；旧图片没有原始尺寸时仍按现有比例缩放。
- **系统剪贴板**：复制图形会写入版本化矢量片段，跨标签页粘贴仍可编辑；外部普通文字粘贴成文本对象，截图继续粘贴成图片。浏览器禁止菜单读取剪贴板时，使用 `Ctrl/⌘+V`。
- **个人组件库**：保存选中子图，命名后在任意文档插入；支持名称搜索、预览、重命名、删除以及组件包导入导出。选中新版子图后点击组件上的「用选区更新」，确认后替换已保存组件，已插入画布的对象保持独立。组件保存在当前浏览器，内部连线和分组继续可编辑；跨标签页更新会检查冲突。重要组件可导出组件包留存。

- **Frame 容器**：选中模块容器后，点击「纳入框内对象」建立成员关系，也可在对象属性中指定「所属容器」。拖动容器会带动未锁定成员；「选择整体」可一起缩放或旋转。调整边框尺寸不会改变成员，删除边框保留成员。复制、保存为个人组件和「导出容器」均包含成员。当前支持单层显式成员，成员的显隐和锁定独立，不自动裁剪或嵌套。
- **连线标签位置**：选中有标签的连线，拖动文字旁的方形手柄，或在属性面板输入「标签偏移 X / Y」。标签移动不会改动走线或锚点；点击「恢复自动位置」回到自动排版。位置随项目保存，画布和导出一致。
- **报告插图尺寸**：导出时可选择原始尺寸或指定宽度，提供 800 / 1200 / 1600 px 预设并保持比例；SVG 和 PNG 共用尺寸计算。面板显示实际输出尺寸，对过小文字与线宽给出可展开提示。导出格式、背景、留白和尺寸设置保存在当前浏览器。

## 4. 开发文档

### 工程验证

使用 Node.js 24.13.0 和 pnpm 11.29.0。首次安装后执行：

```bash
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm test
pnpm exec playwright install chromium
pnpm test:browser
```

`test:browser` 构建生产版本并在临时本地端口运行 15 个验收脚本，覆盖基础绘图、编辑增强、容器／出图、查找与样式、命令与键盘流程、工作台布局、拖拽／视口／变换手势，以及节点换形、个人组件更新、绘图偏好和字体，结束后关闭服务。失败截图保存在 `test-results/`；GitHub Actions 使用相同命令，在 Ubuntu 24.04 上为固定版本 Playwright 1.58.2 安装 Chromium 及系统依赖。

### 技术栈与模块

React 19 与 TypeScript 管理界面，SVG 渲染画布，Zustand 保存文档和交互状态。Vite 与 Tailwind CSS 负责构建和样式，Lucide 提供图标，Vitest 与 ESLint 分别承担自动化测试和静态检查。

```mermaid
flowchart TD
    App["App 工作台"] --> Views["工具栏 · 图层 · 画布 · 属性 · 浮层"]
    App --> Keys["键盘快捷键"]
    Views --> Pointer["画布指针控制器"]
    Views --> Store["Zustand 文档、选区、视口与历史"]
    Keys --> Store
    Pointer --> Store
    Pointer --> Geo["几何、吸附与锚点路由"]
    Store --> Geo
    Store --> Model["模型、校验与事务快照"]
    Views --> IO["JSON / SVG / PNG"]
    Store --> Draft["本地草稿"]
    Views --> Presets["模板与配色"]
```

| 模块 | 职责 |
| --- | --- |
| [文档模型](src/core/model/types.ts)与[序列化](src/core/io/serializer.ts) | `.vdraft.json` 使用版本化结构保存图形、连线及其关系。打开文件时校验文档并恢复可编辑对象。 |
| [指针控制器](src/hooks/usePointerController.ts)与[编辑器状态](src/store/useEditorStore.ts) | 将屏幕输入转换为画布坐标，管理选区和视口。拖拽、缩放或旋转以一次操作写入撤销历史。 |
| [连线](src/core/connectors)与[文件导出](src/core/io) | 图形移动后更新已绑定的连线，SVG 和 PNG 导出沿用画布的图形与连线几何。 |

## 5. 运行环境、一键启动与复现

本地复现使用 Windows、Node.js 24.13.0、pnpm 11.29.0 和 Chromium 系浏览器。无需后端、账号或 API 密钥。安装 Node.js 后，如尚未安装 pnpm，可执行 `npm install --global pnpm@11.29.0`。在含有 `package.json` 的仓库根目录运行以下两行，之后每次启动只需第二行。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

打开终端输出的本地地址，默认是 `http://localhost:5173`。首次安装需要获取依赖，已有 pnpm 缓存时可复用。要检查生产产物，执行 `pnpm build`，再执行 `pnpm preview` 并访问它显示的地址。

**工程门禁**

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

Windows Server 2025 全新环境已按上述命令完成安装、386 项测试和生产构建，开发服务返回 HTTP 200。[复现记录](https://github.com/PyCmgMagic/vector-sketch/actions/runs/46897640783)

**浏览器复验**　从空白文档执行第 3 节的操作。成组后撤销、重做各一次，核对图层树。分别下载 SVG 和 2× PNG，打开文件核对文字、连线与尺寸。切换暗色后保存项目，新建文档，再打开刚保存的 JSON，检查主题、组关系和锚点。加载模板后检查全图是否居中可见，查看开发者工具 Console 有无错误。[验收命令](#工程验证) · [验收脚本](scripts/acceptance.cjs)

## 6. 第三方资源来源与开源许可证声明

| 资源 | 用途 | 上游许可证及来源 |
| --- | --- | --- |
| React、React DOM、eslint-plugin-react-hooks | 视图与 Hooks 检查 | MIT · [React](https://github.com/facebook/react) |
| Zustand | 状态管理 | MIT · [Zustand](https://github.com/pmndrs/zustand) |
| lucide-react | 工具栏、图层与属性面板图标 | ISC，部分 Feather 来源图标沿用 MIT 署名 · [Lucide 许可证](https://github.com/lucide-icons/lucide/blob/main/LICENSE) |
| Tailwind CSS、@tailwindcss/vite | 样式及构建插件 | MIT · [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss) |
| Vite、@vitejs/plugin-react | 开发服务、React 转换与打包 | MIT · [Vite](https://github.com/vitejs/vite) · [React 插件](https://github.com/vitejs/vite-plugin-react) |
| TypeScript | 编译与静态检查 | Apache-2.0 · [TypeScript](https://github.com/microsoft/TypeScript) |
| @types/node、@types/react、@types/react-dom | 类型声明 | MIT · [DefinitelyTyped](https://github.com/DefinitelyTyped/DefinitelyTyped) |
| ESLint、@eslint/js、typescript-eslint、globals | 代码规范检查 | MIT · [ESLint](https://github.com/eslint/eslint) · [typescript-eslint](https://github.com/typescript-eslint/typescript-eslint) · [globals](https://github.com/sindresorhus/globals) |
| Vitest | 引擎单测与状态集成测试 | MIT · [Vitest](https://github.com/vitest-dev/vitest) |
| IBM Plex Sans、IBM Plex Mono | 界面拉丁文字与数值，通过 Fontsource 自托管 | SIL OFL 1.1 · [IBM Plex](https://github.com/IBM/plex) · [Sans 许可](public/fonts/licenses/ibm-plex-sans.txt) · [Mono 许可](public/fonts/licenses/ibm-plex-mono.txt) |
| Noto Sans SC | 界面中文，通过 Fontsource 自托管 | SIL OFL 1.1 · [Noto CJK](https://github.com/notofonts/noto-cjk) · [许可](public/fonts/licenses/noto-sans-sc.txt) |

直接依赖及其解析版本可核对 [package.json](package.json) 和 [pnpm-lock.yaml](pnpm-lock.yaml)。各依赖的版权与许可文本随其安装包提供。模板与色卡以 TypeScript 数据定义，新增色卡引用 [Radix Colors](https://www.radix-ui.com/colors) 与 [Happy Hues 12](https://www.happyhues.co/palettes/12) 的色值。界面字体随构建分发并保留许可，作品文字继续调用设备字体；没有引入外部数据集或模型权重。项目自身的对外许可尚未声明。

## 7. AI 工具使用声明

本项目使用 **OpenAI Codex** 辅助实质开发，包括几何与路由实现、状态层与交互组件、自动化测试、浏览器联调及文档整理。参赛者确定赛题、用途和交付要求，顶层架构师以接口契约、任务边界和可观察的验收条件组织 Codex 多会话执行。参赛者负责评审实现、确认个人实际贡献和最终提交。

## 参赛提交材料

[实机演示（1 分 12 秒，1080p，中文字幕）](docs/demo.mp4) · [可编辑的设备借用流程示例](docs/demo/设备借用流程.vdraft.json)

### 成员排名与核心编码分工

| 参与排名 | 队内角色 | 核心编码分工 | 代表 Git 提交 |
| --- | --- | --- | --- |
| 第一成员 | 队长 | 实现图形模型、文档校验与撤销历史，搭建 SVG 画布和指针交互，完善缩放与旋转反馈。 | [模型与历史 `3afb83a`](https://github.com/PyCmgMagic/vector-sketch/commit/3afb83aa9d54eec663639be739b36c9e6104f038) · [画布交互 `e2ee6be`](https://github.com/PyCmgMagic/vector-sketch/commit/e2ee6be7dfc88851d52c3b6d45bec6f9e0266e59) · [缩放旋转 `f642145`](https://github.com/PyCmgMagic/vector-sketch/commit/f6421459bb4b62e131872d2ccd88a75bba561eaf) |
| 第二成员 | 队员1 | 实现可编辑的 Mermaid 流程图导入，改进正交连线分道与标签布局，支持插入图片、拖放和粘贴截图。 | [Mermaid 导入 `bfb9505`](https://github.com/PyCmgMagic/vector-sketch/commit/bfb95058b1de52e45c1843415885f52c4d165565) · [连线分道 `43793ab`](https://github.com/PyCmgMagic/vector-sketch/commit/43793ab1530b585ce5810701298898639640bc14) · [图片导入 `16832fc`](https://github.com/PyCmgMagic/vector-sketch/commit/16832fc7c43a20034115034db1852a52a8e1e9a7) |
| 第三成员 | 队员2 | 实现各标签页的自动草稿隔离、拖入项目文件打开画布，以及批量插图的单步撤销和重做。 | [草稿隔离 `6f80f80`](https://github.com/PyCmgMagic/vector-sketch/commit/6f80f80df0893d3f8bd568b217b08cda8f6b47b4) · [文件拖入 `20b548e`](https://github.com/PyCmgMagic/vector-sketch/commit/20b548ee00ee5cfe143f9ff9596fb0cf05170ee1) · [批量插图 `bd5d942`](https://github.com/PyCmgMagic/vector-sketch/commit/bd5d94298926e47eef679234d6cb2970cf184046) |
| 第四成员 | 队员3 | 为文档校验和属性输入增加坐标及尺寸范围限制，处理极大数值造成的连线计算卡顿。完善空画布绘制与拖入引导，调整通知位置和导入错误提示。 | [坐标与尺寸校验 `4a9c9dc`](https://github.com/PyCmgMagic/vector-sketch/commit/4a9c9dcbc0f8d789bce50a2b1a9d9e866e7e6271) · [空画布引导 `5951633`](https://github.com/PyCmgMagic/vector-sketch/commit/5951633136181acbcf00f10d73c5241920f2a3c2) · [通知位置 `aea639a`](https://github.com/PyCmgMagic/vector-sketch/commit/aea639a6980211aa582ea24f0f008d21678a7110) · [错误提示 `a82bb61`](https://github.com/PyCmgMagic/vector-sketch/commit/a82bb61700da1170082b6e3f3e9199f4a1c6a825) |
