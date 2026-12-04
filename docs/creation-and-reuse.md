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
