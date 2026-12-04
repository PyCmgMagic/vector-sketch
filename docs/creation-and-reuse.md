# 创建与复用设计

## 节点类型转换

修改流程图时，节点的含义可能从「处理」变为「判断」或「数据存储」。通过属性面板「图形类型」或命令菜单「转换」直接换轮廓，避免重建对象、重新输入标签和绑定连线。

仅六种普通形状参与转换：矩形、椭圆、菱形、数据库圆柱、平行四边形、文档卡片。保留 ID、名称、文字、外观、位置、大小、旋转、分组、Frame 成员关系与未知扩展字段；移除旧形状专用参数，新矩形圆角为 0，新平行四边形斜率为 0.16。Frame 是容器，不参与普通节点转换。

`core/model/shapeConversion.ts` 只处理单个节点转换；`commands/shapeCommands.ts` 负责当前选区、锁定／隐藏和编辑事务检查，统一调用 Store 的 `updateElements`。属性面板和六项命令复用同一动作，连线端点同步与历史记录继续由 Store 维护。混合选区只改变可编辑普通节点；转换为当前类型不增加历史。

验收覆盖六种轮廓互转、内容与关系保留、锚点重算、混合选择、单步撤销重做、文件保存复开、SVG 输出以及窄屏深色入口。运行：

```sh
pnpm exec vitest run src/__tests__/shapeConversion.test.ts src/__tests__/editorCommands.test.ts
pnpm build
node scripts/run-acceptance.cjs shape-conversion.cjs
```

## 个人组件查找与更新

个人组件按名称搜索，忽略大小写并规范化全角字符，保留原有排序。搜索框显示匹配数量，空结果与组件库为空分别处理；清空后焦点回到输入框。

选中新版子图，点击目标卡片的「用选区更新」。确认浮层展示目标名称、对象数量变化和替换影响；打开时捕获选区快照，确认后保留组件 ID 和名称，只更新内容与时间。更新不修改已插入的实例，也不进入画布撤销历史。正在编辑的手势事务不能保存或更新组件。

`core/fragments/componentLibrary.ts` 提供名称查询，`useComponentLibraryStore.replace` 负责校验与持久化。新记录先通过片段校验和现有存储检查，写入成功才发布状态。确认保留打开时的组件记录，拒绝另一个标签页已修改的版本；存储失败保留原组件。现有组件包版本不变。

`PersonalLibrary` 复用 `LibraryPopover`，确认、取消、Escape 和外部点击保持原有收回与焦点管理。更新已有保存内容前的影响说明保留，其余操作通过控件分组和名称表达。

验收包括真实第二标签页同步、过期确认拒绝、拖拽期间禁用、刷新后插入更新内容、原实例独立、画布单步撤销、375px 深浅色、键盘及减少动态效果：

```sh
pnpm exec vitest run src/__tests__/componentLibrary.test.ts
pnpm build
node scripts/run-acceptance.cjs library-management.cjs
```

## 按工具记忆绘图偏好

「更多工具 → 绘图设置」提供工具选择、真实元素预览、颜色／线宽／线型／字体、采用当前单选对象样式、恢复工具默认，以及开始绘制。更多菜单直接提供所有特殊形状工具，并用当前工具图标显示激活状态。

偏好按工具保存，只包含外观、字体、兼容的圆角与连线参数。修改某项控件只记录该字段，避免改字号时无意固定墨水色；「采用选中样式」则显式捕获源对象的兼容外观。身份、名称、标签内容、位置、大小、旋转、连线绑定、图片内容和扩展数据不进入预设。复制、模板、组件插入与文件导入沿用各自的数据。

`core/styles/drawingPreferences.ts` 负责白名单、校验、捕获与应用，字体字段允许独立设置；`useDrawingPreferencesStore` 保存到 `vectordraft:drawing-preferences:v1`，不修改编辑器文档或历史。非法存储条目逐工具丢弃；浏览器无法保存时保留会话设置，并在浮层提示。

预览和指针新建统一调用 `components/Canvas/createDrawingElement.ts`：先创建模型，文本和线类采用与纸张相适应的默认墨水，再覆盖显式预设。纸色计算复用画布已有的 CSS 颜色解析与透明背景合成。选择颜色优先于自动墨水；形状原有成套配色保持不变。

连续绘制默认开启以兼容现有用法。关闭后，只有成功创建形状、笔迹或新连线才切回选择；无效点击、取消、移动对象或调整已有连线不触发切换。文字继续使用原来的单次编辑流程。先完成绘制事务，再切换工具，一次撤销只移除本次新建对象。

浮层复用 `AnchoredPopover` 的入口展开、反向收回、Escape／外部点击、焦点与减少动态效果。主操作使用独立的面板按钮尺寸，避免手机工具栏的紧凑宽度影响。预览、控件和开始绘制使用稳定的可访问名称。

```sh
pnpm exec vitest run src/__tests__/drawingPreferences.test.ts src/__tests__/drawingCreation.test.ts src/__tests__/canvasOverlayColors.test.ts
pnpm build
node scripts/run-acceptance.cjs drawing-preferences.cjs
```

浏览器验收通过正常菜单、鼠标绘图、文件下载复开、刷新和纸色控件检查：偏好独立、采用样式不复制内容、按工具区分、单次／连续与取消、恢复默认、箭头端头、自动墨水、窄屏深色、键盘焦点及减少动态效果。全量回归仍覆盖原有文件、导出、剪贴板、模板、手势与排版流程。
