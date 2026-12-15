<p align="left">
  <img src="./assets/logo.svg" width="64" height="64" alt="AGY File Dock Logo" />
</p>

# AGY File Dock

[![License: MIT](https://img.shields.io/badge/License-MIT-18181B.svg)](./LICENSE)
[![Node.js >= 20](https://img.shields.io/badge/Node.js-%3E%3D20.0.0-10B981.svg)](./package.json)
[![Zero Runtime Dependencies](https://img.shields.io/badge/Dependencies-Zero-2563EB.svg)](./package.json)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-64748B.svg)](./plugin.json)

> **让 Google Antigravity 在每次生成文件后，像 OpenAI Codex 一样自动弹出一个可点击的「文件快捷小窗口」——一键打开文件、一键打开所在文件夹并自动标蓝选中该文件！**

---

## 💡 它能帮你解决什么烦心事？

平时用 Antigravity 让 AI 帮你生成 **Excel 表格、Word/PDF 文档、Markdown 报告、图片或代码文件** 时，你是不是经常遇到这些麻烦：

- AI 给了一长串深层路径，你得自己手动复制、再打开电脑的「此电脑 / 资源管理器」粘贴到地址栏去找？
- 文件夹里文件太多，打开目录后还得睁大眼睛找刚才生成的到底是哪一个？
- 点聊天里的文件链接只能在右侧小栏看纯文本，没法直接调用电脑上的 Excel、浏览器或看图软件打开？

装上 **AGY File Dock** 之后，AI 每次在回答末尾向你交付文件时，都会在聊天框里直接挂出一张清爽的**文件交互卡片**：

| 卡片上的按钮 | 点一下会发生什么？ |
| :--- | :--- |
| **🚀 打开** | 直接用你电脑上的**默认软件**打开文件（比如 `.xlsx` 自动开 Excel、`.pdf` 开阅读器、`.png` 开看图软件、`.html` 开浏览器）。 |
| **🎯 所在位置** | 直接弹出系统的文件管理器（Windows 资源管理器 / macOS Finder），并**自动把那个文件标蓝高亮选中**，一眼找到！ |
| **👁️ 预览** | 不用切出窗口，直接在 Antigravity 右侧面板快速查看文档或代码内容。 |
| **📂 打开输出目录** | 一次生成多个文件时，点卡片右上角就能直接打开它们所在的文件夹。 |
| **📋 复制路径** | 点一下路径文字或复制小图标，完整路径立刻进剪贴板。 |

### ✨ 为什么特别省心？

- **点按钮完全不扣 AI 额度（0 Token）**：卡片上的所有按钮都是本地毫秒级直达系统，不经过大模型，点一百次也不消耗半个 Token。
- **防手滑安全保护**：如果遇到 `.exe`、`.bat`、`.ps1`、`.js` 这类双击可能会直接运行的程序或脚本，点「打开」时会贴心地先问你一句“确认打开，还是改为打开所在位置？”，不怕误触运行。
- **中文与空格路径不翻车**：专门修复了 Windows 下文件夹名字带空格或中文时，打开资源管理器容易跳回 `C:\` 盘根目录的常见通病。
- **即装即用、零折腾**：界面已提前打包好，运行时**零第三方依赖**，不需要配置复杂的开发环境。

---

## 📦 超简单安装方式（任选一种）

> **前置小检查**：只要你电脑上装有 **Node.js（20 及以上版本）** 即可（大部分用 AI 编程工具的电脑都已经装好了）。

### ⭐ 方式一：复制一段话发给 AI，让 AI 全自动帮你装（最推荐 · 小白零动手）

你完全不需要自己敲命令行！直接**复制下面整段话**，粘贴发给 **Antigravity** 对话框，AI 就会自动帮你下载安装并验证好：

```text
请帮我安装 Antigravity 的 agy-file-dock 输出文件卡片插件（仓库地址：https://github.com/Howardyh/agy-file-dock ）：
1. 请将仓库克隆到 Antigravity 全局插件目录（Windows 为 %USERPROFILE%\.gemini\config\plugins\agy-file-dock ，macOS/Linux 为 ~/.gemini/config/plugins/agy-file-dock ）；如果我电脑没装 git，请直接下载 https://github.com/Howardyh/agy-file-dock/archive/refs/heads/main.zip 并解压到上述 agy-file-dock 文件夹（请确保 plugin.json 直接位于 agy-file-dock 根目录下，不要多套一层子目录）。
2. 该插件零外部运行时依赖且自带预编译好的界面，无需运行 npm install；放好文件后请运行 node tests/offline.test.mjs 帮我验证功能正常，并提醒我开启下一句对话即可体验。
```

---

### 💻 方式二：自己复制一行命令安装（适合习惯用终端的朋友）

#### Windows 用户（打开 PowerShell 粘贴回车）

- **如果你装了 Git**：
  ```powershell
  git clone https://github.com/Howardyh/agy-file-dock.git "$env:USERPROFILE\.gemini\config\plugins\agy-file-dock"
  ```

- **如果你电脑没装 Git**（纯系统自带命令一键下载解压）：
  ```powershell
  $dest="$env:USERPROFILE\.gemini\config\plugins\agy-file-dock"; $zip="$env:TEMP\agy-file-dock.zip"; Invoke-WebRequest "https://github.com/Howardyh/agy-file-dock/archive/refs/heads/main.zip" -OutFile $zip; Expand-Archive $zip -DestinationPath "$env:TEMP\agy-fd-ext" -Force; New-Item -ItemType Directory -Force -Path $dest | Out-Null; Copy-Item "$env:TEMP\agy-fd-ext\agy-file-dock-main\*" $dest -Recurse -Force; Remove-Item $zip,"$env:TEMP\agy-fd-ext" -Recurse -Force
  ```

#### macOS / Linux 用户（打开终端 Terminal 粘贴回车）

```bash
git clone https://github.com/Howardyh/agy-file-dock.git ~/.gemini/config/plugins/agy-file-dock
```

---

## 🚀 装好之后怎么用？

1. **无需任何额外设置**！Antigravity 会自动发现新装好的插件（默认自动启用）。
2. **新开一个聊天窗口**（或在当前聊天发下一句话），直接像平时一样让 AI 干活，比如对它说：
   - *“帮我生成一份本周工作总结的 Markdown 文件”*
   - *“帮我导出一份带示例数据的 CSV 表格”*
   - *“用文件卡片展示一下当前文件夹里的主要文件”*
3. AI 在回答结束时就会自动弹出文件窗口，直接用鼠标点 **「打开」** 或 **「所在位置」** 就能爽快使用了！

### 怎么开关或卸载插件？

- **随时开关**：在 Antigravity 的 **Customizations（自定义 / 插件管理）** 页面找到 **AGY File Dock**，点一下开关就能随时停用或开启（即时生效，不用重启）。
- **彻底卸载**：在插件管理页点击卸载，或者直接把插件文件夹（Windows 在 `C:\Users\<你的用户名>\.gemini\config\plugins\agy-file-dock`，macOS/Linux 在 `~/.gemini/config/plugins/agy-file-dock`）删掉即可，不会在系统任何其他地方留垃圾文件。

---

## ❓ 常见问题（小白排障）

**Q1：刚刚装好，为什么同一轮对话里还没弹出卡片？**
> 插件装好后，Antigravity 会在**下一句新消息（或新开一个对话）**时把卡片工具正式加载进来。发一句*“测试展示一下文件卡片”*就能立刻看到了；如果还是没看到，重启一次 Antigravity 客户端即可刷新界面缓存。

**Q2：为什么有的 `.js` 或 `.bat` 文件点「打开」会弹出一行黄色提示？**
> 因为在 Windows 系统里，双击 `.js`、`.bat`、`.ps1`、`.exe` 默认不是用编辑器看代码，而是直接当成程序运行！为了保护你的电脑安全，卡片会先弹出一行确认栏：想看代码可以点 **「预览」** 或 **「改为打开所在位置」**，确定要运行再点 **「确认打开」**。

**Q3：支持深色模式（夜间模式）吗？**
> 完全自动支持！卡片会自动跟随你 Antigravity 当前的浅色 / 深色主题无缝变色。

---

<details>
<summary><b>🛠️ 开发者说明（目录结构与二次开发构建）</b></summary>

<br/>

本插件基于 MCP 官方 UI 扩展规范 [`modelcontextprotocol/ext-apps` (SEP-1865)](https://github.com/modelcontextprotocol/ext-apps) 构建：

- **极低上下文开销**：仅向大模型暴露 1 个极简工具 `present_files`；其余 5 个本地动作工具（`app_open_file`、`app_reveal_file`、`app_open_folder`、`app_inspect_files`、`app_copy_text`）均设置为 `visibility: ["app"]`，对大模型完全隐藏。
- **自适应双帧协议**：`server/mcp-server.mjs` 纯原生 Node.js ESM 实现，同时兼容 `Content-Length` 与 NDJSON 传输。

```text
agy-file-dock/
├── plugin.json            # Antigravity 插件清单
├── mcp_config.json        # 本地 Stdio MCP 服务配置
├── rules/AGENTS.md        # 交付文件自动调用 present_files 的轻量规则
├── assets/logo.svg        # 插件图标
├── server/
│   ├── mcp-server.mjs     # MCP + MCP Apps 协议服务端
│   └── os-actions.mjs     # 跨平台元数据检测、Explorer 定位与防注入打开实现
├── src/
│   ├── card-app.js        # 前端交互源码 (@modelcontextprotocol/ext-apps)
│   └── card-styles.css    # 亮/暗双主题响应式样式
├── ui/
│   └── file-card.html     # esbuild 预编译的单文件内联视图（开箱即用）
├── scripts/
│   └── build-ui.mjs       # 单文件 HTML 打包脚本
└── tests/
    └── offline.test.mjs   # Node.js 原生离线单元测试
```

运行离线测试：

```bash
node tests/offline.test.mjs
```

如果你修改了 `src/` 下的前端样式或交互逻辑，安装开发依赖后重新构建单文件 HTML 即可：

```bash
npm install
npm run build:ui
```

</details>

## 📄 开源协议

基于 [MIT License](./LICENSE) 开源。欢迎自由使用、修改与分享！
