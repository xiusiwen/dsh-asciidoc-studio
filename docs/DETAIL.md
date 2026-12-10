# AsciiDoc Studio

在 Harness 侧边栏打开一个完整的 AsciiDoc 工作台：左边写、右边实时看，图表、PDF、AI 生成都在同一面板里完成。

## 为什么值得装

- 不用离开 Harness 就能写技术文档；Kroki 全家桶 + draw.io + 一键 PDF + AI 起草，基本替代 VS Code 的 AsciiDoc 插件组合。
- Kroki 地址可配置，默认公共 kroki.io，内网可换自建服务；draw.io 完全离线渲染，不需要 diagrams.net 账号或外网。
- 预览与 PDF 都做了中文优化：Noto CJK 字体栈、代码块、表格和加粗样式不塌。

## 新版本亮点

- **AI 写作**：选中预设或直接提要求，文档流式生成进编辑器，弹窗内可见进度，随时可停止或撤销。
- **PDF 预览**：生成即弹窗预览，支持新窗口打开和下载，默认保留标题页脚样式。
- **draw.io 直嵌**：`[drawio]` 块直接渲染为可缩放 SVG；也支持引用 `.drawio` 文件。默认内置 viewer 离线渲染；设置里可填自建 draw.io 地址（按 wiki.js 约定加载 `/js/viewer-static.min.js`）。
- **项目管理**：打开/新建项目都带系统目录选择器（两栏 + 面包屑，单击选中、双击或行尾 › 进入，不自动展开），打开项目自动载入项目文档，路径按项目根解析；最近项目一键切换。
- **自动保存**：保存过的文件在「设置 → 自动保存间隔」到达后静默写回（默认 20 秒，0 关闭）；冲突（`FS_STALE_VERSION`）时停止自动写并弹出冲突处理，状态栏显示最近一次自动保存时间。
- **Git**：初始化、状态、差异、暂存、提交、最近提交，全部在面板里完成，状态栏显示分支和改动数。
- **画图即插即用**：源码面板「+ draw.io 图」按钮打开配置的 draw.io 服务器嵌入编辑器（默认 `https://embed.diagrams.net`），走 embed 协议画完自动插入 `[drawio]` 图块；支持直接插入空白图块或新窗口画图。
- **AI 选模型**：写作弹窗可选服务提供方与具体模型，选择会记住；默认仍用会话默认模型。
- **安全的文件操作**：打开自动列出工作区内的 `.adoc`，保存/另存为受工作区沙箱约束，只读模式拒绝保存，保存带版本校验与冲突处理，长度与路径全部校验。

## 安装后怎么用

> 首次安装后需要**重启 dsh web 进程**（Host 路由和客户端 bundle 只在进程启动时加载），再强制刷新页面。

点击左侧「AsciiDoc 工作台」图标 → 编辑左侧源码 → 右侧实时预览 → 工具栏「AI 写作」生成初稿（可停止/撤销）→ 「另存为」落盘 → 「生成 PDF」导出预览。

## 配置

设置面板里可以修改 Kroki 服务器地址（默认 `https://kroki.io`）和 draw.io 服务器地址（留空=内置 viewer），可「测试 Kroki 连接」，保存后立即生效。PDF 与 draw.io 使用本机 Chromium，如未安装可设置 `DSH_CHROMIUM` 或 `CHROME_PATH`；设置面板会显示是否找到 Chromium。

## 新建 / 保存位置 / 项目目录树（0.4.2）

- 「新建」会弹出「选择保存位置」对话框：先选目录（单击选中、双击或 › 进入，不自动展开），再填文件名；确认后立即创建空 `.adoc` 并开始编辑，后续修改交给「自动保存」。当前文档有未保存修改时先弹应用内确认框（不再用 `window.confirm`，避免浏览器/宿主屏蔽原生对话框后按钮看起来没反应）。
- 「保存」「另存为」共用同一对话框，目录可以任选系统路径；保存到当前项目根内时按相对路径写回，项目外目录会作为新的文档根目录保存。
- 工具栏新增独立「新建项目」按钮；编辑器上方「目录」按需加载项目目录树（走 `/api/fs/list`，单击文件夹展开、点 `.adoc` 打开）。
- 修复：客户端探测宿主版本时把 `/models` 拼成了 `/asciidoc-studio/models`（应为 `/api/models`），导致误报「宿主插件还是旧版本 / 404」。
- 修复：目录选择器的空状态元素误用了预览层的 `.adstudio-empty`（`position:absolute; inset:0`），全屏覆盖并拦截了下方的「保存到这个目录」按钮点击；已改为专属 `.adstudio-picker-empty`。

## 对标 VS Code AsciiDoc 扩展（0.5.0）

参考 `asciidoctor/asciidoctor-vscode` 的命令与交互（`toggleBold` / `toggleItalic` / `toggleMonospace`、`showPreview` / `showSource`、Outline、`scrollPreviewWithEditor` / `scrollEditorWithPreview`、`showCheatSheet`），在面板内做了对应实现：

- **格式工具条**（源码面板顶部）：`B` / `I` / `M` 包裹选区并支持再次点击取消（选中文字为空时插入占位并选中，直接输入即可替换）；标题级别下拉把当前行改成 `=`、`==` … `======`；无序/有序列表按行加 `* ` / `. `（再点一次去掉）；链接、表格骨架、代码块、`NOTE:` 提示块一键插入。快捷键 Ctrl+B / Ctrl+I / Ctrl+M，和 VS Code 一致。
- **文档大纲**：直接从源码解析标题（跳过 `----` / `....` 代码块，不依赖渲染结果），按层级缩进；点击跳到该行并把光标放到行首；光标停在哪一节，右侧预览对应标题会加高亮描边（按标题出现顺序映射到预览 DOM，而不是靠文本匹配，避免编号/内联格式导致对不上）。
- **双向滚动同步**：默认开启，源码滚动按比例带动预览，预览滚动也按比例带动源码；程序化滚动有 160ms 抑制窗口避免互相触发；按钮可关闭，状态存 `localStorage: adstudio:sync:v1`。为实现同源读取，预览 iframe 的 sandbox 增加 `allow-same-origin`（仍然没有 `allow-scripts`，预览里的脚本不会执行，无法借此逃出 sandbox）。
- **视图模式**：工具栏「分栏 / 源码 / 预览」对应 VS Code 的 `showPreviewToSide` / `showSource` / `showPreview`；单栏模式下面板占满宽度，拖拽分隔条只在分栏模式出现。
- **语法速查**：内置标题、强调、列表、链接、图片、表格、代码块、提示块、Kroki、draw.io、文档属性、注释的写法，就是 VS Code 扩展的 cheat sheet。

### 顺带修掉的布局问题

- 宽对话框不再固定 `height: 86vh`：目录选择器、保存、新建项目等弹窗按内容收缩（实测 900px 视口下的目录选择器约 526px 高，footer 紧贴列表下方），只有 PDF 预览和 draw.io 编辑器保留整屏高度（`.adstudio-modal.full`）。
- 所有对话框标题栏右侧新增关闭 ×（Esc 仍然可用）；没有 footer 的对话框不再渲染一条空的 footer 分隔线。
- 目录列表固定高度 `min(46vh, 340px)`，翻目录时对话框高度不再跳动。

## Kroki 图表渲染修复（0.5.1）

- **本地 mermaid**：新增 `lib/mermaid.js`，用内置 `mermaid`（12.x）+ headless Chromium 把 `[mermaid]` 块渲染成 SVG，不再走 kroki.io。公共 kroki.io 的 mermaid 后端会出现「31 秒后 HTTP 500」的情况，之前会表现为预览里图表位置一片空白。其他图表类型仍走配置的 Kroki 服务。
- **失败可见**：`<img>` 抓取超时或返回非 2xx 时，预览里替换成 `.kroki-error` 提示框（含 HTTP 状态与 Kroki 返回的语法错误片段），并在预览下方给出警告；失败的渲染结果不再写入 HTML 缓存，下次改动会重试。
- **空图提示**：vega / vega-lite 没写 `width`/`height` 时 Kroki 返回 0×0 SVG，现在显示占位提示而不是空白。
- **SVG 尺寸归一化**：blockdiag / seqdiag / d2 / pikchr 的 SVG 只有 viewBox，浏览器会把 `<img>` 拉满整栏（64×150 的 d2 图被撑到约 904×2100）；现在按 viewBox 补 width/height。
- **小图自动放大**：宽度小于 520px 的图按比例放大（最多 2.5 倍、高度不超过 900px），用户显式写 `[plantuml,width=600]` 时以用户为准。
- 引擎信息里新增 `mermaid` 字段，设置面板显示「mermaid 12.4.1（本地渲染）」。

## draw.io 折叠与 Kroki 兜底（0.5.2）

- **draw.io 源码折叠**：编辑器默认把 `[drawio]` 块（含 `[drawio,width=…]` 与 `----` 围栏）折叠成一行占位符「⋯ 已折叠 drawio 图 #<id>（点这一行进入编辑）」，行号栏显示 📐。点击该行打开 draw.io 嵌入编辑器并预加载原 XML，保存后按原块位置替换；`doc.source` 始终保存完整 XML，保存/预览/导出不受影响。占位符 id 由块内容哈希决定，源码不被改动时折叠结果稳定。折叠开关状态存 `localStorage: adstudio:fold-drawio:v1`（默认折叠）。
- **mermaid 属性图**：`[mermaid,theme=forest]` 这类带属性的图会生成带查询串的 Kroki 地址（`…/svg/<payload>?theme=forest`），之前这类地址没被本地渲染识别，仍会走 kroki.io。现在解析查询串并把 `theme` 传给本地 mermaid；公共 kroki.io 的 mermaid 后端 500 时也不会再影响这些图。
- **客户端超时放宽**：服务端抓 Kroki 最多等 25 秒再返回具体错误，客户端渲染超时从 20 秒调到 45 秒，避免只看到“渲染超时”而看不到图表语法错误；带图表失败的预览底部新增「重新渲染图表」按钮。

## 图表面板与复制（0.5.3）

对照 wiki.js（`requarks/wiki` 的 `blocks/block-drawio/component.js` 与 `frontend/src/components/BlockContentDrawio.vue`）：wiki.js 把 draw.io XML 作为块正文（```xml 围栏）保存，渲染时用 `viewer.diagrams.net/?lightbox=1…#R<压缩XML>` 的只读 viewer iframe，编辑时用 `embed=1&proto=json` 的 iframe 走 init/load/autosave/save 协议，画布之外不改动正文。本插件保持同样的「XML 是正文、画布只是编辑器」模型，并补了纯文本编辑器需要的折叠与复制：

- 图表面板（编辑器「图表」按钮）：列出每个 `[drawio]` 块，支持逐块「展开源码 / 折叠源码」——展开时该块在 textarea 里就地显示完整 XML，其余块保持折叠。
- 「复制源码」：复制完整块（含 `[drawio,…]` 与 `----` 围栏），粘到 draw.io 即可还原同一张图。
- 「复制图片」：取预览 iframe 里对应 `.drawio svg`，序列化后用 canvas 转 PNG 写入系统剪贴板（`ClipboardItem`）；浏览器不支持或非安全上下文时自动下载 `drawio-N.png`。drawio viewer 产出的 SVG 不含 `foreignObject`，所以 canvas 不会被污染。
- 编辑后块内容变化会生成新的折叠 id，展开状态按新 id 继承，避免「编辑完突然折叠」。

## AI 对话常驻面板（0.6.0）

- 旧的「AI 写作」弹窗、`/api/ai` 流式写回编辑器的行为已移除：AI 生成时不再自动覆盖文档。现在工作台右侧常驻 `ChatPanel`（`adstudio-chat`，默认展开，开关与历史存 `localStorage: adstudio:chat-open:v1` / `adstudio:chat:v1`）。
- 新增 `POST /asciidoc-studio/api/chat`：接收 `messages`（最近 16 条）+ `source`（当前文档，截断 16000 字）+ `filePath` + 可选 `provider`/`model`，以 SSE 返回 `start`/`delta`/`done`/`error`。系统提示明确：回复只进聊天面板，用户点「插入到光标」或「替换全文」才写入文档；需要文档正文时直接输出 AsciiDoc（含 `[mermaid]`/`[drawio]`/`[plantuml]`/`[source]` 等块）。
- 每条 AI 消息下有三个动作：插入到光标（含折叠映射，drawio 折叠时也能定位到真实偏移）、替换全文、复制。生成中可停止。
- 模型选择沿用 `/api/models` 与 `adstudio:model:v1`，在对话框头部下拉切换。
- 说明：当前对话直接调用 DSH 的 `llm` 服务（带文档上下文），不会执行 DSH 的工具/技能/MCP；要真正调用它们，需要把请求路由到一个 DSH agent 会话，属于下一步的架构改动。
