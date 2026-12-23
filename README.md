<h1 align="center">Setaria Harness</h1>

<p align="center">
  多项目 Harness 控制台 —— 追踪 Claude Code 会话做了什么，统一管理项目任务、Git 与流水线。
</p>

<p align="center">
  Electron · React · TypeScript · Zustand · Tailwind CSS · xterm.js · ACP
</p>

Setaria Harness 是一个独立桌面应用，面向同时负责多个 toB 项目的开发者。不同项目有不同任务，任务过多时很难知道某个 Claude Code 会话执行了什么、是否执行完，同时还需要接入各项目对应的 Git 仓库、流水线等企业基础设施。应用读取本地 harness 会话日志，把会话、待确认待办、任务、提交和文件改动汇总到一个工作区，并支持随时在 Chat 或终端中续跑会话。

**目标**

- **项目管理**：按项目组织仓库、会话与任务，随时查询「哪些任务还没完成」。
- **本地 Harness 接入（核心）**：调用并接入本地的 Claude Code、Codex 等 harness，查看每个会话做了什么、是否完成；当前已实现 Claude Code，Codex 等后续接入。
- **企业基础设施集成**：接入 Git，以及 toB 项目对应的流水线（查看流水线状态等；规划中）。
- **待确认待办**：自动从会话提取的任务先进入「待确认」，由人工确认；支持手动新建任务，后续与现有 Markdown 待办合并。

交互与 UI 参考 [Orca](https://github.com/stablyai/orca)（包括任务功能与 Git 接入交互）；任务评论与活动历史的分栏方式参考 Jira。任务系统当前为本地 provider，预留 `TaskSourceProvider` 接口，后续接入 GitHub / Jira 等其他任务源。

## 功能

<table>
<tr>
<td width="34%" valign="top">

### 项目工作台

</td>
<td width="66%" valign="top">

注册项目名称与一个或多个仓库路径（支持 `~`），会话按 jsonl 中的 `cwd` 自动归属到对应项目。总览页会把未归类会话的工作目录列为建议项目，一键添加。

左侧图标栏提供「总览 / 任务 / 会话」三个入口，项目列表位于其右侧：

- 点击「任务」：显示当前项目的任务页；未选择过项目时默认显示第一个项目。
- 点击「会话」：显示当前项目的会话页。
- 点击项目名称：根据左侧当前选择的「任务 / 会话」进入对应页面。
- 「未归类会话」单独列出，不归属任何项目。

</td>
</tr>
<tr>
<td valign="top">

### 任务管理

</td>
<td valign="top">

任务存储在本地 `data.json`，`LocalTaskSource` 实现 `TaskSourceProvider` 接口（`src/main/taskSource.ts`），预留 GitHub / Jira 等后续任务源。

- 字段：标题、描述、状态列、优先级（P0-P3）、标签、截止日期、项目、来源会话、评论、活动历史。
- 任务页：提供「列表 / 看板」两种视图。
  - 列表模式：按状态页签展示「所有 / 待确认 / 未完成 / 已完成 / 已取消」，页签右侧显示数量。
  - 看板模式：按状态列展示卡片，支持拖拽卡片跨列修改状态；任务页签仅在列表模式显示。
- 标题修改：任务列表、看板卡片、会话任务列表和任务详情抽屉均支持修改任务名称。
- 任务详情抽屉：
  - 行内编辑标题、描述、状态、优先级、截止日期、项目、标签。
  - 评论与活动分为两个页签：评论用于记录任务当前情况，支持编辑、删除并标记已编辑；活动只读展示创建、状态、字段修改、会话等历史。
  - 有来源会话的任务支持「Chat 续跑 / 终端续跑」恢复该会话继续处理。
  - 无来源会话的任务支持「Chat 开始处理 / 终端开始处理」发起 ACP 对话或 Claude Code 终端并带入任务上下文。
- 待确认待办：会话分析自动提取的任务默认进入「待确认」状态，在同一列表/看板中过滤，人工确认后进入后续状态。

</td>
</tr>
<tr>
<td valign="top">

### 会话采集与分析

</td>
<td valign="top">

扫描 `~/.claude/projects/*/*.jsonl`（尊重 `CLAUDE_CONFIG_DIR`），提取会话标题、首条请求、仓库路径、分支、模型、消息数、时间，以及 `TaskCreate` / `TaskUpdate` / `TodoWrite` 任务清单与自报状态。

- 增量扫描：解析结果按文件 mtime/size 缓存，只重新读取变化的 jsonl。
- AI 分析（固定提示词）：`src/main/sessionAnalysis.ts` 对本月会话调用 `claude -p --output-format json --json-schema`，禁用工具、不落盘会话；输出会话总结与任务列表，按文件指纹缓存在 `data.json.sessionAnalyses`。
- 会话页：显示当前项目的会话，包含「会话」与「已归档」两个页签；会话详情抽屉展示首条请求、元数据、总结、任务、改动文件、Git 分支与提交、打开仓库目录。
- 会话归档 / 恢复 / 删除：
  - 归档：把会话 jsonl、同会话子目录、`~/.claude/file-history/<id>`、`~/.claude/tasks/<id>` 打包为 tar.gz 存到 `userData/session-archives/`，并从 `~/.claude` 移除。
  - 恢复：解压回原始路径并重新扫描，任务与分析记录仍保留。
  - 删除：物理删除会话相关文件、归档包及提取的任务。

</td>
</tr>
<tr>
<td valign="top">

### Chat 与终端

</td>
<td valign="top">

两种方式都可以新建会话或续跑已有会话，共享同一份 Claude Code 会话上下文。

- **ACP Chat**（`claude-agent-acp`）：项目页「新建对话」创建 ACP 会话；会话抽屉「Chat 续跑」通过 `session/load` 回放历史。支持流式回复、计划（plan）、工具调用、权限确认卡片、模式切换（Manual / Accept edits / Plan / Auto）、停止与关闭。
- **嵌入式终端**（node-pty + xterm.js）：项目页「终端」新建 Claude Code CLI 会话；会话抽屉「终端续跑」执行 `claude --resume <会话ID>`。标签条 + 终端窗格，退出后自动静默重扫。
- 会话抽屉打开归档会话或不存在会话时给出对应提示。

</td>
</tr>
<tr>
<td valign="top">

### Git 与改动

</td>
<td valign="top">

- **工作区改动**：项目页「改动」打开 Changes 标签页，展示 `git status` 全部改动（暂存/未暂存/重命名/删除/未跟踪）与对比 HEAD 的统一 diff；左侧文件列表 + 右侧带行号增删着色的 diff。
- **文件历史**：Changes 页可切换「当前改动 / 文件历史」，列出 `git log --follow` 提交并展开单文件 diff。
- **会话改动文件**：从会话 jsonl 的 `Edit/Write/MultiEdit/NotebookEdit` 与 `file-history-snapshot` / `file-history-delta` 提取；已过滤掉位于 Git 仓库内的文件，只展示非 Git 仓库文件。
- **会话 Git 分支与提交**：解析会话内 Bash 的 `git commit` 输出与 `git status` / `branch` / `checkout` / `switch` 命令还原使用过的分支；提交列表按仓库名分组、支持折叠，仓库名通过 `rev-parse` 与提交 hash 反查解析，worktree 显示主仓库名。

</td>
</tr>
</table>

## 当前限制

- 当前仅支持 Claude Code：Codex 日志 adapter、其他 ACP harness（gemini / opencode / dsh / hermes 等）暂未接入。
- 仅提供桌面本地模式，暂未支持远程主机或云端执行。

后续里程碑：Codex adapter、其他 ACP harness、流水线集成（查看流水线状态等）、合并现有 Markdown 待办。

## 开发

```bash
pnpm install          # Electron 二进制若下载慢，可加 ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
pnpm rebuild:node-pty # node-pty 原生模块需按 Electron ABI 重新编译（重装依赖后执行）
pnpm dev              # 启动桌面窗口
pnpm test             # 解析器单测（vitest）
pnpm typecheck        # 主进程 + 渲染进程类型检查
pnpm build            # 构建 out/
pnpm start            # 运行构建产物
```

## 本地数据

- 应用数据：Electron `userData/data.json`（macOS：`~/Library/Application Support/Setaria Harness/data.json`），保存项目、任务、任务列、归档记录与会话分析缓存。
- 会话归档包：`userData/session-archives/<sessionId>.tar.gz`。
- Claude Code 会话目录：`~/.claude/projects/`（遵循 `CLAUDE_CONFIG_DIR`）。
