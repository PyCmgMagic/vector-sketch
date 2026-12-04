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
