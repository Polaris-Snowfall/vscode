# 构建指南（含粘贴管控特性的 Code - OSS）

本仓库是 Code - OSS（VS Code 开源版）+ 编辑器粘贴管控特性。本文档说明如何构建**可运行的 Windows 发行物**（便携 zip 与安装程序 exe），以及如何在本地起开发实例。

> 产物品牌为 Code - OSS（无微软商标与专有服务），粘贴管控默认开启，可用设置 `enterprise.dlp.pasteGuard.enabled` 关闭，详见 [PASTE_GUARD.md](PASTE_GUARD.md)。

## 为什么 Windows 包必须在 Windows 上构建

VS Code 打包管线有两处强平台绑定：

1. 打包直接拷贝本机 `node_modules` 的原生模块（`node-pty`、`@vscode/spdlog`、`kerberos` 等的 `.node` 文件按宿主平台编译）——Linux 上编出的是 ELF，装进 Windows 包运行时必崩；
2. 安装程序依赖 Inno Setup（`ISCC.exe`）与 `rcedit`（均为 Windows 原生工具），且打包时要用 `rcedit` 给 `.node` / `rg.exe` 写入版本资源。

因此提供两条官方等价路径：**GitHub Actions（零本地环境）** 或 **本地 Windows 构建**。

## 路径一：GitHub Actions 自动构建并发布 Release（推荐）

仓库自带工作流 [.github/workflows/build-win32.yml](.github/workflows/build-win32.yml)：

```bash
git clone https://github.com/Polaris-Snowfall/vscode.git
cd vscode
git checkout cursor/paste-guard-818b

# 方式 A：推标签，构建完成后自动创建 GitHub Release 并上传 exe + zip
git tag v1.135.0-pasteguard.1
git push origin v1.135.0-pasteguard.1

# 方式 B：GitHub 网页 → Actions → Build Windows Release → Run workflow
#        只构建不上 Release，产物在运行的 Artifacts 里（保留 30 天）
```

构建产物：

| 产物 | 说明 |
| --- | --- |
| `VSCodeUserSetup-x64-<version>.exe`（`.build/win32-x64/user-setup/`） | 用户级安装程序（免管理员权限，推荐分发） |
| `VSCode-win32-x64-portable.zip` | 便携包，解压后运行 `Code - OSS.exe` |

产物未签名：SmartScreen 首次运行会提示“未知发布者”，属正常现象；如需消除需自行接入 EV 证书签名（`npm run gulp -- vscode-win32-x64-user-setup -- --sign` 并配置 ESRP/签名服务）。

## 路径二：本地 Windows 构建

### 环境准备（Windows 10/11 x64）

1. **Git**
2. **Node.js**：版本以仓库 `.nvmrc` 为准（可用 [nvm-windows](https://github.com/coreybutler/nvm-windows) 或 [fnm](https://github.com/Schnizl/fnm) 管理：`nvm install` / `fnm use`）
3. **Visual Studio Build Tools 2022**：勾选「使用 C++ 的桌面开发」工作负载（node-gyp 编译原生模块用）
4. **Python 3.12**（node-gyp 依赖；不要用 3.13+ 以外的过旧版本）

其余约束：路径**不要含空格**；预留约 15 GB 磁盘；全程勿开杀软实时扫描 `node_modules`（会显著拖慢）。

### 构建步骤

```powershell
git clone -b cursor/paste-guard-818b https://github.com/Polaris-Snowfall/vscode.git
cd vscode

npm ci                      # 安装依赖（含原生模块编译，约 10-25 分钟）
npm run compile             # 编译校验（可选但建议；约 15-25 分钟）

npm run gulp -- vscode-win32-x64              # 打包到 ..\VSCode-win32-x64
npm run gulp -- vscode-win32-x64-inno-updater # 打包 tools\inno_updater.exe（安装程序需要）
npm run gulp -- vscode-win32-x64-user-setup   # 产出用户安装程序 exe
```

产物位置：

- 安装程序：`.build\win32-x64\user-setup\*.exe`
- 免安装目录：`..\VSCode-win32-x64\`（直接运行其中 `Code - OSS.exe` 即可，即“便携版”）

需要系统级安装程序（给所有用户安装、需管理员）时改用 `vscode-win32-x64-system-setup`。

### 开发调试（不起安装包，直接从源码跑）

```powershell
npm ci
npm run watch          # 增量编译，保持运行
.\scripts\code.bat     # 另开一个终端启动开发实例
```

## 常见问题

| 问题 | 处理 |
| --- | --- |
| `npm ci` 卡在 node-gyp / kerberos | 确认已装 VS Build Tools 的 C++ 工作负载；kerberos 失败不影响核心功能（可重试） |
| node-gyp 下载 Electron 头文件报 `ECONNRESET` / TLS 断开 | electronjs.org 在国内常被重置。把仓库根目录 `.npmrc` 的 `disturl` 改为镜像：`disturl="https://npmmirror.com/mirrors/electron/"`（`target` 保持不变），并设 `$env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"` 后重跑 `npm ci`；有代理则直接 `$env:HTTPS_PROXY` 亦可 |
| `npm ci` 报 node 版本不符 | 必须使用 `.nvmrc` 指定的 Node v24.18.0（nvm-windows：`nvm install 24.18.0 && nvm use 24.18.0`）；其自带 npm 11.x 满足 `<12` 的要求 |
| `EBUSY` / `EPERM` 删除 node_modules 失败 | 关掉正在运行的 Code - OSS 实例、编辑器和占用目录的资源管理器窗口；把源码目录加入 Defender/杀软排除列表；删 `node_modules` 后重跑 |
| gulp 任务报内存不足 | 已内置 `--max-old-space-size=8192`；仍失败则关闭其他程序后重试 |
| 杀软误报 `rg.exe` / `Code - OSS.exe` | 未签名产物的常见现象，加白名单即可 |
| 打包日志出现 `[prepareBuiltInCopilotRipgrepShim] ... skipping ripgrep shim` 警告 | 上游打包管线在 Windows 宿主编译内置 Copilot 扩展时可能漏拷其 `node_modules`（反斜杠 glob 缺陷；官方 CI 走 VSIX 不经此路径）。本分支已改为告警跳过，不影响编辑器与粘贴管控功能；如需完整的 Copilot 聊天扩展，先确认 `extensions\copilot\node_modules\@github\copilot\sdk` 存在再重新打包 |
| 想改品牌名/图标 | 改 `product.json` 的 `nameShort`/`nameLong` 与 `resources\win32\code.ico` 后重新打包 |

## 验证构建产物中的粘贴管控

安装/解压后：

1. 在工作区文件里复制一段文字，粘贴到另一文件 —— 应直接粘贴不弹窗；
2. 从浏览器复制文字，在编辑器里 Ctrl+V —— 应弹出「粘贴告警」，可展开预览、可取消；
3. 设置 `enterprise.dlp.pasteGuard.enabled: false` 后 —— 外部粘贴也不再弹窗。
