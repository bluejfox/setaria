# Setaria Harness

本地多项目 Harness 控制台（Electron 桌面应用，M1 版本）。UI 参考 Orca：克制的单色壳 + 状态色（Geist 字体、左图标栏 + 项目侧栏、平铺分隔列表、hairline 边框），后续继续调整。

## 当前能力（M1）

- **项目注册**：项目名称 + 仓库路径（支持多路径、`~`），会话按 jsonl 里的 `cwd` 自动归属到包含它的项目；总览会把未归类会话的工作目录列为建议项目，一键添加。
- **项目区分**：任务/会话全局列表按项目分组，侧栏项目列表即工作区入口，项目详情页只显示该项目数据。
- **Claude Code 会话采集**：扫描 `~/.claude/projects/*/*.jsonl`（尊重 `CLAUDE_CONFIG_DIR`），提取会话标题、首条请求、仓库路径、分支、模型、消息数、时间，以及 `TaskCreate` / `TaskUpdate` / `TodoWrite` 任务清单与自报状态。
- **任务管理**：人工确认状态（待确认 / 待办 / 进行中 / 已完成 / 已忽略），支持过滤、搜索、手动新建/删除任务；区分“Claude 自报完成”和“人工确认完成”。
- **待确认 Inbox**：新提取的任务默认待确认，确认后进入待办。
- **会话视图**：项目内/全局会话列表、搜索、右侧详情抽屉（首条请求、元数据、任务、打开仓库目录）。
- **重新扫描**：读取最新会话日志并合并任务状态，保留你的人工确认状态。
- **嵌入式终端（Claude Code，node-pty + xterm.js）**：项目页「终端」新建 Claude Code CLI 会话；会话抽屉「终端续跑」用 `claude --resume <会话ID>` 续跑。标签条 + 终端窗格（Orca 风格药丸标签/安静标题栏），退出后自动静默重扫。
- **ACP Chat（Claude Code，claude-agent-acp）**：项目页「新建对话」创建 ACP 会话；会话抽屉「Chat 续跑」用 `session/load` 回放历史。支持流式回复、计划（plan）、工具调用、权限确认卡片、模式切换（Manual/Accept edits/Plan/Auto）、停止与关闭。
- **每个会话的改动文件**：从会话 jsonl 的 `Edit/Write/MultiEdit/NotebookEdit` 工具调用与 `file-history-snapshot` / `file-history-delta` 记录提取；会话列表显示数量，会话抽屉列出文件（点击在访达中显示）。
- **每个会话的 Git 分支与提交历史**：解析会话内 Bash 的 `git commit` 输出（`[branch hash] subject` + 增删统计）、`git status` / `branch --show-current` / `checkout/switch` 命令还原使用过的分支（jsonl 自带的 `gitBranch` 恒为 HEAD，不使用）；会话列表显示最近分支与提交数；会话抽屉展示「Git 分支」（含切换顺序）和「Git 提交」列表（hash、分支、主题、文件数、+/-、时间），点击提交按需拉取 `git show` 展示文件列表与完整 diff（共用 DiffLines 组件）。
- **工作区 Git 改动（参考 Orca Diff viewer）**：项目页「改动」打开 Changes 标签页，展示 `git status` 全部改动（暂存/未暂存/重命名/删除/未跟踪）与对比 HEAD 的统一 diff，左侧文件列表 + 右侧带行号的增删着色 diff，支持刷新；右侧支持「当前改动 / 文件历史」切换，文件历史列出 `git log --follow` 的提交（hash、主题、作者、时间、+/-），点击提交展开该提交对此文件的 diff。
- **增量扫描**：解析结果按文件 mtime/size 缓存，重新扫描只读变化的 jsonl（实测全量扫描从数秒降到 ~100ms）。
- **当前仅支持 Claude Code**：Codex 日志 adapter、其他 ACP harness（gemini/opencode/dsh/hermes 等）暂未接入。

后续里程碑：Codex adapter、其他 ACP harness、一汽云流水线 + git 集成、合并现有 Markdown 待办。

## 开发

```bash
pnpm install   # Electron 二进制若下载慢，可加 ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
pnpm rebuild:node-pty  # node-pty 原生模块需按 Electron ABI 重新编译（重装依赖后执行）
pnpm dev       # 启动桌面窗口
pnpm test      # 解析器单测（vitest）
pnpm typecheck # 主进程 + 渲染进程类型检查
pnpm build     # 构建 out/
pnpm start     # 运行构建产物
```

本地数据保存在 Electron `userData/data.json`（macOS：`~/Library/Application Support/Setaria Harness/data.json`）。
