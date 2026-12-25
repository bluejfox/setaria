import { promises as fs } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import type {
  HarnessTaskStatus,
  SessionChangedFile,
  SessionCommit,
  SessionFileChangeEvent
} from '../shared/types'
import { discoverChildRepos, findRepoForCommit, getRepoIdentity } from './git'

export interface ParsedClaudeTask {
  taskKey: string
  title: string
  description: string
  status: HarnessTaskStatus
  order: number
  createdAt: string
  updatedAt: string
}

export interface ParsedClaudeSession {
  id: string
  title: string
  cwd: string
  gitBranch?: string
  model?: string
  firstPrompt: string
  messageCount: number
  startedAt: string
  updatedAt: string
  filePath: string
  changedFiles: SessionChangedFile[]
  branches: string[]
  commits: SessionCommit[]
  tasks: ParsedClaudeTask[]
}

function repoCandidateFromCommand(command: string, cwd: string): string {
  let dir = cwd
  const re = /(?:^|&&|;|\n)\s*cd\s+(?:"([^"]+)"|'([^']+)'|([^\s&;]+))/g
  let match: RegExpExecArray | null
  while ((match = re.exec(command))) {
    const target = match[1] || match[2] || match[3]
    if (!target || target === '-') continue
    dir = isAbsolute(target) ? target : resolve(dir || '.', target)
  }
  return dir
}

const FILE_EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])

function isValidBranchName(value: string): boolean {
  if (!value || value === 'HEAD') return false
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(value)) return false
  if (value.endsWith('-') || value.endsWith('/') || value.includes('->')) return false
  if (/^[0-9a-f]{7,40}$/i.test(value)) return false
  return true
}

function resolveTrackingPath(rawPath: string, realParentDir?: string): string {
  if (!rawPath) return ''
  if (isAbsolute(rawPath)) return rawPath
  if (realParentDir) return join(realParentDir, basename(rawPath))
  return rawPath
}

export function claudeProjectsRoots(): string[] {
  const home = homedir()
  const roots = [join(process.env.CLAUDE_CONFIG_DIR || join(home, '.claude'), 'projects'), join(home, '.claude', 'projects')]
  return [...new Set(roots)]
}

function mapStatus(raw: unknown): HarnessTaskStatus {
  if (raw === 'pending' || raw === 'in_progress' || raw === 'completed') return raw
  return 'unknown'
}

function blockText(content: unknown): string {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((block: any) => (typeof block === 'string' ? block : block?.type === 'text' ? (block.text ?? '') : ''))
      .filter(Boolean)
      .join('\n')
  }
  return ''
}

function userPromptText(entry: any): string | null {
  const message = entry?.message
  if (!message || message.role !== 'user') return null
  const content = message.content
  let text = ''
  if (typeof content === 'string') {
    text = content
  } else if (Array.isArray(content)) {
    if (content.some((block: any) => block?.type === 'tool_result')) return null
    text = content
      .filter((block: any) => block?.type === 'text' && typeof block.text === 'string')
      .map((block: any) => block.text)
      .join('\n')
  }
  text = text.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').trim()
  if (!text || text.startsWith('<')) return null
  return text
}

function pickSessionCwd(cwdCounts: Map<string, number>): string {
  let best = ''
  let bestCount = -1
  for (const [cwd, count] of cwdCounts) {
    if (count > bestCount || (count === bestCount && cwd.length < best.length)) {
      best = cwd
      bestCount = count
    }
  }
  return best
}

export function parseClaudeSession(raw: string, filePath: string): ParsedClaudeSession {
  let sessionId = ''
  let aiTitle = ''
  let agentName = ''
  let gitBranch: string | undefined
  let model: string | undefined
  let firstPrompt = ''
  let messageCount = 0
  let startedAt = ''
  let updatedAt = ''
  const cwdCounts = new Map<string, number>()
  let tempSeq = 0
  const tasks = new Map<string, ParsedClaudeTask>()
  const callToTaskKey = new Map<string, string>()
  let latestTodos: Array<{ content: string; status: unknown }> | null = null
  let latestTodosAt = ''
  const fileMap = new Map<string, { edits: number; tools: Set<string>; lastAt: string }>()
  const recordFile = (rawPath: string, tool: string, ts: string, isEdit: boolean) => {
    if (!rawPath) return
    const entry = fileMap.get(rawPath) ?? { edits: 0, tools: new Set<string>(), lastAt: '' }
    if (isEdit) entry.edits++
    if (tool) entry.tools.add(tool)
    if (ts && ts > entry.lastAt) entry.lastAt = ts
    fileMap.set(rawPath, entry)
  }
  const commits: SessionCommit[] = []
  const branchEvents: Array<{ ts: string; branch: string }> = []
  const pendingBash = new Map<string, { command: string; cwd: string; ts: string }>()
  const noteBranch = (branch: string, ts: string) => {
    const value = branch.trim()
    if (!isValidBranchName(value)) return
    branchEvents.push({ ts: ts || '', branch: value })
  }
  const handleBashResult = (
    call: { command: string; cwd: string; ts: string },
    output: string,
    ts: string,
    entryCwd: string
  ) => {
    const command = call.command
    const time = ts || call.ts
    if (command.includes('git commit') || /\[[^\s\]]+\s+[0-9a-f]{7,40}\]/.test(output)) {
      const re = /\[([^\s\]]+)(?:\s+\(root-commit\))?\s+([0-9a-f]{7,40})\]\s*([^\n]*)/g
      const matches: Array<{ index: number; branch: string; hash: string; subject: string }> = []
      let match: RegExpExecArray | null
      while ((match = re.exec(output))) {
        const branch = match[1]
        if (branch.startsWith('(') || branch === 'detached' || !isValidBranchName(branch)) continue
        matches.push({ index: match.index, branch, hash: match[2], subject: match[3].trim() })
      }
      for (let i = 0; i < matches.length; i++) {
        const item = matches[i]
        const segment = output.slice(item.index, i + 1 < matches.length ? matches[i + 1].index : output.length)
        const stats = /(\d+)\s+files?\s+changed(?:,\s*(\d+)\s+insertions?\(\+\))?(?:,\s*(\d+)\s+deletions?\(-\))?/.exec(
          segment
        )
        commits.push({
          hash: item.hash,
          branch: item.branch,
          subject: item.subject,
          committedAt: time,
          repoPath: repoCandidateFromCommand(command, call.cwd || entryCwd || ''),
          filesChanged: stats ? Number(stats[1]) : undefined,
          insertions: stats ? Number(stats[2] ?? 0) : undefined,
          deletions: stats ? Number(stats[3] ?? 0) : undefined
        })
        noteBranch(item.branch, time)
      }
    }
    for (const match of output.matchAll(/^On branch (\S+)/gm)) noteBranch(match[1], time)
    if (/(?:branch\s+--show-current|rev-parse\s+--abbrev-ref)/.test(command)) {
      const first = output
        .split('\n')
        .map((line) => line.trim())
        .find((line) => isValidBranchName(line))
      if (first) noteBranch(first, time)
    }
  }

  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    if (line.includes('"type":"attachment"')) continue
    let entry: any
    try {
      entry = JSON.parse(line)
    } catch {
      continue
    }
    if (!sessionId && typeof entry.sessionId === 'string') sessionId = entry.sessionId
    if (entry.type === 'ai-title' && typeof entry.aiTitle === 'string') aiTitle = entry.aiTitle
    if (entry.type === 'agent-name' && typeof entry.agentName === 'string') agentName = entry.agentName
    if (!gitBranch && typeof entry.gitBranch === 'string' && entry.gitBranch !== 'HEAD') gitBranch = entry.gitBranch
    if (typeof entry.cwd === 'string' && entry.cwd) cwdCounts.set(entry.cwd, (cwdCounts.get(entry.cwd) ?? 0) + 1)
    if (typeof entry.timestamp === 'string') {
      if (!startedAt || entry.timestamp < startedAt) startedAt = entry.timestamp
      if (!updatedAt || entry.timestamp > updatedAt) updatedAt = entry.timestamp
    }

    if (entry.type === 'file-history-delta' && typeof entry.trackingPath === 'string') {
      const backup = entry.backup ?? {}
      const resolved = resolveTrackingPath(entry.trackingPath, backup.realParentDir)
      recordFile(resolved, 'history', entry.timestamp || backup.backupTime || '', false)
    } else if (entry.type === 'file-history-snapshot' && entry.snapshot?.trackedFileBackups) {
      for (const [key, value] of Object.entries(entry.snapshot.trackedFileBackups)) {
        const resolved = resolveTrackingPath(key, (value as any)?.realParentDir)
        recordFile(resolved, 'history', entry.timestamp || (value as any)?.backupTime || '', false)
      }
    }

    const message = entry.message
    if (!message || typeof message !== 'object') continue
    if (message.role !== 'user' && message.role !== 'assistant') continue
    messageCount++

    if (entry.type === 'user' && !entry.isMeta && !firstPrompt) {
      const prompt = userPromptText(entry)
      if (prompt) firstPrompt = prompt.slice(0, 800)
    }
    if (message.role === 'assistant' && !model && typeof message.model === 'string' && message.model !== '<synthetic>') {
      model = message.model
    }

    const content = message.content
    if (!Array.isArray(content)) continue
    for (const block of content) {
      if (!block || typeof block !== 'object') continue
      if (block.type === 'tool_use') {
        const input = block.input ?? {}
        const ts = typeof entry.timestamp === 'string' ? entry.timestamp : ''
        if (block.name === 'TaskCreate') {
          tempSeq++
          const key = `tmp:${block.id ?? tempSeq}`
          callToTaskKey.set(String(block.id ?? ''), key)
          tasks.set(key, {
            taskKey: key,
            title: String(input.subject ?? '未命名任务'),
            description: String(input.description ?? ''),
            status: 'pending',
            order: tempSeq,
            createdAt: ts,
            updatedAt: ts
          })
        } else if (block.name === 'TaskUpdate') {
          const taskId = String(input.taskId ?? '')
          if (!taskId) continue
          let task = tasks.get(taskId)
          if (!task) {
            tempSeq++
            task = {
              taskKey: taskId,
              title: `任务 #${taskId}`,
              description: '',
              status: 'pending',
              order: tempSeq,
              createdAt: ts,
              updatedAt: ts
            }
            tasks.set(taskId, task)
          }
          if (input.status != null) task.status = mapStatus(input.status)
          if (typeof input.subject === 'string' && input.subject) task.title = input.subject
          if (typeof input.description === 'string' && input.description) task.description = input.description
          if (ts) task.updatedAt = ts
        } else if (block.name === 'TodoWrite') {
          const todos = Array.isArray(input.todos) ? input.todos : []
          latestTodos = todos.map((todo: any) => ({
            content: String(todo?.content ?? ''),
            status: todo?.status
          }))
          latestTodosAt = ts
        } else if (FILE_EDIT_TOOLS.has(block.name)) {
          const rawPath = String(input.file_path ?? input.notebook_path ?? input.path ?? '')
          if (rawPath) recordFile(rawPath, block.name, ts, true)
        } else if (block.name === 'Bash') {
          const command = typeof input.command === 'string' ? input.command : ''
          if (block.id) {
            pendingBash.set(String(block.id), {
              command,
              cwd: typeof entry.cwd === 'string' ? entry.cwd : '',
              ts
            })
          }
          for (const match of command.matchAll(
            /\bgit\s+(?:checkout|switch)\s+(?:-[bBcC]\s+)?(?![-\s])([A-Za-z0-9][A-Za-z0-9._\/-]*)/g
          )) {
            noteBranch(match[1], ts)
          }
        }
      } else if (block.type === 'tool_result') {
        const toolUseId = String(block.tool_use_id ?? '')
        const bashCall = pendingBash.get(toolUseId)
        if (bashCall) {
          pendingBash.delete(toolUseId)
          handleBashResult(bashCall, blockText(block.content), typeof entry.timestamp === 'string' ? entry.timestamp : '', typeof entry.cwd === 'string' ? entry.cwd : '')
        }
        const key = callToTaskKey.get(toolUseId)
        if (!key) continue
        const task = tasks.get(key)
        if (!task) continue
        const match = /Task #(\d+)/.exec(blockText(block.content))
        if (!match) continue
        tasks.delete(key)
        task.taskKey = match[1]
        tasks.set(match[1], task)
        callToTaskKey.delete(toolUseId)
      }
    }
  }

  if (tasks.size === 0 && latestTodos) {
    latestTodos.forEach((todo, index) => {
      const key = `todo:${index + 1}`
      tasks.set(key, {
        taskKey: key,
        title: todo.content || `待办 ${index + 1}`,
        description: '',
        status: mapStatus(todo.status),
        order: index + 1,
        createdAt: latestTodosAt,
        updatedAt: latestTodosAt
      })
    })
  }

  const orderedTasks = [...tasks.values()].sort((a, b) => {
    const na = Number(a.taskKey)
    const nb = Number(b.taskKey)
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb
    return a.order - b.order
  })

  if (!sessionId) sessionId = basename(filePath, '.jsonl')
  const title = aiTitle || agentName || firstPrompt.slice(0, 80) || sessionId.slice(0, 8)
  const sessionCwd = pickSessionCwd(cwdCounts)
  const claudeHome = join(homedir(), '.claude')
  const mergedFiles = new Map<string, { edits: number; tools: Set<string>; lastAt: string }>()
  for (const [rawPath, info] of fileMap) {
    let fullPath = rawPath
    if (!isAbsolute(fullPath)) fullPath = sessionCwd ? resolve(sessionCwd, fullPath) : fullPath
    if (!fullPath) continue
    if (fullPath === claudeHome || fullPath.startsWith(`${claudeHome}/`)) continue
    const existing = mergedFiles.get(fullPath) ?? { edits: 0, tools: new Set<string>(), lastAt: '' }
    existing.edits += info.edits
    for (const tool of info.tools) existing.tools.add(tool)
    if (info.lastAt > existing.lastAt) existing.lastAt = info.lastAt
    mergedFiles.set(fullPath, existing)
  }
  const changedFiles: SessionChangedFile[] = [...mergedFiles.entries()]
    .map(([path, info]) => ({ path, edits: info.edits, tools: [...info.tools], lastAt: info.lastAt }))
    .sort((a, b) => (b.lastAt || '').localeCompare(a.lastAt || '') || a.path.localeCompare(b.path))

  const branches = [
    ...new Set(
      [...branchEvents]
        .sort((a, b) => (a.ts || '').localeCompare(b.ts || ''))
        .map((event) => event.branch)
    )
  ]

  return {
    id: sessionId,
    title,
    cwd: sessionCwd,
    gitBranch,
    branches,
    commits,
    model,
    firstPrompt,
    messageCount,
    startedAt,
    updatedAt,
    filePath,
    changedFiles,
    tasks: orderedTasks
  }
}

interface ScanCacheEntry {
  mtimeMs: number
  size: number
  parsed: ParsedClaudeSession
}

const scanCache = new Map<string, ScanCacheEntry>()

export async function scanClaudeSessions(roots: string[]): Promise<ParsedClaudeSession[]> {
  const byId = new Map<string, ParsedClaudeSession>()
  const seen = new Set<string>()
  for (const root of roots) {
    let dirs: string[] = []
    try {
      dirs = await fs.readdir(root)
    } catch {
      continue
    }
    for (const dir of dirs) {
      const dirPath = join(root, dir)
      let names: string[] = []
      try {
        const stat = await fs.stat(dirPath)
        if (!stat.isDirectory()) continue
        names = await fs.readdir(dirPath)
      } catch {
        continue
      }
      for (const name of names) {
        if (!name.endsWith('.jsonl')) continue
        const filePath = join(dirPath, name)
        seen.add(filePath)
        try {
          const stat = await fs.stat(filePath)
          const cached = scanCache.get(filePath)
          let parsed: ParsedClaudeSession
          if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
            parsed = cached.parsed
          } else {
            const raw = await fs.readFile(filePath, 'utf8')
            parsed = parseClaudeSession(raw, filePath)
            scanCache.set(filePath, { mtimeMs: stat.mtimeMs, size: stat.size, parsed })
          }
          if (!byId.has(parsed.id) || parsed.messageCount > 0) byId.set(parsed.id, parsed)
        } catch (error) {
          console.warn(`[scan] 读取失败 ${filePath}:`, error)
        }
      }
    }
  }
  for (const key of [...scanCache.keys()]) {
    if (!seen.has(key)) scanCache.delete(key)
  }
  const sessions = [...byId.values()].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
  await enrichSessionCommitRepos(sessions)
  return sessions
}

function trimAtShellVar(pathValue: string): string {
  const parts = pathValue.split('/')
  const index = parts.findIndex((part) => part.includes('$'))
  if (index < 0) return pathValue
  return parts.slice(0, index).join('/') || '/'
}

export async function enrichSessionCommitRepos(sessions: ParsedClaudeSession[]): Promise<void> {
  const originals = new Map<string, Awaited<ReturnType<typeof getRepoIdentity>>>()
  const lookup = async (dir: string) => {
    if (!dir) return null
    if (!originals.has(dir)) originals.set(dir, await getRepoIdentity(dir))
    return originals.get(dir) ?? null
  }
  const knownRoots = new Set<string>()
  const commitRepoCache = new Map<string, Awaited<ReturnType<typeof getRepoIdentity>>>()
  const remember = (identity: { root: string; name: string }) => {
    knownRoots.add(identity.root)
    return identity
  }
  const resolveByHash = async (hash: string, sessionCwd: string) => {
    const cachedRepo = commitRepoCache.get(hash)
    if (cachedRepo) return cachedRepo
    const candidates = [...knownRoots]
    if (sessionCwd) {
      if (!originals.has(sessionCwd)) originals.set(sessionCwd, await getRepoIdentity(sessionCwd))
      const cwdIdentity = originals.get(sessionCwd)
      if (cwdIdentity) {
        if (!candidates.includes(cwdIdentity.root)) candidates.push(cwdIdentity.root)
      } else {
        for (const root of await discoverChildRepos(sessionCwd)) {
          if (!candidates.includes(root)) candidates.push(root)
        }
      }
    }
    const found = await findRepoForCommit(hash, candidates)
    if (found) {
      commitRepoCache.set(hash, found)
      remember(found)
    }
    return found
  }
  for (const session of sessions) {
    for (const commit of session.commits) {
      if (commit.repoName) continue
      let identity = await lookup(commit.repoPath)
      if (!identity && commit.repoPath.includes('$')) {
        const trimmed = trimAtShellVar(commit.repoPath)
        if (trimmed !== commit.repoPath) identity = await lookup(trimmed)
      }
      if (!identity) identity = await lookup(session.cwd)
      if (!identity) identity = await resolveByHash(commit.hash, session.cwd)
      if (identity) {
        remember(identity)
        commit.repoRoot = identity.root
        commit.repoName = identity.name
      } else {
        commit.repoName = '未知仓库'
      }
    }
    const keptFiles: SessionChangedFile[] = []
    for (const file of session.changedFiles) {
      if (!file.path) continue
      const insideKnown = [...knownRoots].some(
        (root) => file.path === root || file.path.startsWith(`${root}/`)
      )
      if (insideKnown) continue
      const identity = await lookup(dirname(file.path))
      if (identity) {
        remember(identity)
        continue
      }
      keptFiles.push(file)
    }
    session.changedFiles = keptFiles
  }
}

function capDiffText(diff: string): string {
  const limit = 200_000
  if (diff.length <= limit) return diff
  return `${diff.slice(0, limit)}\n...（内容过长，已截断）`
}

function normalizeForCompare(rawPath: string, cwd: string): string {
  if (!rawPath) return ''
  let value = rawPath
  if (value === '~') value = homedir()
  else if (value.startsWith('~/')) value = join(homedir(), value.slice(2))
  if (!isAbsolute(value)) value = resolve(cwd || '.', value)
  return resolve(value)
}

function splitLines(text: string): string[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
  return lines
}

function pathLabelFor(target: string, cwd: string): string {
  const root = (cwd || '').replace(/\/+$/, '')
  if (root && target.startsWith(`${root}/`)) return target.slice(root.length + 1)
  return target
}

function buildFragmentDiff(
  label: string,
  oldText: string,
  newText: string,
  wholeFileNew = false
): { diff: string; additions: number; deletions: number } {
  const cleanLabel = label.replace(/^\/+/, '')
  const oldLines = oldText ? splitLines(oldText) : []
  const newLines = newText ? splitLines(newText) : []
  if (wholeFileNew) {
    const diff = [
      '--- /dev/null',
      `+++ b/${cleanLabel}`,
      `@@ -0,0 +1,${newLines.length} @@`,
      ...newLines.map((line) => `+${line}`)
    ].join('\n')
    return { diff: capDiffText(diff), additions: newLines.length, deletions: 0 }
  }
  const m = oldLines.length
  const n = newLines.length
  let ops: Array<{ kind: ' ' | '-' | '+'; text: string }> = []
  if (m * n <= 200_000) {
    const dp: Uint32Array[] = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1))
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        dp[i][j] =
          oldLines[i] === newLines[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
      }
    }
    let i = 0
    let j = 0
    while (i < m && j < n) {
      if (oldLines[i] === newLines[j]) {
        ops.push({ kind: ' ', text: oldLines[i] })
        i++
        j++
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        ops.push({ kind: '-', text: oldLines[i] })
        i++
      } else {
        ops.push({ kind: '+', text: newLines[j] })
        j++
      }
    }
    while (i < m) ops.push({ kind: '-', text: oldLines[i++] })
    while (j < n) ops.push({ kind: '+', text: newLines[j++] })
  } else {
    ops = [
      ...oldLines.map((text) => ({ kind: '-' as const, text })),
      ...newLines.map((text) => ({ kind: '+' as const, text }))
    ]
  }
  let additions = 0
  let deletions = 0
  for (const op of ops) {
    if (op.kind === '+') additions++
    else if (op.kind === '-') deletions++
  }
  const header =
    m === 0 && n === 0
      ? '@@ -0,0 +0,0 @@'
      : m === 0
        ? `@@ -0,0 +1,${n} @@`
        : `@@ -1,${m} +1,${n} @@`
  const diff = [`--- a/${cleanLabel}`, `+++ b/${cleanLabel}`, header, ...ops.map((op) => `${op.kind}${op.text}`)].join('\n')
  return { diff: capDiffText(diff), additions, deletions }
}

function buildToolEvents(block: any, label: string, ts: string): SessionFileChangeEvent[] {
  const input = block.input ?? {}
  if (block.name === 'Edit') {
    const oldText = typeof input.old_string === 'string' ? input.old_string : ''
    const newText = typeof input.new_string === 'string' ? input.new_string : ''
    if (oldText === newText) return []
    const built = buildFragmentDiff(label, oldText, newText)
    return [{ ts, tool: 'Edit', ...built }]
  }
  if (block.name === 'Write') {
    const content = typeof input.content === 'string' ? input.content : ''
    const built = buildFragmentDiff(label, '', content, true)
    return [{ ts, tool: 'Write', ...built }]
  }
  if (block.name === 'MultiEdit') {
    const edits = Array.isArray(input.edits) ? input.edits : []
    let additions = 0
    let deletions = 0
    const parts: string[] = []
    for (const edit of edits) {
      if (!edit) continue
      const oldText = typeof edit.old_string === 'string' ? edit.old_string : ''
      const newText = typeof edit.new_string === 'string' ? edit.new_string : ''
      const built = buildFragmentDiff(label, oldText, newText)
      additions += built.additions
      deletions += built.deletions
      parts.push(built.diff)
    }
    if (parts.length === 0) return []
    return [{ ts, tool: 'MultiEdit', additions, deletions, diff: capDiffText(parts.join('\n')) }]
  }
  if (block.name === 'NotebookEdit') {
    const content = typeof input.new_source === 'string' ? input.new_source : ''
    if (!content) return []
    const built = buildFragmentDiff(label, '', content, true)
    return [{ ts, tool: 'NotebookEdit', ...built }]
  }
  return []
}

export async function extractFileChanges(
  jsonlFilePath: string,
  targetPath: string,
  sessionCwd: string
): Promise<SessionFileChangeEvent[]> {
  const raw = await fs.readFile(jsonlFilePath, 'utf8')
  const target = normalizeForCompare(targetPath, sessionCwd)
  const events: SessionFileChangeEvent[] = []
  for (const line of raw.split('\n')) {
    if (!line.trim() || line.includes('"type":"attachment"')) continue
    let entry: any
    try {
      entry = JSON.parse(line)
    } catch {
      continue
    }
    const message = entry.message
    if (!message || typeof message !== 'object' || message.role !== 'assistant') continue
    if (!Array.isArray(message.content)) continue
    const entryCwd = typeof entry.cwd === 'string' ? entry.cwd : sessionCwd
    for (const block of message.content) {
      if (!block || block.type !== 'tool_use' || !FILE_EDIT_TOOLS.has(block.name)) continue
      const rawPath = String(block.input?.file_path ?? block.input?.notebook_path ?? block.input?.path ?? '')
      if (!rawPath) continue
      if (normalizeForCompare(rawPath, entryCwd) !== target) continue
      const ts = typeof entry.timestamp === 'string' ? entry.timestamp : ''
      events.push(...buildToolEvents(block, pathLabelFor(target, sessionCwd), ts))
    }
  }
  return events
}

export async function extractAllFileHistories(
  jsonlFilePath: string,
  sessionCwd: string
): Promise<Array<{ path: string; events: SessionFileChangeEvent[] }>> {
  const raw = await fs.readFile(jsonlFilePath, 'utf8')
  const claudeHome = join(homedir(), '.claude')
  const byPath = new Map<string, SessionFileChangeEvent[]>()
  for (const line of raw.split('\n')) {
    if (!line.trim() || line.includes('"type":"attachment"')) continue
    let entry: any
    try {
      entry = JSON.parse(line)
    } catch {
      continue
    }
    const message = entry.message
    if (!message || typeof message !== 'object' || message.role !== 'assistant') continue
    if (!Array.isArray(message.content)) continue
    const entryCwd = typeof entry.cwd === 'string' ? entry.cwd : sessionCwd
    for (const block of message.content) {
      if (!block || block.type !== 'tool_use' || !FILE_EDIT_TOOLS.has(block.name)) continue
      const rawPath = String(block.input?.file_path ?? block.input?.notebook_path ?? block.input?.path ?? '')
      if (!rawPath) continue
      const target = normalizeForCompare(rawPath, entryCwd)
      if (!target || target === claudeHome || target.startsWith(`${claudeHome}/`)) continue
      const ts = typeof entry.timestamp === 'string' ? entry.timestamp : ''
      const events = buildToolEvents(block, pathLabelFor(target, sessionCwd), ts)
      if (events.length === 0) continue
      const list = byPath.get(target) ?? []
      list.push(...events)
      byPath.set(target, list)
    }
  }
  return [...byPath.entries()]
    .map(([path, events]) => ({
      path,
      events: [...events].sort((a, b) => (b.ts || '').localeCompare(a.ts || ''))
    }))
    .sort((a, b) => (b.events[0]?.ts || '').localeCompare(a.events[0]?.ts || ''))
}
