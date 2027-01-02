<p align="center">
  <img src="assets/icons/icon-b-cat-book.svg" width="108" alt="weread-pc 图标：抱着书的美短猫">
</p>

<h1 align="center">weread-pc</h1>

<p align="center">微信读书桌面壳：<b>字号比网页版更小</b> · <b>自动翻页</b> · <b>原生书桌 / 书架 / 统计</b></p>

<p align="center">
  <a href="https://github.com/happut/weread-pc/releases">下载</a> ·
  <a href="#本地预览">本地预览</a> ·
  <a href="#功能">功能</a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="#目录结构">目录结构</a> ·
  <a href="#登录态与隐私">隐私</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/status-%E8%83%BD%E7%94%A8-brightgreen" alt="status">
  <img src="https://img.shields.io/badge/electron-33-blue" alt="electron">
  <img src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-lightgrey" alt="platform">
  <img src="https://img.shields.io/badge/tests-136%20passing-brightgreen" alt="tests">
</p>

<p align="center">
  <img src="docs/screenshots/stats-preview.png" width="100%" alt="阅读统计与侧栏预览">
</p>

<p align="center"><sub>统计页 + 侧栏，由 <code>npm run preview</code> 用代表数据渲染真实代码所得，非真实账号。</sub></p>

网页版微信读书能应付日常阅读，但有两处一直难受：**最小字号还是太大**（滑块最小 18px，再往小没有档位），以及**没有 PC 客户端**，只能挂在浏览器标签页里。Electron + webview 套一层官方网页版，这两件事都能就地解决；后来顺手把书桌、书架、统计、发现、笔记做成原生界面，日常阅读不再面对一坨网页 UI。

正文渲染在 canvas 上、DOM 里没有正文字符，所以改字号只能靠位图缩放——这是本项目最反直觉的技术点，详见[有意思的部分](#有意思的部分正文是画出来的)。

## 功能

### 布局与侧栏

| | 说明 |
| --- | --- |
| 常驻左侧栏 | 上部「书桌」列出打开过的书（本地记录，重启仍在）+「继续阅读」卡片一键回上次读的书；底部 书架 / 发现 / 笔记 / 我的 / 设置 描边图标导航，选中项左侧色条，可折叠 |
| 侧栏阅读时长 | 今日 / 本周 / 本月三格 + 连续打卡天数 + 每日目标进度条（达成变绿） |
| 默认布局 | 启动自动恢复上次读的书：左侧书桌（200px）+ 右侧单栏阅读（阅读区 1059px，窗口 1259px）；侧栏折叠时窗口 1119px |
| 无系统标题栏 | 红绿灯嵌进侧栏，侧栏与工具条均可拖动窗口 |
| 点书即读 | 书卡**单击直接进阅读**；右键或 hover `⋯` → 阅读 / 查看详情 / 查看统计 |
| 多书保活 | 每本打开过的书独立 webview，切书不重载，进度和画布原样保留 |

### 阅读

| | 说明 |
| --- | --- |
| 字号缩放 | 50%–200% 连续可调（正文是 canvas，靠整体 zoom） |
| 上一页 / 下一页 | 工具条 + `⌘/Ctrl+←` / `⌘/Ctrl+→` |
| 单页模式 | 工具条「单页」toggle：按微信读书阅读区单栏极限 1059px（≥1060px 自动双栏）收窄/还原窗口；手动拖窗口靠近 1259px（折叠侧栏 1119px）自动磁吸对齐，继续拖动可脱离 |
| 自动翻页 | 间隔 3–600 秒，翻页期间阻止系统休眠 |
| 设置记忆 | 缩放比例与自动翻页间隔本地持久化，重启恢复 |
| 跨屏自愈 | 换显示器后自动重绘，修复 canvas 字形错位 |
| 手动重绘 | 工具条 `⟳` 兜底 |
| 失败分级提示 | 区分断网 / 被打断 / 正文超时（可能官方改版），不再一律转圈 |

### 我的（阅读统计）

| | 说明 |
| --- | --- |
| 周 / 月 / 年切换 | 分段控件切换口径；概览 8 张 KPI 卡：总时长、日均、环比、阅读天数、读过、读完、阅读字数、笔记 |
| 阅读节奏 | 按天柱状图 + 按天热力条，今日高亮描边；单位（h/m/天/本…）小字号异色 |
| 阅读日历 | GitHub 风格年热力图（53 周 × 7 天），默认展示近一年；逐日数据自连接微信读书后随使用本地累积 |
| 偏好与 TOP5 | 分类时长占比条、读最久 TOP5 书卡 |
| 打卡与勋章 | 连续打卡天数、勋章墙 |
| 年度书单 | 按年切换的读完书单与字数合计 |

### 书架 · 发现 · 笔记 · 详情

| | 说明 |
| --- | --- |
| 原生书架 | 继续阅读 + 全部藏书网格，本地缓存秒开；顶部搜索框按书名/作者过滤 |
| 发现 | 搜索 / 为你推荐 / 朋友在读，书卡单击直接进阅读 |
| 我的笔记 | 笔记本列表 + 单书笔记详情（划线 / 想法 / 书签计数），一键导出 Markdown |
| 书籍详情 | 概览 / 书评 / 统计（单书阅读档案）/ 热门划线 / 相似 五 Tab（从右键菜单进） |
| 书桌置顶 | 侧栏书卡右键 → 置顶 / 移除，置顶书排前并本地持久化 |
| 深色模式 | 原生壳 UI 默认跟随系统 `prefers-color-scheme`；设置 → 外观可固定浅色/深色，并可同步微信读书阅读器夜间模式（写站点自带 `wr_theme`，切换重载阅读器一次） |

### 设置与首次连接

设置面板：外观（跟随系统/浅色/深色）、阅读器夜间联动、统计刷新间隔、**每日阅读目标**（0=关闭，5–480 分钟）、Key 管理（仅掩码展示）、退出登录 / 清缓存、更新检查。

首次连接需要两样东西，向导会引导：

1. **登录态 Cookie**（必须）——扫码登录网页版，书架与阅读用
2. **API Key**（可选）——`wrk-` 开头，统计 / 发现 / 笔记用；授权页可自动识别，也可粘贴

侧栏底部常驻「书架 / 统计」连接状态。

## 本地预览

不连接微信读书也能看界面效果：预览服务用**真实模块 + 真实 CSS + 代表样例数据**装配页面（「今天」固定为数据丰满的月中日期）。

```bash
npm run preview
# 统计 + 侧栏  http://localhost:4173/
# 设置面板     http://localhost:4173/settings
```

端口可用 `PORT=8080 npm run preview` 覆盖。预览仅供看视觉与交互结构，数据为代表样例，非真实账号。

## 快速开始

### 直接下载（推荐）

到 [Releases](https://github.com/happut/weread-pc/releases) 下载对应平台的压缩包，解压即用：

| 平台 | 包名 | 首次打开 |
| --- | --- | --- |
| macOS · Apple Silicon | `WeRead-PC-macOS-arm64-<version>.zip` | 解压拖进「应用程序」；未公证，右键 → 打开，或 `xattr -cr /Applications/WeRead-PC.app` |
| macOS · Intel | `WeRead-PC-macOS-x64-<version>.zip` | 同上 |
| Windows · x64 | `WeRead-PC-win32-x64-<version>.zip` | 解压进 `WeRead-PC/`，双击 `WeRead-PC.exe`；SmartScreen 提示时选「仍要运行」 |
| Linux · x64 | `WeRead-PC-linux-x64-<version>.zip` | 解压进 `WeRead-PC/`，`./weread-pc --no-sandbox`（便携包内 chrome-sandbox 非 root SUID，需此参数） |

> 仅 macOS arm64 包在本机经过运行验证；x64 / Windows / Linux 为同源交叉构建，结构一致但未在对应系统实测，遇到问题欢迎提 Issue。

首次启动进入连接向导：扫码登录书架 →（可选）开通统计 API。

### 从源码运行

```bash
npm install
npm start          # Electron 桌面端
npm test           # node:test 单测，136 例
npm run preview    # 浏览器视觉预览（代表数据）
```

### 自行打包

```bash
npm run build       # 仅 macOS arm64（复用本地 Electron 运行时）
npm run build:all   # 四平台全打（自动下载对应 Electron 运行时）
# 产物 release/WeRead-PC-<platform>-<arch>-<version>.zip
```

构建不依赖 electron-builder：运行时只用 Electron 内置模块，脚本把官方预编译运行时注入源码即可。Windows exe 图标需 `rcedit`（可选，缺省时窗口图标仍由应用运行时设置）。

## 界面截图

> 统计页与设置页为代表数据渲染（`npm run preview` 同源）；阅读页与连接向导截图不含个人书架与阅读统计。

**阅读页**——正文 canvas 渲染，工具条提供字号缩放、翻页、自动翻页、单页与手动重绘：

![阅读页](docs/screenshots/reader.png)

**设置**——外观（跟随系统/浅色/深色）、阅读器夜间联动、每日阅读目标、退出登录与清缓存；Key 仅掩码展示：

![设置](docs/screenshots/settings.png)

**首次连接向导**——扫码登录书架（必须）+ 开通统计 API（可选）：

![连接向导](docs/screenshots/wizard.png)

## 有意思的部分：正文是"画"出来的

这个项目最反直觉的发现，是**改字号这件事在原理上就不可能用 CSS 实现**。

第一版按常规思路注入样式覆盖正文字号，结果：章节标题变了，正文纹丝不动。探针抓真实 DOM：

```
pCount: 0                          // 正文里一个 <p> 都没有
canvasCount: 2                     // 两个 canvas，1228×3366，CSS 宽度 614px
bodyInnerText.length: 69           // 整页文本只有 69 个字，全是"首页/我的书架/上一章"
```

**正文渲染在 canvas 上**，DOM 里没有正文字符。canvas 是位图，不吃 CSS 排版。

于是只能缩放。缩放也有坑：

- **`webContents.setZoomFactor`**：DPR 变成非整数（如 2 → 1.8），微信读书按像素坐标画字，小数缩放下字形错位。
- **最终方案**：只给 canvas 页容器加 `zoom`：

```css
.wr_canvasContainer { zoom: 0.9 !important; }
```

位图等比缩放，DPR 不变，不会乱码；阅读器工具栏字号也不跟着缩。

### 跨屏乱码

窗口拖到另一块 DPR 不同的屏 → devicePixelRatio 变了 → 已画好的 canvas 位图不重绘 → 字形错位。修法：监听 `moved`，比对显示器 ID，换屏后延迟派发 `resize` 并抖动窗口高度 1px，逼阅读器重排。

## 目录结构

```
weread-pc/
├── main.js             # 主进程：无标题栏窗口、多 webview、缓存 IPC、换屏重绘、防休眠
├── preload.js          # contextBridge IPC
├── index.html          # 书桌侧栏 + 工具条 + 书架/统计/发现/笔记/向导/详情 UI 与全部样式
├── renderer.js         # 书桌/热切换/连接向导/缩放/翻页/自动翻页/侧栏阅读时长与目标
├── shelf-data.js       # 书架 VM（纯函数）
├── shelf-fetch.js      # webview 同源取书架 + 缓存编排
├── shelf-view.js       # 书架网格、虚拟滚动、书卡右键菜单
├── reader-layout.js    # 阅读区单栏/双栏宽度阈值（纯函数）
├── chrome-ua.js        # 按平台与内置 Chromium 版本生成标准 Chrome UA（纯函数）
├── weread-auth.js      # 认证路由（纯函数）
├── weread-api.js       # Agent Gateway 客户端 + skill_version 自动跟随
├── stats-data.js       # 统计 VM / 年热力日历 / 目标进度（纯函数）
├── stats-view.js       # 统计看板（KPI / 节奏 / 日历 / TOP5 / 勋章 / 年度书单）
├── book-detail-data.js # 详情 VM（含单书阅读档案，纯函数）
├── detail-view.js      # 详情五 Tab（概览/书评/统计/热门划线/相似）
├── discover-data.js    # 发现页数据编排（搜索/推荐/朋友在读）
├── discover-view.js    # 发现页渲染
├── notes-data.js       # 笔记 VM + Markdown 导出（纯函数）
├── notes-view.js       # 笔记本列表 / 单书笔记 / 导出按钮
├── settings-view.js    # 设置模态（外观 / 目标 / 刷新间隔 / Key / 退出登录 / 清缓存）
├── update-data.js      # 更新检查（纯函数）
├── preview/server.js   # 本地视觉预览服务（npm run preview，代表数据）
├── build.sh            # 跨平台打包（macOS arm64/x64 · win32 · linux）
├── assets/icons/       # 应用图标（美短猫书 SVG + PNG + ICNS）
├── docs/screenshots/   # README 截图与预览图
├── test/               # node:test 单测（npm test，136 例）
└── release-notes-v*.md
```

## 登录态与隐私

- **Cookie / 登录态**：webview 分区 `persist:weread`，扫码一次，Chromium 自动落盘。
- **API Key**：`auth.json`（`manualKey` / `autoKey`），本地明文 JSON，不上传、不入库。
- **书桌列表 / 阅读目标 / 逐日历史**：壳页面 `localStorage`。

**路径**

| | |
| --- | --- |
| macOS 安装版 | `~/Library/Application Support/WeRead-PC/` |
| Windows 安装版 | `%APPDATA%/WeRead-PC/` |
| Linux 安装版 | `~/.config/WeRead-PC/` |
| 开发版 | 项目下 `.userdata/`（gitignore） |

关键文件：`auth.json`（Key）、`Partitions/weread/Cookies`（微信读书登录态）。应用内「设置」可退出登录（清 Cookie）与清除本地缓存；彻底删除 = 删这两个文件。`.gitignore` 已覆盖全部用户数据，仓库无凭据。

> ⚠️ `auth.json` 与 Cookie 文件在本机磁盘，勿整包外发。

## 接口与 User-Agent

- 页面只加载微信读书官方站点：网页书架、阅读器、`/r/weread-skills` 授权页。
- 书架数据在官方页面同源上下文里读取 `/web/shelf/sync`（网页版自身使用的接口）。
- 统计、书籍详情、笔记与发现页调用官方 Agent Gateway（`https://i.weread.qq.com/api/agent/gateway`），凭据为用户在官方授权页生成或手动填写的 `wrk-` API Key。
- User-Agent 由 `chrome-ua.js` 按当前平台与内置 Chromium 主版本生成标准桌面 Chrome UA（`Chrome/<major>.0.0.0`），不包含 `Electron` 或应用名；不伪造签名，不绕过登录/付费校验，不调用未公开接口。

## 已知限制

- 正文 canvas 渲染，**无法选中复制**、无法划词划线。
- 依赖网页版内部类名（`.wr_canvasContainer` 等），官方改版可能要改选择器。
- 统计 API 的 `skill_version` 已做自动跟随；若官方改接口语义仍需改代码。
- 官方接口只给**当月**逐日时长；年热力日历靠本地累积（`wereadpc.dailyHistory`），新装机器历史格子为空，随使用补齐。
- 界面与快捷键以 macOS 为第一公民（`hiddenInset` 标题栏、红绿灯嵌侧栏）；Windows/Linux 可运行但标题栏拖拽区未做逐平台精修。

## 待办

- [x] 记住上次缩放比例（含自动翻页间隔）
- [x] 每日阅读目标 + 侧栏进度条
- [ ] 沉浸式阅读模式
- [ ] 按字数而非时间自动翻页
- [ ] 书桌手动排序（置顶已支持）

## License

[MIT](LICENSE) © 2026 happut

<sub>本项目为第三方桌面壳，与微信读书 / 腾讯官方无关；仅加载官方站点、使用用户自己的登录态与官方授权 Key，不破解、不绕过任何付费与版权保护。</sub>