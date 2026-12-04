# 字体与排版

面向课程和工程示意图的编辑工作台，字体采用清晰、紧凑的技术工具风格。沿用现有强调色和浮动面板，通过中文可读性、数字对齐和层级建立秩序。

## 字体角色

| 角色 | 字体 | 处理 |
| --- | --- | --- |
| 界面英文、名称、按钮 | IBM Plex Sans Variable | 正文 400，标题 550–600；使用自然字距 |
| 界面中文 | Noto Sans SC Variable | 覆盖中文标签及中英混排，保持相同的字号与字重体系 |
| 数值、HEX、缩放、快捷键、变换反馈 | IBM Plex Mono | 400／500，等宽数字；字号 11–12px |
| 画布、行内编辑、导出文字 | 现有 `sans / serif / mono` 字体栈 | 字体键、文字、布局算法和文件格式保持兼容 |

英文采用 [IBM Plex](https://github.com/IBM/plex)，中文采用 [Noto Sans SC](https://github.com/notofonts/noto-cjk)。构建资源由锁定版本的 Fontsource 包提供：Plex Sans Variable 5.3.0、Plex Mono 5.3.0、Noto Sans SC Variable 5.3.1。字体均按各包附带的 SIL Open Font License 1.1 使用；完整许可保存在 `public/fonts/licenses/`，构建输出也包含这些文件。[Fontsource 自托管说明](https://fontsource.org/fonts/noto-sans-sc/use)

## 字号层级与实现

| 界面层级 | 字号／行高 | 字重 |
| --- | --- | --- |
| 面板标题 | 14／22px | 600 |
| 文档标题 | 14／20px，窄屏 13px | 550 |
| 字段、菜单、绘图设置 | 13px，控件保持现有高度 | 400–500 |
| 分组与折叠标题 | 12／18px | 500–550 |
| 次要信息、数据 | 11–12px | 400 |

`src/styles/typography.css` 集中声明字体资产、Tailwind 的 `--font-sans / --font-mono` 和少量排版角色类。body、表单、快捷键与 HUD 复用同一套字体变量，避免局部 `font-sans` 回到另一套默认字体。中文和英文不加全局字距，SVG 不继承界面专用字体特性。

字体文件随应用构建并通过同源地址提供，运行时不访问 Google Fonts 或外部字体 CDN。Noto 按 Unicode 字符范围分包，浏览器仅请求用到的字集；`font-display: swap` 与系统字体回退保证加载失败时仍可阅读和操作。1440×900 空文档首屏实测为 9 个字体请求、441,328 bytes（约 431 KiB）；该值随可见文字变化。后续可复用浏览器缓存。

## 可视字体选择

属性面板和绘图设置共用 `FontFamilyPicker`：三列卡片用作品的实际字体栈展示「Aa 字」，名称使用界面字体。原生 radio 提供选中状态、Tab 焦点和方向键切换，触屏可点整张卡；字号独立放在下一行，避免窄栏控件拥挤。

作品仍沿用原来的三种字体键与设备字体栈。页面 web 字体不会被独立 SVG／PNG 自动继承，因此本轮没有把界面字体悄悄应用到旧作品。字体卡选择会通过原 Store 更新对象并记入撤销；绘图偏好继续独立保存，实际新增文字采用所选字体。

## 验证

`scripts/typography.cjs` 通过正常菜单、字体卡、键盘、绘图、下载与打开文件执行，检查：

- web 字体实际加载且请求同源，数字字段与界面字体一致。
- 卡片选择、焦点、撤销重做、旧文件保存复开及 SVG／PNG 字体兼容。
- 绘图预设作用于新对象，375px 深浅色布局、滚动后字号与主操作可达。
- 阻断字体请求后，回退字体仍可完成编辑；每页下载数受控。

运行 `pnpm build` 后执行 `node scripts/run-acceptance.cjs typography.cjs`；完整入口为 `pnpm test:browser`。截图写入 `test-results/typography/`。
