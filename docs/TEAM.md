# 赛道一成员排名与核心编码分工

VectorDraft · 图构参加原创赛道赛题 2，轻量级矢量绘图／示意图工具。

排名由团队确认。核心编码分工依据已推送至 main 的代表提交归纳，核对至 4a9c9dc。

| 参与排名 | 队内角色 | 核心编码分工 | 代表 Git 提交 |
| --- | --- | --- | --- |
| 第一成员 | 队长 | 实现图形模型、文档校验与撤销历史，搭建 SVG 画布和指针交互，完善缩放与旋转反馈。 | [模型与历史 `3afb83a`](https://github.com/PyCmgMagic/vector-sketch/commit/3afb83aa9d54eec663639be739b36c9e6104f038) · [画布交互 `e2ee6be`](https://github.com/PyCmgMagic/vector-sketch/commit/e2ee6be7dfc88851d52c3b6d45bec6f9e0266e59) · [缩放旋转 `f642145`](https://github.com/PyCmgMagic/vector-sketch/commit/f6421459bb4b62e131872d2ccd88a75bba561eaf) |
| 第二成员 | 队员1 | 实现可编辑的 Mermaid 流程图导入，改进正交连线分道与标签布局，支持插入图片、拖放和粘贴截图。 | [Mermaid 导入 `bfb9505`](https://github.com/PyCmgMagic/vector-sketch/commit/bfb95058b1de52e45c1843415885f52c4d165565) · [连线分道 `43793ab`](https://github.com/PyCmgMagic/vector-sketch/commit/43793ab1530b585ce5810701298898639640bc14) · [图片导入 `16832fc`](https://github.com/PyCmgMagic/vector-sketch/commit/16832fc7c43a20034115034db1852a52a8e1e9a7) |
| 第三成员 | 队员2 | 实现各标签页的自动草稿隔离、拖入项目文件打开画布，以及批量插图的单步撤销和重做。 | [草稿隔离 `6f80f80`](https://github.com/PyCmgMagic/vector-sketch/commit/6f80f80df0893d3f8bd568b217b08cda8f6b47b4) · [文件拖入 `20b548e`](https://github.com/PyCmgMagic/vector-sketch/commit/20b548ee00ee5cfe143f9ff9596fb0cf05170ee1) · [批量插图 `bd5d942`](https://github.com/PyCmgMagic/vector-sketch/commit/bd5d94298926e47eef679234d6cb2970cf184046) |
| 第四成员 | 队员3 | 为文档校验和属性输入增加坐标及尺寸范围限制，处理极大数值造成的连线计算卡顿。完善空画布绘制与拖入引导，调整通知位置和导入错误提示。 | [坐标与尺寸校验 `4a9c9dc`](https://github.com/PyCmgMagic/vector-sketch/commit/4a9c9dcbc0f8d789bce50a2b1a9d9e866e7e6271) · [空画布引导 `5951633`](https://github.com/PyCmgMagic/vector-sketch/commit/5951633136181acbcf00f10d73c5241920f2a3c2) · [通知位置 `aea639a`](https://github.com/PyCmgMagic/vector-sketch/commit/aea639a6980211aa582ea24f0f008d21678a7110) · [错误提示 `a82bb61`](https://github.com/PyCmgMagic/vector-sketch/commit/a82bb61700da1170082b6e3f3e9199f4a1c6a825) |

[开发文档](DEVELOPMENT.md) · [项目演示](demo.mp4)
