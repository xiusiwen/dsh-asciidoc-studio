# AsciiDoc Studio（dsh-asciidoc-studio）

DeepSeek Harness 的 AsciiDoc 工作台插件：左侧源码、右侧实时预览，支持 Kroki 全套图表、draw.io 内嵌渲染、一键生成 PDF 并预览，以及「AI 写作」——输入提示词直接生成 AsciiDoc 文档。

本项目授权 [DSH Plugin](https://dsh-plugin.org/) 收录本仓库，并在该站展示插件信息。

## 功能

- **实时双栏预览**：编辑后 650ms 自动渲染；拖拽中缝调整比例；滚动、光标位置、字数实时显示。
- **对齐 VS Code 写文档的手感**（参考 AsciiDoc 扩展的做法）：左侧格式工具条一键加粗 / 斜体 / 等宽 / 标题级别 / 列表 / 链接 / 表格 / 代码块 / 提示块（快捷键 Ctrl+B、Ctrl+I、Ctrl+M）；「大纲」按源码标题生成文档大纲，点击跳到对应行，光标停在哪个章节右侧就高亮哪个标题；「同步滚动」让源码与预览双向跟随（可关，状态会记住）；工具栏「分栏 / 源码 / 预览」三种视图随时切换；「语法速查」内置常用 AsciiDoc 写法。
- **Kroki 图表**：mermaid / plantuml / graphviz / ditaa / erd / packetdiag / vega 等，用 `[mermaid]` 后接 `----` 块即可。服务地址可配置（默认公共 `https://kroki.io`，也支持自建 `https://kroki.example.com`）。
- **draw.io**：`[drawio]` 或 `[drawio,width=800]` 加 `----` 块，或 `drawio::文件.drawio[]`、`image::图.drawio[]`。默认使用内置 diagrams.net viewer 离线渲染成 SVG；也可以在设置里填自建 draw.io 服务器地址（参考 wiki.js：从该地址加载 `/js/viewer-static.min.js`），内网用户可指向自己的 draw.io 站点。注意：完全离线时 AWS/Azure 等内置图标需要从 diagrams.net 拉取的 stencil 可能显示为空白，基础形状与连线不受影响。
- **画图即插即用**：「源码」面板右上角的「+ draw.io 图」按钮会打开设置里的 draw.io 服务器（默认 `https://embed.diagrams.net`）的嵌入编辑器，保存后自动把 `[drawio]` 图块插到当前光标位置；连不上服务器时可直接插入空白图块，或在新窗口画好再粘 XML。
- **draw.io 源码折叠**（参考 wiki.js 的 block-drawio）：`[drawio]` 图块的 XML 在编辑器里默认折叠成一行「⋯ 已折叠 drawio 图 #…（点这一行进入编辑）」，左边行号带 📐 标记；点这一行直接打开 draw.io 嵌入编辑器修改，保存后原图块被替换，文件里始终是完整的 XML。工具条「已折叠图表 / 折叠图表」可整体展开源码，选择会记住。
- **图表面板**：编辑器上方「图表」按钮列出文档里所有 draw.io 图，每张图可以「展开源码」（在编辑器里就地显示 XML）「折叠源码」「编辑」「复制源码」（复制完整 XML，粘到 draw.io 就是同一张图）「复制图片」（把预览里的图转成 PNG 放进剪贴板，可直接粘到文档/微信/PPT；浏览器不支持时自动下载 PNG）。
- **一键 PDF**：内置 Chromium 打印，保留中文、代码高亮、表格与图表；生成后在弹窗中预览或新窗口打开。
- **AI 对话（常驻，不自动改文档）**：工作台右侧固定一个对话栏，打开就在，不需要先点按钮；模型选择会记住。回复只出现在对话里并流式输出，**不会自动写进文档**——满意后点这条消息下的「插入到光标」「替换全文」「复制」，才会落到编辑器。对话会带上当前文档内容作为上下文，所以可以直接问“检查这篇结构”“补一张 mermaid 时序图”“把这段改成 PRD”。对话记录和栏位开关都保存在本地，刷新页面后还在。
- **项目**：工具栏左侧「打开项目」可浏览任意系统目录作为项目根；「新建项目」按钮两步建项目（选父目录 → 起名，自动生成开头文档）；编辑器上方「目录」按钮展开项目目录树（按需加载、单击进入、点 `.adoc` 直接打开）；目录选择器按文件管理器的方式工作：单击选中、双击（或点行尾 ›）进入，不会自动展开，带面包屑与快捷位置；打开项目后自动载入项目内文档，保存/打开都相对项目根解析，相对图片路径也能正确显示，支持最近项目一键切换。
- **自动保存**：文件保存过一次后，设置里的「自动保存」间隔（默认 20 秒，0 = 关闭）内有未保存修改就会静默写回，状态栏显示自动保存时间；遇到外部改动冲突会停手并弹出冲突处理。
- **Git**：面板内初始化仓库、查看分支与改动、点击查看差异、暂存全部、提交、查看最近提交；状态栏实时显示当前分支和未提交改动数。
- **文件操作**：新建（选保存目录 → 填文件名 → 立即创建空文档）/打开/保存/另存为都带目录选择器，也可以直接输入绝对路径或子路径；保存带版本校验，外部改动会弹窗让选择重新载入、另存为或覆盖；沙箱只读模式下拒绝写入。
- **中文友好**：界面全中文；预览与 PDF 使用 Noto CJK 字体栈，中文加粗、代码块、表格边框都正常。

## 安装

推荐用插件管理器安装（它会同时写入当前 profile 的 `dsh.profile.bundles`）：

- **npm（发布后）**：`plugin_manager` 的 `install_bundle` 目标填 `dsh-asciidoc-studio`；或 `dsh plugin --profile web add dsh-asciidoc-studio` 后把包名加进 bundles。
- **GitHub**：`dsh_market_pro` 的 `install_plugin` 目标填 `https://github.com/xiusiwen/dsh-asciidoc-studio`。
- **本地开发**：把本目录放进工作区，用 `plugin_manager` 的 `install_bundle` 指向绝对路径（当前这台机器就是 link 安装）。

命令行等价写法：

```bash
dsh plugin --profile web add dsh-asciidoc-studio                    # npm 包（发布后）
dsh plugin --profile web add github:xiusiwen/dsh-asciidoc-studio    # 直接从 GitHub 源码安装
```

安装或升级后需要**重启一次 `dsh web`**（Host 路由与客户端 bundle 只在进程启动时加载），再强制刷新页面：

```bash
dsh web --no-open --host 192.168.0.24 --port 8989 \
  --public-url https://dsh.xiusiwen.com:8015 --trusted-host dsh.xiusiwen.com
```

左侧图标栏出现「AsciiDoc 工作台」，点击打开面板。

## 发布

本仓库要同时发三个渠道，版本号以 `package.json` 为准（当前 0.5.0）。

### 1. npm

包名 `dsh-asciidoc-studio`（未占用）。发布前先确认打包内容：

```bash
npm pack --dry-run     # 14 个文件，约 1.3 MB（含 assets/viewer-static.min.js）
npm login --auth-type=web
npm publish            # publishConfig.access = public
```

发布时的两类 403：

- `Two-factor authentication or granular access token with bypass 2fa enabled is required`：账号没开 2FA，或用的是网页登录的会话 token。开启 2FA（authenticator App，选 Authorization and publishing）后用 `npm publish --otp=<6 位验证码>`；或在 npmjs.com 建 **Granular Access Token**（Read and write + Bypass 2FA）后 `npm config set //registry.npmjs.org/:_authToken=...`。
- `Your account has been temporarily suspended due to a recent security-sensitive action`：新账号/敏感操作触发的临时只读保护（例如用 recovery code 发布）。不要再用 recovery code，等 24–72 小时自动恢复，或到 <https://www.npmjs.com/support> 提交工单；恢复后重新生成 recovery codes（旧码已在对话里暴露过）。

### 2. GitHub

```bash
git remote add origin https://github.com/xiusiwen/dsh-asciidoc-studio.git
git push -u origin main
```

仓库描述写清楚用途，并加上 topics：`dsh-plugin`、`deepseek-harness`、`asciidoc`、`asciidoctor`、`kroki`、`drawio`、`pdf`、`ai`。
`dsh-plugin` 是社区 Plugin Hub 发现插件的约定 topic，不要漏。

### 3. DSH Plugin Hub

社区插件市场（dsh-plugin.org / dshhub.org）按「公开仓库 + topic `dsh-plugin`」索引插件，收录后可在 Harness「设置 → 插件市场」里搜索并一键安装：

1. GitHub 仓库设为 public，加 topic `dsh-plugin`，README 里写清安装方式（本文件已具备）。
2. 到市场提交页（<https://dsh-plugin.org/zh/submit>）填仓库地址；或向市场的 catalog 仓库提 PR 登记。
3. 收录初始状态是 `unconfirmed`，人工核实兼容性后转为 `verified`。

插件是 DSH bundle（`dsh.bundle.patch` + `dsh.client`），不是普通 npm CLI，请按 bundle/仓库方式安装，不要直接 `node node_modules/dsh-asciidoc-studio` 运行。

## 使用

1. 点击左侧 **AsciiDoc 工作台** 图标打开工作台。
2. 在左侧编辑 AsciiDoc，右侧实时预览。
3. **AI 写作**：输入需求，例如「写一份产品需求文档，包含背景、用户故事、验收标准，用 mermaid 画流程图」。
4. **生成 PDF**：点击后弹出预览，可新窗口打开或下载。
5. **项目**：点工具栏左侧的「打开项目」，在目录选择器里单击选中、双击进入目录（不会自动展开），再点「打开这个目录」；或「新建项目」选父目录再起名。打开项目后编辑器会自动载入项目里的 `.adoc`。
6. **写文档辅助**：源码上方工具条可插入常用结构；「目录」「大纲」按钮在左侧打开文件树或标题大纲；「预览」面板标题栏的「同步滚动」控制双向滚动与章节高亮；工具栏「分栏 / 源码 / 预览」切换布局。
7. **Git**：点工具栏「Git」初始化仓库、查看差异、提交；提交信息支持回车快捷提交。
8. **设置**：修改 Kroki 服务器地址（例如自建 `https://kroki.internal`）、draw.io 服务器地址（留空使用内置 viewer）和自动保存间隔（秒，0 关闭），保存后立即生效并持久化。

### 支持的图表写法

```asciidoc
[mermaid]
----
graph TD
  A[开始] --> B{判断}
----

[drawio,width=720]
----
<mxGraphModel>…</mxGraphModel>
----

drawio::diagrams/architecture.drawio[]
```

**mermaid 走本地渲染**：插件内置 mermaid 12，用本机 Chromium 直接出 SVG，不依赖 kroki.io（公共服务器上的 mermaid 后端经常 500 或要 30 秒以上）。其他类型（plantuml / graphviz / ditaa / erd / packetdiag / vega …）仍按设置里的 Kroki 服务渲染。

渲染失败时预览里会出现红色提示框，写明原因（超时 / HTTP 400 的具体语法错误 / 空图），不会只剩一块空白；小图（PlantUML 这类一两百像素宽的）会自动放大到 520px 以内，大图保持原尺寸。

Kroki 的图默认按生成结果的自然尺寸显示；如果图偏小（PlantUML、graphviz 常见），在块属性里写宽度即可放大到内容宽度内：

```asciidoc
[plantuml,width=640]
----
@startuml
Alice -> Bob: 你好
@enduml
----
```

`[vega]` / `[vega-lite]` 要在 JSON 里写 `width` 和 `height`，否则 Kroki 会返回 0×0 的空图，预览里会显示一条占位提示。

## 依赖与兼容

- DSH `>=0.2.2-rc.5 <0.3.0`，Node `>=20`。
- 运行时依赖 `@asciidoctor/core@4.4.0`、`asciidoctor-kroki@2.0.0`，随插件 `node_modules` 安装。
- PDF 需要 Chromium：按 `DSH_CHROMIUM` / `CHROME_PATH`、`PATH` 中的 chromium/google-chrome、常见安装路径（含 `~/.local/bin/chromium`）依次查找。
- Kroki 需要访问外网（默认公共实例）；内网环境请把设置中的地址改为自建服务。

## 开发

```bash
node scripts/smoke-test.mjs   # 客户端 + 宿主端冒烟测试（无需 DSH 运行时）
```

## 目录结构

```
index.js               宿主端：路由 / 渲染 / PDF / AI / 文件沙箱
lib/asciidoc.js        Asciidoctor 渲染、Kroki、draw.io 占位、图片内联、CJK 样式
lib/drawio.js          diagrams.net viewer 离线批量渲染（临时 file:// 页面）
lib/chromium.js        Chromium 发现与执行
lib/pdf.js             HTML → PDF 缓存与预览
client.js              浏览器端：双栏编辑器、预览、AI/PDF/设置弹窗
assets/                内置 viewer-static.min.js
scripts/               冒烟测试
```
