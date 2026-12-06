# minimax-code-cc-skin

把 **MiniMax Code 桌面端** 改成 **Claude Code + Antigravity 风格** 的一套皮肤：深色圆角对话面板、侧边栏融进窗口底色、侧边栏衬线字体、导航项折进"更多"并支持拖拽。

做法是向应用安装包 `resources/app.asar` 注入一份 CSS 和一份 JS，不改可执行文件，不碰鉴权、网络和更新逻辑。

> 适用版本：MiniMax Code **3.1.24.242**（Windows）。其他版本需要重新打包，见下文。

## 效果

| 区域 | 改动 |
| --- | --- |
| 对话面板 | `#101010` 底、1px `#1F1F1F` 描边、16px 圆角；只框住消息列表与输入框，标题栏留在框外 |
| 窗口底色 / 侧边栏 | 统一 `#1B1B1B`，去掉两者之间的色差；Windows 标题栏上覆盖侧边栏的那一条也改成同色 |
| 对话文字 | 无衬线，保持应用原字号 |
| 侧边栏文字 | 全部衬线（代码类元素除外） |
| 侧边栏导航 | 除"新建任务"外默认折进"更多"（含 3.1.24 新增的 Bunny）；可拖拽移入/移出，状态会被记住 |
| 配色 | 45 个主题变量对齐 Antigravity 的灰阶与强调色 `#7CC2F0` |

## 工作原理

1. `tools/patch-asar.mjs` 读取原始 `app.asar`，逐文件复制出新包，只做两件事：
   - 在 `out/archon/index.html` 的 `</head>` 前插入一行 `<link>` + `<script>`；
   - 追加两个文件：`out/_next/static/css/mcode-skin.css`、`out/_next/static/chunks/mcode-skin.js`。
2. `tools/verify-asar.mjs` 用 SHA-256 逐文件比对原包与补丁包，确认除上面两处外没有任何差异。
3. `install.ps1` 先备份原包，再覆盖 `resources\app.asar`，写入后校验哈希。

`skin.js` 只操作 DOM 和 `localStorage`（键：`mcode-skin`、`mcode-skin-fold`），不联网、不收集数据。

## 目录结构

```
skin/
  skin.css              全部外观改动（字体、配色、面板圆角、侧边栏样式）
  skin.js               侧边栏"更多"折叠、拖拽、点击代理
tools/
  asar.mjs              asar 读写底层
  patch-asar.mjs        生成补丁包
  verify-asar.mjs       逐文件校验补丁包
  skin-selftest.mjs     在仿真 DOM 上跑 skin.js 的自测（43 项）
  asar-cli.mjs / asar-extract.mjs / asar-inspect.mjs   查看与解包
  其余                   排查用的小工具（CSS/JS 检索、PNG 取色、CDP 探测等）
install.ps1             安装：检查 → 备份 → 覆盖 → 哈希校验
restore.ps1             还原：从备份恢复原包
build/                  本地生成物，不入库（补丁包 + 原包备份，各约 399 MB）
.work/                  本地分析缓存，不入库
LICENSE                 MIT 协议
```

## 安装

要求：Windows、PowerShell 5.1+、MiniMax Code 3.1.24.242。

1. **完全退出** MiniMax Code。
2. 打开 `install.ps1`，按你的安装位置改顶部两行：
   ```powershell
   $appRoot = 'D:\MiniMax Code'
   $expectedVersion = '3.1.24.242'
   ```
3. 运行：
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\install.ps1
   ```
4. 启动应用。

以下情况脚本会拒绝安装：应用仍在运行、版本不匹配、应用内热更新渲染层正在生效（此时注入会被绕过）。

## 还原与开关

- 还原原包：完全退出应用后运行 `restore.ps1`（用 `build\backup` 里最新的备份覆盖，并校验哈希）。
- 临时关闭皮肤：控制台执行 `localStorage['mcode-skin'] = 'off'` 后刷新；恢复用 `localStorage.removeItem('mcode-skin')`。
- 重置"更多"的折叠状态：控制台执行 `localStorage.removeItem('mcode-skin-fold')` 后刷新。

## 修改与重新打包

`skin.css` 按用途分节，改完重新打包即可：

| 节 | 内容 |
| --- | --- |
| 1 | 字体变量（无衬线 / 衬线 / 等宽） |
| 2 | 圆角 |
| 3 | 45 个主题变量（配色） |
| 4 | 窗口底色、侧边栏底色与衬线、标题栏同色 |
| 5 | 对话面板圆角框 |
| 6–8 | 助手正文、用户气泡、输入框 |
| 9–10 | 侧边栏"更多"折叠的样式 |

重新打包（Node.js 18+，开发时用的是 v24）：

```powershell
node tools\patch-asar.mjs  build\backup\app.asar.3.1.24.242.bak build\app.asar skin
node tools\verify-asar.mjs build\backup\app.asar.3.1.24.242.bak build\app.asar skin
```

**必须以未注入的原始包为源**（`build\backup` 里的 `.bak`）。对同一个包重复打包会重复注入。

跑自测：

```powershell
node tools\skin-selftest.mjs skin\skin.js
```

## 已知限制

- **版本绑定**：补丁基于 3.1.24.242。应用升级后 `out/archon/index.html` 会变，需要重新打包；侧边栏折叠依赖应用的 `data-testid` 与 `.mavis-sidebar-item` 结构，改版后可能失效。
- **仅 Windows**：安装脚本写死了路径（可改），标题栏相关样式也是 Windows 专用。
- **热更新**：应用内热更新渲染层生效时，注入会被绕过。
- 首页（新建任务）只统一了底色，没有加圆角面板；右侧文件/终端面板在圆角框之外。
- Bunny 头像是 WebGL canvas，克隆到"更多"里会变空白，所以皮肤改用应用自带的静态 poster 图显示；侧边栏原位置仍是动画。

## 风险提示

- 修改应用安装包属于非官方行为，可能与官方服务条款冲突。是否使用请自行判断，风险自负。
- 安装会覆盖 `resources\app.asar`。脚本会先备份，请保留 `build\backup` 目录。
- 整体风格取向是 Claude Code + Antigravity；配色与排版参数实测自 Antigravity 的参考截图。属于个人审美向的仿制，与 Claude Code、Antigravity 官方均无关联。

## 许可

本仓库采用 [MIT 协议](LICENSE)。

本仓库只包含皮肤样式、脚本与打包工具，不分发 MiniMax Code 本体；`build/` 里的补丁包与原包备份是本地生成物，已被 `.gitignore` 排除。
