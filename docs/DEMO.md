# 2026-12-05 实机演示

[观看视频](demo.mp4) · [中文字幕](demo.srt) · [示例项目](demo/设备借用流程.vdraft.json) · [SVG 成品](demo/设备借用流程.svg) · [PNG 成品](demo/设备借用流程.png)

本片重新录制于 2026 年 12 月 5 日，应用版本为 `618f8226e195cc9b027507fc1a59bdb5d95a50b1`。时长约 3 分 15 秒，大小 7.27 MB，包含 14 段中文字幕。使用生产构建，在独立 Chromium 浏览器中从空白画布完成设备借用流程图；替换 12 月 2 日的旧演示。片中图形、项目文件和导出图片均由实际操作生成。[录制版本与检查记录](demo/recording.json)

## 内容

1. 绘制矩形、双击标注、应用成套绘图配色。
2. 从节点四侧延伸下一步，保留绑定箭头；切换为判断和数据库图形。
3. 添加退回分支与连线条件，选择字体并调整字号。
4. 拖动节点观察箭头跟随，演示缩放、旋转及撤销重做。
5. 使用命令菜单查找画布文字，切换界面强调色。
6. 下载项目文件，新建空白文档，再打开刚下载的文件。
7. 导出 SVG 与指定 1600px 宽度的 PNG。

视频使用 1920×1000 的实际界面画面，加 80px 独立字幕栏，成品为 1920×1080、30fps、H.264 MP4。配有中文字幕，无配音和背景音乐。录制只添加跟随真实鼠标事件的光标和点击标记，不修改应用状态、不注入 Store 或预设草稿。

## 复录

按 README 安装依赖，并执行：

```sh
pnpm exec playwright install chromium
pnpm build
pnpm exec vite preview --host 127.0.0.1 --port 3000
```

在另一个终端运行：

```sh
node scripts/record-demo.cjs http://127.0.0.1:3000
```

脚本输出原始 WebM、字幕时间轴、录制版本及实际下载文件，路径会打印到终端。原始素材放在仓库外的 `../output/playwright/2026-12-05-demo-track1/`，不加入代码仓库。`--rehearsal` 用于加速排练，排练素材不作为正式演示视频。

安装带 `libx264` 和 `libass` 的 FFmpeg，并使 `ffmpeg`、`ffprobe` 可从 PATH 调用，也可设置 `FFMPEG_PATH`、`FFPROBE_PATH`。按录制输出中的 `recording.json` 读取 `clipStart` 与 `clipEnd`，执行：

```sh
node scripts/render-demo.cjs --input <原始WebM> --timeline <timeline.json> --output <成品.mp4> --clip-start <clipStart> --clip-end <clipEnd> --evidence <本地检查目录>
```

合成器裁去加载阶段，保留正常速度的操作，生成烧录字幕、独立 SRT、媒体信息及抽查帧，并完整解码成片检查损坏。Windows 字幕使用本机 Microsoft YaHei；不分发系统字库。FFmpeg 仅作为录制工具，不是应用运行依赖，也不随项目分发。[FFmpeg](https://ffmpeg.org/)

## 验证范围

- 录制使用真实菜单、鼠标、键盘、文件选择与下载入口。
- 保存并重开后逐字段比较元素和分组一致；六个节点与五条绑定箭头保留。
- 实际 SVG 含有图中文字，PNG 文件宽度确认为 1600px。
- 录制过程没有未捕获的浏览器异常。
- 视频通过完整解码及关键画面检查，字幕和界面分区显示。

本轮更新的是演示材料与复录脚本，没有修改应用功能；此前的单测和浏览器验收记录见 [开发文档](DEVELOPMENT.md)。录制脚本、字幕整理和技术检查由 Codex 辅助完成，不将其记为参赛成员本人的人工验收。
