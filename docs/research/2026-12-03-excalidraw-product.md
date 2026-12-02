# Excalidraw 能力核对与 VectorDraft 可借鉴方向

研究日期：2026-12-03（资料核对跨越 12 月 2 日至 3 日）。任务为只读产品与源码研究；除本文件外未修改应用文件，未运行应用测试，未提交或推送。本报告的“已存在”表示在指定提交的源码中存在，不等于本次已通过浏览器验收。

## 1. 基线与证据口径

| 对象 | 本次核对基线 | 使用方式 |
| --- | --- | --- |
| Excalidraw 上游 | fork 声明的基准 `30a4c631a5e4ffc1c1f9dab6a54b6dca495bc676` | 判断参赛增量是否为上游原有能力 |
| Excalidraw fork 早期采样 | `672a1cd9f57ccbcb21a089362cd5836b794e451c` | 本报告大部分核心能力链接的固定采样来源；保留便于复核，不表示最新 HEAD |
| Excalidraw fork 当前整合 | `b1c942b9b081649b49c359732c7f904def1b0aed` | 收尾重新读取该 HEAD 的 README、DEVELOPMENT 及工作区状态，交付状态按此更新 |
| 本地 VectorDraft | `d57575fe7a35c44393001a0f32dc6610700d2eaf` | 用已提交 README 和对应模块核对，防止把已完成功能重新列为缺口 |
| fork 远端 master 历史采样 | 早期 `git ls-remote origin refs/heads/master` 返回 `b1224b4feed965286281e1d0ed006c35fb7d3014` | 仅记录早期远端指针，不代表当前远端；未据此比较提交祖先关系。不能凭网页 README 判断远端落后 |
| 官方在线资料 | 研究日访问官方 GitHub、文档、博客及定价页 | 表示当日官方说明；与本地基准不同的能力需另做版本核对 |

早期采样时 fork 存在大量 staged/unstaged 改动；收尾时另一开发线程已完成整合，当前 HEAD 为 `b1c942b9`，`git status --short` 仅显示未跟踪的 `output/`。本文保留 `672a1cd9` 核心代码链接作为早期固定证据，当前功能与验证声明另引用整合提交。已阅读 fork 根目录 AGENTS.md。官方 `docs.excalidraw.com` 当前重定向至 `plus.excalidraw.com/docs/sdk`，页面仍明确是开源 SDK 文档；域名包含 Plus 不表示该文档所述编辑器能力收费。[官方 SDK](https://plus.excalidraw.com/docs/sdk)

## 2. 必须分开的四层产品能力

| 层次 | 已核对的能力 | 不应据此推断 |
| --- | --- | --- |
| 开源编辑器 / npm SDK | 基本图形、箭头绑定与正交箭头、Frame、文本、图片、库、链接、网页嵌入、搜索、命令面板、PNG/SVG/JSON 导出；可通过 props、动作和 API 扩展 | 安装 React 组件后就获得生产协作后端、云空间、账号或商业权限管理 |
| 开源网站宿主 `excalidraw-app` | 浏览器自动保存、PWA、分享链接、实时协作及端到端加密、网站 AI 入口；协作连接 Socket.IO 服务，图片与场景另有服务存储逻辑 | 所有宿主能力都包含在 SDK 中，或本地部署不用配置服务就自动得到全部云能力 |
| 商业 Excalidraw+ | 官方定价页列出云端多场景/文件夹、访问控制、演示、评论、Frame 的 PDF/PPTX 导出、团队管理、REST API/MCP 等 | 把这些商业完整流程写成原开源基准已免费实现；也不能反向把 Frame、普通库、绑定箭头说成付费能力 |
| 用户赛道二 fork | 当前整合版有本地 Frame 演示、双屏演讲、批注、完整项目包与项目隔离、按 Frame 审阅和报告、原生导入前 SDK 钩子、原生文件携带批注及 fork 中英文词条 | 这是 Plus 实现代码、实时评论协同、通用版本历史，或能自动合并多人画布改动 |

证据：[上游 README 按编辑器/网站分列](https://github.com/excalidraw/excalidraw)、[宿主 Portal 加密及 socket](https://github.com/PyCmgMagic/excalidraw/blob/672a1cd9f57ccbcb21a089362cd5836b794e451c/excalidraw-app/collab/Portal.tsx#L35)、[官方 Plus 定价能力表](https://plus.excalidraw.com/pricing)、[开源自托管边界](https://plus.excalidraw.com/docs/self-hosting/excalidraw-open-source-selfhosting)、[fork 当前整合 README](https://github.com/PyCmgMagic/excalidraw/blob/b1c942b9b081649b49c359732c7f904def1b0aed/README.md)。

分享链接也要分清：上游 README 的只读场景快照分享，与 Plus 的云场景访问权限、可持续更新的嵌入/只读分享不是同一个承诺。没有验证服务端行为时，不将两者等同。

## 3. 不能再作为“新增功能”的现状

VectorDraft 已提交 README 已包含：个人组件库与组件包、结构化剪贴板、图片、长标签换行与适应文字、组/多选整体变换、单层显式 Frame 成员、容器导出、连线标签手动偏移、报告插图目标宽度、Mermaid flowchart 导入、多障碍物正交路由及连线分道。旧 `docs/FEATURE_GAPS.md` 中对应的缺口描述属于历史基线，不能盖过当前代码。[VectorDraft README](https://github.com/PyCmgMagic/vector-sketch/blob/d57575fe7a35c44393001a0f32dc6610700d2eaf/README.md)

Excalidraw 也早已有正交线段拖动、固定线段、文字容器、Frame 成员/裁剪、场景文字搜索和命令面板。为赛道二提出同名功能，不构成相对于该上游基准的新增贡献。实际贡献应聚焦 fork 的本地交接与审阅闭环。

## 4. 十二项可借鉴内容

下述复杂度为对 VectorDraft 现有架构的工程判断，不是工期承诺。“继续深化”表示已有主体能力，不建议重新立项实现同名功能。

### 1）可拖动、可固定、可恢复自动的正交线段

- **实际能力与证据**：Excalidraw 正交箭头有 `fixedSegments` 数据，包含线段索引及两端点；路由更新处理固定线段；测试覆盖绑定和未绑定箭头的第二段拖动。[类型](https://github.com/PyCmgMagic/excalidraw/blob/672a1cd9f57ccbcb21a089362cd5836b794e451c/packages/element/src/types.ts#L400)、[更新算法](https://github.com/PyCmgMagic/excalidraw/blob/672a1cd9f57ccbcb21a089362cd5836b794e451c/packages/element/src/elbowArrow.ts#L889)、[线段操作测试](https://github.com/PyCmgMagic/excalidraw/blob/672a1cd9f57ccbcb21a089362cd5836b794e451c/packages/excalidraw/tests/element/elbowArrow.test.tsx#L33)。
- **适用场景与建议**：架构图总体自动布局已经合理，但作者希望某根连线从模块上方通过。借鉴选中线后的线段中点手柄和“恢复自动”语义；不要把任意折点、曲线控制点与正交约束混成同一种编辑器。VectorDraft 已有标签偏移，这项真正增加的是路径控制。
- **复杂度/未知**：高。必须定义固定段遇到新障碍物、节点重叠、旋转、复制、组缩放时的约束与退让规则；需要穿过导入校验、撤销、片段复制和导出。是否保存相对坐标还是世界坐标，需先用几种真实图验证。
- **UX/DX/AX**：用户可以微调而保留自动路由；开发者复用现有路由入口；智能体可通过稳定字段、恢复动作及导出路径验证结果。

**关键差异**：官方路由博客明确讨论至多两个连接形状的轴对齐包围盒，并对更多中间障碍物保留限制。因此不能称 Excalidraw 已证明支持全画布任意障碍物避让，更不能用其算法直接替换 VectorDraft 当前多障碍物/分道管线。[官方路由说明](https://plus.excalidraw.com/blog/building-elbow-arrows-part-two)、[VectorDraft 障碍路由](https://github.com/PyCmgMagic/vector-sketch/blob/d57575fe7a35c44393001a0f32dc6610700d2eaf/src/core/connectors/obstacleRouting.ts)、[分道](https://github.com/PyCmgMagic/vector-sketch/blob/d57575fe7a35c44393001a0f32dc6610700d2eaf/src/core/connectors/lanes.ts)

### 2）端点重连与明确的绑定模式

- **实际能力与证据**：绑定保存目标 ID、相对位置及 `inside/orbit/skip` 模式；测试覆盖边界绑定、Alt 内部绑定、键盘修饰键即时切换、端点改绑和移动旋转目标。[绑定模型](https://github.com/PyCmgMagic/excalidraw/blob/672a1cd9f57ccbcb21a089362cd5836b794e451c/packages/element/src/types.ts#L331)、[行为测试](https://github.com/PyCmgMagic/excalidraw/blob/672a1cd9f57ccbcb21a089362cd5836b794e451c/packages/excalidraw/tests/element/elbowArrow.test.tsx#L258)
- **适用场景与建议**：先保证“把箭头从旧数据库拖到新数据库”能清楚预览目标、一次撤销，并在侧栏提供解除/改绑操作。VectorDraft 已有四侧锚点，应先核对端点重连正常入口；不要把“新增绑定”写为缺口。内部任意位置绑定仅在标注图/截图场景确有需求时开放。
- **复杂度/未知**：中到高。是否已有端点重连完整实现需主线程结合指针控制器核对；新增自由绑定还会影响避障规则。屏幕手柄、键盘替代和触摸命中范围应一并设计。
- **UX/DX/AX**：绑定意图可见；单一绑定模型减少特殊分支；关系 ID 与撤销结果可被机器检查。

### 3）Frame 归属反馈与可选裁剪，而非重写已有容器

- **实际能力与证据**：Excalidraw 在拖入/新建/调整边框时计算归属，支持目标 Frame 高亮，并有裁剪与拖出不再裁剪的测试。[Frame 模块](https://github.com/PyCmgMagic/excalidraw/blob/672a1cd9f57ccbcb21a089362cd5836b794e451c/packages/element/src/frame.ts#L464)、[交互测试](https://github.com/PyCmgMagic/excalidraw/blob/672a1cd9f57ccbcb21a089362cd5836b794e451c/packages/excalidraw/tests/element/frame.test.tsx#L223)
- **适用场景与建议**：VectorDraft 已有显式成员和容器导出；可借鉴 hover/拖动期间显示“将归入哪一个容器”及定位所属容器。是否增加自动归属或裁剪应是明确开关，保留目前“调整边框不改变成员”的稳定语义。[当前成员实现](https://github.com/PyCmgMagic/vector-sketch/blob/d57575fe7a35c44393001a0f32dc6610700d2eaf/src/core/frames/membership.ts#L4)
- **复杂度/未知**：单纯归属预览中；自动归属与裁剪高。需明确重叠 Frame、跨框连线、锁定成员、组跨框和导出边界。没有证据证明自动容器更符合本工具的课程图场景。
- **UX/DX/AX**：减少误归属；沿用现有成员函数；可以检查 `frameId` 与可见目标状态，而非根据视觉包含关系猜测。

### 4）文本的源内容、测量与布局分离

- **实际能力与证据**：Excalidraw 区分 `originalText`、渲染文本、`containerId`、自动宽度及行高；文本模块负责容器尺寸、位置和重排，换行模块专门处理 CJK 等分词。[文本类型](https://github.com/PyCmgMagic/excalidraw/blob/672a1cd9f57ccbcb21a089362cd5836b794e451c/packages/element/src/types.ts#L272)、[文本容器](https://github.com/PyCmgMagic/excalidraw/blob/672a1cd9f57ccbcb21a089362cd5836b794e451c/packages/element/src/textElement.ts#L167)、[换行](https://github.com/PyCmgMagic/excalidraw/blob/672a1cd9f57ccbcb21a089362cd5836b794e451c/packages/element/src/textWrapping.ts#L398)
- **适用场景与建议**：继续深化已有长标签能力，针对中英混排、长 URL、公式样文字、字体加载后的尺寸变化建立真实样例。VectorDraft 已共用布局函数，不需要照搬“独立文字元素再绑定容器”的整个数据模型。[当前文本布局](https://github.com/PyCmgMagic/vector-sketch/blob/d57575fe7a35c44393001a0f32dc6610700d2eaf/src/core/text/layout.ts)
- **复杂度/未知**：中。当前 VectorDraft 使用确定性字符宽度估计，需实测哪些字体/字符造成超界，再决定是否引入真实字体测量；本研究未证明已有布局存在某个可重现缺陷。
- **UX/DX/AX**：文字可读且导出稳定；布局规则集中；可用文本源、包围盒和导出结果作确定性检查。

### 5）统一选区闭包与组内编辑

- **实际能力与证据**：Excalidraw 有 `editingGroupId` 和组选区推导；“加入库”统一请求绑定文字及 Frame 成员，不靠各个按钮手工补齐依赖。[组选区](https://github.com/PyCmgMagic/excalidraw/blob/672a1cd9f57ccbcb21a089362cd5836b794e451c/packages/excalidraw/components/App.selection.ts#L36)、[加入库的选区闭包](https://github.com/PyCmgMagic/excalidraw/blob/672a1cd9f57ccbcb21a089362cd5836b794e451c/packages/excalidraw/actions/actionAddToLibrary.ts#L10)
- **适用场景与建议**：继续深化 VectorDraft 已有组内子元素选择、整体变换、锁定/显隐。统一“复制、删除、保存组件、容器导出、成组”各自应包含哪些对象的规则；根据动作语义区分“需要全部携带的数据”与“允许修改的未锁定对象”。
- **复杂度/未知**：中。不能因某个函数名称相似就假设缺陷；先检查现有片段和成员模块。组编辑中的 Esc 返回层级、重叠对象选择是否需要增强，应通过用户操作验证。
- **UX/DX/AX**：用户不会漏带文字/连线；复用闭包函数减少不一致；自动化能从选区 ID 集合预判动作影响范围。

### 6）统一命令面板

- **实际能力与证据**：Excalidraw 命令条目包含关键词、分类、快捷键、可用条件和执行函数，并复用已注册动作。代码快捷键为 Ctrl/Cmd+Shift+P 或 Ctrl/Cmd+/；早期 fork README 的 Ctrl/Cmd+K 已在当前整合 README 中改为 Ctrl/Cmd+Shift+P。[命令类型](https://github.com/PyCmgMagic/excalidraw/blob/672a1cd9f57ccbcb21a089362cd5836b794e451c/packages/excalidraw/components/CommandPalette/types.ts)、[快捷键及动作生成](https://github.com/PyCmgMagic/excalidraw/blob/672a1cd9f57ccbcb21a089362cd5836b794e451c/packages/excalidraw/components/CommandPalette/CommandPalette.tsx#L134)、[当前说明](https://github.com/PyCmgMagic/excalidraw/blob/b1c942b9b081649b49c359732c7f904def1b0aed/README.md)
- **适用场景与建议**：随着导出、Frame、个人组件和模板增加，让用户直接搜索“适应文字”“导出容器”“恢复连线标签”。菜单、快捷键和命令面板共享稳定 action ID、label、enabled 和 execute；不新增一套平行操作逻辑。
- **复杂度/未知**：中，优先级较高。需要中文同义词、焦点返回、输入法组合键、禁用原因及命令执行后的反馈。先核对现有快捷键冲突。
- **UX/DX/AX**：动作容易发现；开发者只登记一次；智能体可通过稳定命令语义和可用状态调用与验证。

### 7）全画布文字搜索与定位

- **实际能力与证据**：Excalidraw 有独立搜索侧栏、匹配片段、高亮与匹配位置导航；Ctrl/Cmd+F 打开。它不是浏览器 DOM 搜索。[搜索组件](https://github.com/PyCmgMagic/excalidraw/blob/672a1cd9f57ccbcb21a089362cd5836b794e451c/packages/excalidraw/components/SearchMenu.tsx#L83)、[搜索动作](https://github.com/PyCmgMagic/excalidraw/blob/672a1cd9f57ccbcb21a089362cd5836b794e451c/packages/excalidraw/actions/actionToggleSearchMenu.ts#L14)
- **适用场景与建议**：在大系统图里查找“身份认证”或某条边上的协议名，点击结果定位画布并可进入编辑。VectorDraft 当前图层搜索匹配元素名称、类型及类型中文名，也匹配 `group.name`，命中组名时显示该组成员；它不等价于搜索节点正文、独立文本和连线标签。[当前图层搜索范围](https://github.com/PyCmgMagic/vector-sketch/blob/d57575fe7a35c44393001a0f32dc6610700d2eaf/src/components/LayerPanel/LayerPanel.tsx#L47)
- **复杂度/未知**：中，优先级较高。首版可采用标准子串搜索；需规定隐藏对象是否显示、锁定对象能否定位、多个同名结果、撤销后结果刷新和中文输入法。未测大图索引性能，不先引入复杂搜索引擎。
- **UX/DX/AX**：无需记住位置；一个文本提取接口服务搜索与报告；结果含元素 ID、文本类型、匹配摘要，机器可稳定定位。

### 8）元素链接与图内跳转

- **实际能力与证据**：开源编辑器支持元素链接；SDK 提供 `generateLinkForSelection` 和 `onLinkOpen`，允许宿主处理元素/组链接与导航。[官方链接扩展说明](https://plus.excalidraw.com/docs/sdk/excalidraw/api/props#generatelinkforselection)、[链接 UI](https://github.com/PyCmgMagic/excalidraw/blob/672a1cd9f57ccbcb21a089362cd5836b794e451c/packages/excalidraw/components/hyperlink/Hyperlink.tsx#L118)
- **适用场景与建议**：节点链接到实验文档、源码或论文；大图中的“详见模块 B”可跳转指定 Frame。首版外链可独立交付；图内链接依赖稳定文档与元素 ID。公开可访问跨设备链接需要宿主存储，不能仅拼接本地 ID 就承诺可分享。
- **复杂度/未知**：外链低到中；图内引用中。须明确 URL 协议校验、在新标签打开的行为、删除目标的失效反馈，以及复制子图时内链是否重映射。
- **UX/DX/AX**：图与证据资料直接关联；链接逻辑集中；链接目标与失效状态可检查。

### 9）个人库的可移植片段设计

- **实际能力与证据**：Excalidraw 可把选区深拷贝进本地库，支持公共库及宿主持久化回调；但本地基准的库禁止 image、iframe 和 embeddable 元素。不能假设其库支持任意附件。[添加库项](https://github.com/PyCmgMagic/excalidraw/blob/672a1cd9f57ccbcb21a089362cd5836b794e451c/packages/excalidraw/actions/actionAddToLibrary.ts#L10)、[限制常量](https://github.com/PyCmgMagic/excalidraw/blob/672a1cd9f57ccbcb21a089362cd5836b794e451c/packages/common/src/constants.ts#L674)、[官方持久化回调](https://plus.excalidraw.com/docs/sdk/excalidraw/api/props#onlibrarychange)
- **适用场景与建议**：VectorDraft 已有个人组件和导入导出，继续共用片段校验与 ID 重映射，补足用户组件多时的搜索/分类和备份可发现性。保留本工具已支持的图片与内部连接能力，不因模仿库而主动缩减。[现有组件片段](https://github.com/PyCmgMagic/vector-sketch/blob/d57575fe7a35c44393001a0f32dc6610700d2eaf/src/core/fragments/componentLibrary.ts)
- **复杂度/未知**：搜索/分类低到中；母组件自动更新实例高，不建议顺带实现。须实测大量含图片组件的本地容量与失败恢复；不能把浏览器保存当云同步。
- **UX/DX/AX**：已有成果便于找回复用；片段入口统一；组件版本、ID 和附件完整性可验证。

### 10）可控网页嵌入：保留为后续方向

- **实际能力与证据**：Excalidraw 开源层有 iframe/embeddable 类型、URL 白名单/验证和针对网站的转换，包含 sandbox 配置；SDK 允许自定义验证与渲染。[嵌入实现](https://github.com/PyCmgMagic/excalidraw/blob/672a1cd9f57ccbcb21a089362cd5836b794e451c/packages/element/src/embeddable.ts#L179)、[官方 props](https://plus.excalidraw.com/docs/sdk/excalidraw/api/props)
- **适用场景与建议**：仅在需要边画边看实验视频或设计原型时考虑。VectorDraft 目前侧重离线报告图，先做链接即可覆盖许多场景。若引入嵌入，应有明确进入交互/退出交互方式和导出占位图。
- **复杂度/未知**：高且持续维护。网站 CSP、登录状态、离线失败、浏览器安全策略、画布事件争抢、导出截图/占位都需定义。本次未验证任一网站在当前环境可嵌入，不将识别 URL 等同于嵌入成功。
- **UX/DX/AX**：仅在可预测失败反馈和稳定占位存在时才提升体验；否则第三方页面会破坏可重复验证。

### 11）PNG/SVG 中可选嵌入可编辑源数据

- **实际能力与证据**：Excalidraw 导出代码可在 SVG metadata 或 PNG metadata 中保存序列化场景，使图像可重新导入编辑。这与普通截图不同。[SVG 元数据](https://github.com/PyCmgMagic/excalidraw/blob/672a1cd9f57ccbcb21a089362cd5836b794e451c/packages/excalidraw/scene/export.ts#L1082)、[PNG 元数据选项](https://github.com/PyCmgMagic/excalidraw/blob/672a1cd9f57ccbcb21a089362cd5836b794e451c/packages/excalidraw/scene/export.ts#L1293)
- **适用场景与建议**：报告图片发给同学后，还能继续修改节点和连接。VectorDraft 已支持 JSON 文件和图片导出，可增加显式“包含可编辑数据”选项，保留普通导出；选区导出只能携带经过依赖闭包清理的对应源数据。
- **复杂度/未知**：SVG 中；PNG 中到高。需要识别版本、大小限制、数据校验以及正常文件入口的导入回路；第三方压缩/文档软件可能删除 metadata。若只导出局部，不应无意携带画布其他内容。不能宣称放进 Word 后再取出仍一定可编辑。
- **UX/DX/AX**：交接一个文件即可继续编辑；复用原生 serializer；导出后重新导入并比较结构可形成强验证。

### 12）从键盘与结构化数据进入同一编辑模型

- **实际能力与证据**：Excalidraw Ctrl/Cmd+方向键创建相连节点；Alt+方向键主要按视觉方向和距离选择下一个节点，候选近似并列时才优先考虑出边/入边关系，不能称为严格沿连接拓扑导航。Skeleton API 可用简化声明创建图形/文字/绑定箭头。官方当前 Mermaid 转换器可输出多类可编辑图，但这不证明本地锁定依赖具备同样版本能力。[键盘入口](https://github.com/PyCmgMagic/excalidraw/blob/672a1cd9f57ccbcb21a089362cd5836b794e451c/packages/excalidraw/components/App.flowchart.ts#L99)、[当前方向导航算法](https://github.com/PyCmgMagic/excalidraw/blob/b1c942b9b081649b49c359732c7f904def1b0aed/packages/element/src/flowchart.ts#L453)、[Skeleton API](https://plus.excalidraw.com/docs/sdk/excalidraw/api/excalidraw-element-skeleton)、[当前 Mermaid 文档](https://plus.excalidraw.com/docs/mermaid-to-excalidraw)
- **适用场景与建议**：VectorDraft 已有节点四侧 `+` 和 Mermaid flowchart 导入；先让键盘延伸、点击延伸、模板导入共享同一事务和 ID/绑定创建规则，再提供稳定的声明式批量创建接口。扩展 Mermaid 应逐种类型定义可编辑映射，不以导入图片冒充可编辑节点。
- **复杂度/未知**：键盘接入中；规范化批量接口中；更多图类型高。需核对快捷键冲突、中文输入法、输入校验、原子失败/撤销语义及格式兼容。不是本轮加入 AI 聊天和云 MCP 的理由。
- **UX/DX/AX**：熟练用户可连续绘图；所有入口使用同一创建动作；智能体输出稳定声明并读取错误与结果 ID，避免模拟像素拖动。

## 5. 赛道二 fork 的已有价值与整合状态

早期提交 `672a1cd9` 的 `presentation/`、`comments/`、`projects/`、`review/` 已分别实现演示、批注、项目包与页级审阅，当前整合提交 `b1c942b9` 继续包含这些能力；上游基准 `AppSidebar.tsx` 对 Presentation/Comments 只是 Plus 推广入口。这使 fork 的本地“绘图—演示—离线反馈—继续修改”流程确实具有增量价值。[上游基准侧栏](https://github.com/excalidraw/excalidraw/blob/30a4c631a5e4ffc1c1f9dab6a54b6dca495bc676/excalidraw-app/components/AppSidebar.tsx)、[早期项目包证据](https://github.com/PyCmgMagic/excalidraw/blob/672a1cd9f57ccbcb21a089362cd5836b794e451c/excalidraw-app/projects/projectBundle.ts)、[早期按页归属证据](https://github.com/PyCmgMagic/excalidraw/blob/672a1cd9f57ccbcb21a089362cd5836b794e451c/excalidraw-app/review/frameReview.ts)

已提交项目包携带元素、图片、演示元数据与批注；本地项目以文档标识隔离。README 明确本地包不合并双方画布修改，同一文档多标签编辑没有冲突合并。适合借鉴的是“数据一同带走”和保存状态；赛道一无需同时复制整套演示审阅工作台。

早期尚在工作树中的独立 `PresenterWindow.tsx`、拆出的 `SlideThumbnail.tsx`、`SceneFileCommentsOption.tsx`、`.excalidraw` 内携带批注、附加数据恢复、fork 中文词条及相关测试修订，现已纳入 `b1c942b9`，不能再称未提交。当前 README 已说明双屏演讲、原生文件批注交接与中英文支持，并修正命令面板快捷键；当前工作区仅有未跟踪 `output/`。[当前 README](https://github.com/PyCmgMagic/excalidraw/blob/b1c942b9b081649b49c359732c7f904def1b0aed/README.md)

**验证来源边界**：当前 DEVELOPMENT 声明于 2026-12-03 完成应用与核心包回归（179 个文件、3220 项通过，47 项跳过、1 项 todo），随后应用回归 243 项通过及 SVG 重导入修复的项目管理器回归 33 项通过，并记录类型/格式检查、生产构建及 Chromium 桌面/手机、主题、语言、键盘和减少动态效果检查。不同轮次不可重复累计。以上是对该提交文档的转述，本研究未重跑这些测试或独立复验浏览器结果。[当前验证记录](https://github.com/PyCmgMagic/excalidraw/blob/b1c942b9b081649b49c359732c7f904def1b0aed/docs/DEVELOPMENT.md#7-验证记录)

## 6. 不适合照搬的部分

1. **不复制整个 Excalidraw 内核来“增强原创性”**：可学习交互和数据不变量；原工具已有独立 SVG 模型和报告图工作流。移植大型源码会引入历史兼容、渲染和状态体系，并增加依赖与维护负担。引用代码时仍须保留 MIT 许可与来源，不把复用描述成原创算法。
2. **不以自动 Frame 归属覆盖现有显式关系**：两种模型都有合理场景；直接更换会使旧项目在移动/缩放后产生不同结果。先做可见预览、明确开关和版本迁移。
3. **不照搬手绘审美和所有工具按钮**：VectorDraft 的标准线条、协议标注、灰度报告输出已有清晰用途。继续减少装饰文案，保持主操作位置稳定，菜单与轻浮层复用既有动画、焦点和 reduced-motion 规则。
4. **不把库当联动组件系统**：保存/插入可编辑副本，与母组件版本更新、实例覆盖和全局同步是不同模型；后者复杂度明显更高。
5. **不把协作当加一个开关**：Excalidraw 宿主有通信、加密、场景协调、图片存储与失败恢复；VectorDraft 离线编辑不必为功能对齐而引入账号、权限、冲突协议和运维。
6. **不把 Plus、开源宿主和 npm API 混成一个产品**：网站 AI、商业云 REST/MCP、SDK `updateScene` 各自依赖与适用边界不同。服务价格和额度变化快，本报告不据此做付费选择。
7. **不先承诺嵌入、PDF/PPTX 或多人演示**：这些对报告图编辑的收益尚未证实，而赛道二已承担演示审阅方向。优先验证使用频率和真实交接需求。

## 7. 建议交给主线程的取舍

较适合赛道一近期验证：**场景文字搜索、轻量命令面板、键盘节点延伸**，并核对端点重连的现有入口。主线程另行核对的样式复制可以与搜索共同作为短周期改进。适合单独设计后实施：**受控正交线段编辑、图片附带可编辑源数据、稳定声明式批量接口**。文本、Frame、选区和个人库以真实样例深化现有能力。网页嵌入、云协作、完整演示审阅留待需求成立。

若将 VectorDraft 的 PNG 插入赛道二开展演示与审阅，Excalidraw 得到的是图片对象，不会恢复 VectorDraft 节点、连接关系和 Frame 成员。可编辑结构互转需要单独设计 schema 映射，不属于现有图片导出能力。

实现前统一验收：正常菜单/快捷键/指针入口可完成任务；一次动作对应一次可预期撤销；保存重开、复制与组件包不丢关系；画布与 SVG/PNG 结果一致；键盘、触摸替代操作、深浅主题和减少动态效果可用。上述是建议的后续验收范围，本研究没有执行这些验收。
