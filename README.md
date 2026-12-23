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
<thead>
<tr>
<th width="50%" align="left">功能</th>
<th width="50%" align="left">截图</th>
</tr>
</thead>
<tr>
<td width="50%" valign="middle">

### 任务列表

按项目查看任务；会话提取的任务进入「待确认」，列表按状态页签过滤并显示数量。

</td>
<td width="50%">

<img src="docs/assets/screenshots/tasks-list.jpg" alt="任务列表" width="100%" />

</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 任务看板

按状态列展示卡片，支持拖拽卡片跨列修改状态；页签仅在列表模式显示。

</td>
<td width="50%">

<img src="docs/assets/screenshots/tasks-board.jpg" alt="任务看板" width="100%" />

</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 任务详情

编辑标题、描述、状态、优先级、截止日期、标签；评论与活动分栏，支持 Chat / 终端续跑来源会话。

</td>
<td width="50%">

<img src="docs/assets/screenshots/task-detail.jpg" alt="任务详情" width="100%" />

</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 会话管理

按项目查看会话与已归档会话；支持搜索、归档、恢复与物理删除，自动分析会话总结与任务。

</td>
<td width="50%">

<img src="docs/assets/screenshots/sessions.jpg" alt="会话列表" width="100%" />

</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 会话详情

查看首条请求、AI 总结、改动文件、Git 分支与提交；提交按仓库分组并可折叠。

</td>
<td width="50%">

<img src="docs/assets/screenshots/session-detail.jpg" alt="会话详情" width="100%" />

</td>
</tr>
</table>

**其他能力**

- **Chat / 终端**：用 ACP Chat 或嵌入式终端新建会话，也可续跑已有会话。
- **Git 改动**：查看工作区 diff 与文件历史，展开单个提交的文件差异。
- **项目与扫描**：按仓库路径归属项目，增量扫描会话日志，未归类目录可一键添加为项目。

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
