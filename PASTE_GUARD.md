# 编辑器粘贴管控（Paste Guard）

对工作台**文本编辑器**的粘贴动作（工作区文件与 untitled）增加来源识别与确认弹窗。只改 VS Code 源码，不涉及任何系统层能力。

## 行为规则

| 粘贴内容来源 | 行为 |
| --- | --- |
| 在当前窗口、当前工作区的编辑器中复制/剪切 | 直接粘贴，不弹窗 |
| 在当前窗口的 untitled 编辑器中复制 | 直接粘贴，不弹窗 |
| 外部应用、工作区外打开的文件、来源不明 | 弹出模态「粘贴告警」，确认后才写入 |
| `enterprise.dlp.pasteGuard.enabled = false` | 全部直接粘贴（与上游一致） |

弹窗提供「继续粘贴」/「取消」，Esc 或关窗等同取消；预览区默认收起，点「查看将要粘贴的内容」展开（文本超过 50 000 字符会截断并注明；文件列表最多列 20 个；图片仅显示字节数）。同一时间只允许一个确认框，重复触发会被忽略。

## 开关

```jsonc
// settings.json（MACHINE 级配置）
"enterprise.dlp.pasteGuard.enabled": false
```

默认 `true`。

## 覆盖的入口

- 键盘快捷键粘贴（macOS `⌘V`，Windows/Linux `Ctrl+V` / `Shift+Insert`）
- 编辑器右键菜单「粘贴」
- 原生菜单栏 Edit > Paste、`Paste As` 等所有最终走 DOM `paste` 事件的编辑器粘贴路径

实现上拦截点位于所有桌面粘贴的唯一汇聚处 `CopyPasteController.handlePaste`（见 `src/vs/editor/contrib/dropOrPasteInto/browser/copyPasteController.ts` 中新增的 `registerEditorPasteInterceptor` / `registerEditorCopyListener` 钩子）。「继续粘贴」后完全走原有粘贴管线（多光标、paste as、语言 provider 均保留）。

## 不覆盖（明确非范围）

- 文件拖拽 / 资源管理器「粘贴文件」/ 终端粘贴 / Chat、Webview 粘贴
- 系统全局剪贴板监控；不改动、不清空系统剪贴板
- Web 端命令面板触发的粘贴回退路径（`triggerPaste` 不可用时经 `readText` 直插，桌面端不存在该路径）
- 跨窗口来源识别：另一窗口复制的相同内容会被视为外部来源（弹窗），这比“同工作区免弹窗”更保守
- 若外部复制的内容与上一次区内复制逐字节相同，会被误判为区内复制（与 VS Code 自带 `InMemoryClipboardMetadataManager` 同样的内存文本比对策略，内容不落盘、不日志）

## 实现结构

```
src/vs/workbench/contrib/pasteGuard/
  browser/pasteGuard.contribution.ts   # contribution 注册、配置注册、钩子接线
  browser/pasteGuardService.ts         # IPasteGuardService：印记存取 / 粘贴判定 / 预览组装 / 弹窗互斥
  browser/pasteGuardDialog.ts          # 模态确认框（base Dialog + renderBody 折叠预览）
  common/pasteGuard.ts                 # 纯函数：shouldConfirmPaste / classifyCopyOrigin / buildPastePreview
  test/browser/pasteGuard.test.ts      # 判定与预览单测
```

来源识别：编辑器复制/剪切时在内存中记录 `{text, origin, workspaceId}` 印记（`origin` 为 `workspace` 或 `internal-untitled`；工作区外文件不打标）。粘贴时逐字节比对粘贴文本与印记文本，且来源合法才免弹窗。日志仅记录 `paste-guard confirmed` / `paste-guard cancelled` / `paste-guard skipped-internal` 三个事件名，不含剪贴板内容。

## 手动验收

| # | 操作 | 期望 |
| --- | --- | --- |
| 1 | 工作区文件 A 复制文本，在文件 B Ctrl/Cmd+V | 不弹窗，直接粘贴 |
| 2 | 工作区文件右键复制，另一文件右键粘贴 | 同上 |
| 3 | 浏览器复制一段文字，在工作区文件 Ctrl/Cmd+V | 弹窗；取消则不出现该文字 |
| 4 | 同上，展开预览应能看到刚复制的文字；点继续粘贴 | 文字按原粘贴逻辑进入编辑器 |
| 5 | 用系统记事本复制，编辑器右键粘贴 | 同 3，弹窗 |
| 6 | 打开工作区外文件，全选复制，粘贴进工作区文件 | 弹窗 |
| 7 | 键盘输入（非粘贴） | 不受影响 |
| 8 | 关闭 `enterprise.dlp.pasteGuard.enabled` | 外部粘贴也不弹窗 |
| 9 | 预览展开/收起 | 默认收起，展开能看到内容 |
| 10 | 菜单栏 Edit > Paste 粘贴外部内容 | 弹窗 |

## 测试

```bash
./scripts/test.sh --runGlob '**/pasteGuard/test/browser/*.test.js'
```

（需先 `npm install` 并 `npm run compile`；无显示环境可用 `xvfb-run` 包裹。）
