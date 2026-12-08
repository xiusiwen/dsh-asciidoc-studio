# AsciiDoc Studio（dsh-asciidoc-studio）

DeepSeek Harness 的 AsciiDoc 工作台插件：左侧源码、右侧实时预览，支持 Kroki 全套图表、draw.io 内嵌渲染、一键生成 PDF 并预览，以及「AI 写作」——输入提示词直接生成 AsciiDoc 文档。

## 功能

- **实时双栏预览**：编辑后 650ms 自动渲染；拖拽中缝调整比例；滚动、光标位置、字数实时显示。
- **对齐 VS Code 写文档的手感**（参考 AsciiDoc 扩展的做法）：左侧格式工具条一键加粗 / 斜体 / 等宽 / 标题级别 / 列表 / 链接 / 表格 / 代码块 / 提示块（快捷键 Ctrl+B、Ctrl+I、Ctrl+M）；「大纲」按源码标题生成文档大纲，点击跳到对应行，光标停在哪个章节右侧就高亮哪个标题；「同步滚动」让源码与预览双向跟随（可关，状态会记住）；工具栏「分栏 / 源码 / 预览」三种视图随时切换；「语法速查」内置常用 AsciiDoc 写法。
- **Kroki 图表**：mermaid / plantuml / graphviz / ditaa / erd / packetdiag / vega 等，用 `[mermaid]` 后接 `----` 块即可。服务地址可配置（默认公共 `https://kroki.io`，也支持自建 `https://kroki.example.com`）。
- **draw.io**：`[drawio]` 或 `[drawio,width=800]` 加 `----` 块，或 `drawio::文件.drawio[]`、`image::图.drawio[]`。默认使用内置 diagrams.net viewer 离线渲染成 SVG；也可以在设置里填自建 draw.io 服务器地址（参考 wiki.js：从该地址加载 `/js/viewer-static.min.js`），内网用户可指向自己的 draw.io 站点。注意：完全离线时 AWS/Azure 等内置图标需要从 diagrams.net 拉取的 stencil 可能显示为空白，基础形状与连线不受影响。
- **画图即插即用**：「源码」面板右上角的「+ draw.io 图」按钮会打开设置里的 draw.io 服务器（默认 `https://embed.diagrams.net`）的嵌入编辑器，保存后自动把 `[drawio]` 图块插到当前光标位置；连不上服务器时可直接插入空白图块，或在新窗口画好再粘 XML。
- **一键 PDF**：内置 Chromium 打印，保留中文、代码高亮、表格与图表；生成后在弹窗中预览或新窗口打开。
- **AI 写作**：输入提示词或点选示例，选择模型（提供方 + 模型，默认用 Harness 当前默认模型，选择会记住）后流式生成，正文实时写入编辑器并可在弹窗里看到生成进度；生成中可随时「停止生成」保留已写部分，生成完成后可「撤销生成」回到原文。
- **项目**：工具栏左侧「打开项目」可浏览任意系统目录作为项目根；「新建项目」按钮两步建项目（选父目录 → 起名，自动生成开头文档）；编辑器上方「目录」按钮展开项目目录树（按需加载、单击进入、点 `.adoc` 直接打开）；目录选择器按文件管理器的方式工作：单击选中、双击（或点行尾 ›）进入，不会自动展开，带面包屑与快捷位置；打开项目后自动载入项目内文档，保存/打开都相对项目根解析，相对图片路径也能正确显示，支持最近项目一键切换。
- **自动保存**：文件保存过一次后，设置里的「自动保存」间隔（默认 20 秒，0 = 关闭）内有未保存修改就会静默写回，状态栏显示自动保存时间；遇到外部改动冲突会停手并弹出冲突处理。
- **Git**：面板内初始化仓库、查看分支与改动、点击查看差异、暂存全部、提交、查看最近提交；状态栏实时显示当前分支和未提交改动数。
- **文件操作**：新建（选保存目录 → 填文件名 → 立即创建空文档）/打开/保存/另存为都带目录选择器，也可以直接输入绝对路径或子路径；保存带版本校验，外部改动会弹窗让选择重新载入、另存为或覆盖；沙箱只读模式下拒绝写入。
- **中文友好**：界面全中文；预览与 PDF 使用 Noto CJK 字体栈，中文加粗、代码块、表格边框都正常。

## 安装

已经为当前 profile（`~/.dsh/profiles/web`）安装为本地 link，`dsh.profile.bundles` 中含 `dsh-asciidoc-studio`。
`plugin_manager` 的执行结果显示 **需要重启 DSH 进程** 才会加载 Host 路由与客户端 bundle，所以：

```bash
# 先停掉旧的 dsh web 进程，再用原来的参数重启（示例）
dsh web --no-open --host 192.168.0.24 --port 8989 \
  --public-url https://dsh.xiusiwen.com:8015 --trusted-host dsh.xiusiwen.com
```

重启后浏览器强制刷新（Ctrl+Shift+R），左侧图标栏出现「AsciiDoc 工作台」，点击打开面板。
若在别的机器/目录安装：把本目录放进工作区，用 `plugin_manager` 的 `install_bundle` 指向该绝对路径即可。

## 发布到 GitHub

仓库已在本目录初始化（分支 `main`，`.gitignore` 忽略 `node_modules/`），本地已提交。推送到 GitHub：

```bash
# 1. 在 github.com 新建空仓库（不要勾选自动生成 README），假设叫 dsh-asciidoc-studio
cd dsh-asciidoc-studio
git remote add origin https://github.com/<你的用户名>/dsh-asciidoc-studio.git

# 2. 推送 main
git push -u origin main
# HTTPS 方式：用户名填 GitHub 账号，密码填 Personal Access Token（需 repo 权限）
# 或改用 SSH：git remote set-url origin git@github.com:<你的用户名>/dsh-asciidoc-studio.git
```

本机 git 较旧（1.8.3），上述命令兼容；若本地还没初始化，用 `git init && git add -A && git commit -m "init"` 再设置分支名 `main`。

发布后别人这样安装：
- 把仓库地址交给 `dsh_market_pro` 的 `install_plugin`（支持 GitHub HTTPS URL），或
- `git clone` 到本地后，用 `plugin_manager` 的 `install_bundle` 指向克隆出来的目录。

> 插件是 DSH bundle（`package.json` 里 `dsh.bundle.patch` + `dsh.client`），不是普通 npm CLI；请不要发布成 npm 包名安装，按 Git 仓库或本地路径安装即可。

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
