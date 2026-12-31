# WeRead PC v0.9.4

默认布局改为「左侧书桌 + 右侧单栏阅读」，新增窗口宽度磁吸与标准 Chrome UA。

### 新增

- **默认单栏书桌布局**：启动默认窗口 1259px（左侧书桌 200px + 右侧阅读区 1059px）；阅读区 ≤1059px 为单栏、≥1060px 自动双栏；折叠侧栏时自动适配 1119px
- **恢复上次阅读**：启动自动打开上次读的书；退出登录后停止自动恢复
- **窗口宽度磁吸**：手动拖宽窗口靠近单栏极限宽度（展开侧栏 1259px / 折叠侧栏 1119px）±24px 内自动吸入对齐；继续拖出范围即可脱离，不锁死窗口；左右边缘均支持并保持对侧边缘固定
- **单页按钮**：改为按真实单栏/双栏阈值切换，并随窗口宽度同步状态

### 体验优化

- **标准 Chrome UA**：按当前平台与内置 Chromium 主版本生成标准桌面 Chrome UA（如 `Chrome/130.0.0.0`），不包含 `Electron` 或应用名；页面与接口仅使用微信读书官方网页与官方 Agent Gateway，不调用未公开接口
- 单测覆盖扩展至 126 例（新增单栏宽度阈值与 Chrome UA 测试）

### 下载与安装

| 平台 | 包 | 首次打开 |
| --- | --- | --- |
| macOS · Apple Silicon | `WeRead-PC-macOS-arm64-0.9.4.zip` | 拖进「应用程序」；未公证，右键 → 打开，或 `xattr -cr /Applications/WeRead-PC.app` |
| macOS · Intel | `WeRead-PC-macOS-x64-0.9.4.zip` | 同上 |
| Windows · x64 | `WeRead-PC-win32-x64-0.9.4.zip` | 解压进 `WeRead-PC/`，双击 `WeRead-PC.exe`；SmartScreen 选「仍要运行」 |
| Linux · x64 | `WeRead-PC-linux-x64-0.9.4.zip` | 解压进 `WeRead-PC/`，`./weread-pc --no-sandbox` |

> **验证状态**：macOS arm64 开发态实测通过（126 例单测全过；默认 1259 单栏、1059/1060 边界、自动恢复上次阅读、折叠侧栏 1119、真实鼠标拖动磁吸与脱离、各会话标准 Chrome UA 均已验证）；其余平台为同源交叉构建，结构一致但未在对应系统实测。Linux 便携包内 chrome-sandbox 非 root SUID，需 `--no-sandbox` 启动。问题欢迎提 Issue。

### 从源码运行

```bash
npm install
npm start
npm test    # 126 例单测
```
