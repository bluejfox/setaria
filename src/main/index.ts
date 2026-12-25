import { app, BrowserWindow, dialog, ipcMain, shell, type OpenDialogOptions } from 'electron'
import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { claudeProjectsRoots, extractAllFileHistories, extractFileChanges, scanClaudeSessions, type ParsedClaudeSession } from './claude'
import { Store } from './store'
import { LocalTaskSource, PLANNED_TASK_SOURCES, type TaskSourceProvider } from './taskSource'
import {
  applyTaskConvergence,
  buildConvergencePreview,
  TASK_CONVERGENCE_VERSION
} from './taskConvergence'
import { analyzeSession } from './sessionAnalysis'
import { consolidateAnalysisRules } from './analysisFeedback'
import { archiveSessionFiles, deleteSessionFiles, restoreArchivedSession } from './sessionFiles'
import { TerminalManager } from './terminal'
import { AcpManager } from './acp'
import { getCommitDetail, getFileCommitDiff, getFileHistory, getGitChanges } from './git'
import { createEntry, deleteEntry, duplicateEntry, listDirectory, readFilePreview, renameEntry, writeFileText } from './fsList'
import type {
  AcpEvent,
  AcpStartInput,
  AppState,
  ArchivedSessionRecord,
  Project,
  ProjectInput,
  SessionInfo,
  SuggestedProject,
  TaskColumn,
  TaskConvergenceResult,
  TaskCreateInput,
  TaskItem,
  TaskUpdateInput,
  TerminalStartInput
} from '../shared/types'

let store: Store
let taskSource: TaskSourceProvider
let parsedSessions: ParsedClaudeSession[] = []
let scannedAt = ''
let claudeRoots: string[] = []
let terminalManager: TerminalManager
let acpManager: AcpManager
let analysisRunning = false
let analysisPending = 0
let analysisDirty = false
let ruleMergeTimer: NodeJS.Timeout | null = null
let ruleMergeRunning = false
let ruleMergeDirty = false

function broadcast(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload)
  }
}

function normalizeRepoPath(input: string): string {
  let value = input.trim()
  if (!value) return ''
  if (value === '~') value = homedir()
  else if (value.startsWith('~/')) value = join(homedir(), value.slice(2))
  value = resolve(value).replace(/\/+$/, '')
  return value || '/'
}

function isUnderPath(cwd: string, root: string): boolean {
  const normalized = cwd.replace(/\/+$/, '') || '/'
  const base = root.replace(/\/+$/, '') || '/'
  return normalized === base || normalized.startsWith(base === '/' ? '/' : `${base}/`)
}

function ensureProjectsForSessionDirs(sessions: ParsedClaudeSession[]): void {
  const cwds = [
    ...new Set(
      sessions
        .map((session) => (session.cwd ? normalizeRepoPath(session.cwd) : ''))
        .filter(Boolean)
    )
  ].sort((a, b) => a.split('/').length - b.split('/').length || a.length - b.length)
  const now = new Date().toISOString()
  for (const cwd of cwds) {
    if (store.ignoredProjectPaths.some((path) => isUnderPath(cwd, path))) continue
    if (matchProjectId(cwd, store.projects)) continue
    store.projects.push({
      id: `p-${randomUUID().slice(0, 8)}`,
      name: basename(cwd) || '未命名项目',
      repoPaths: [cwd],
      createdAt: now
    })
  }
}

function matchProjectId(cwd: string, projects: Project[]): string | null {
  if (!cwd) return null
  const normalized = cwd.replace(/\/+$/, '') || '/'
  let bestId: string | null = null
  let bestLen = -1
  for (const project of projects) {
    for (const repo of project.repoPaths) {
      const path = normalizeRepoPath(repo)
      if (!path) continue
      const matched = normalized === path || normalized.startsWith(path === '/' ? '/' : `${path}/`)
      if (matched && path.length > bestLen) {
        bestId = project.id
        bestLen = path.length
      }
    }
  }
  return bestId
}

function reconcileTasks(): void {
  taskSource.reassignProjects((cwd) => matchProjectId(cwd, store.projects))
}

function buildTaskStateBroadcast(): void {
  broadcast('state:updated', buildState())
}

function monthStartIso(): string {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0).toISOString()
}

async function pendingAnalysisSessions(): Promise<Array<{ session: ParsedClaudeSession; fingerprint: string }>> {
  const monthStart = monthStartIso()
  const nowMs = Date.now()
  const list: Array<{ session: ParsedClaudeSession; fingerprint: string }> = []
  for (const session of parsedSessions) {
    if ((session.updatedAt || session.startedAt || '') < monthStart) continue
    if (!session.filePath) continue
    let stat
    try {
      stat = await fs.stat(session.filePath)
    } catch {
      continue
    }
    // 避开仍在写入中的会话，等它稳定下来后由下一次扫描触发
    if (nowMs - stat.mtimeMs < 60_000) continue
    const fingerprint = `${stat.mtimeMs}:${stat.size}`
    const existing = store.sessionAnalyses[session.id]
    // 成功分析且文件未变化时跳过；失败记录在下次重新扫描时重试
    if (existing && existing.fingerprint === fingerprint && !existing.error) continue
    list.push({ session, fingerprint })
  }
  return list.sort((a, b) => (b.session.updatedAt || '').localeCompare(a.session.updatedAt || ''))
}

async function triggerSessionAnalysis(): Promise<void> {
  if (!store.settings.autoAnalyze) return
  if (analysisRunning) {
    analysisDirty = true
    return
  }
  let queue: Array<{ session: ParsedClaudeSession; fingerprint: string }> = []
  try {
    queue = await pendingAnalysisSessions()
  } catch (error) {
    console.warn('[analysis] 计算待分析队列失败:', error)
  }
  if (queue.length === 0) {
    if (analysisPending !== 0 || analysisRunning) {
      analysisPending = 0
      broadcast('state:updated', buildState())
    }
    return
  }
  analysisRunning = true
  analysisPending = queue.length
  broadcast('state:updated', buildState())
  try {
    for (const item of queue) {
      const { session, fingerprint } = item
      analysisPending = Math.max(0, analysisPending - 1)
      if (!parsedSessions.some((current) => current.id === session.id) || store.archivedSessions[session.id]) {
        continue
      }
      const result = await analyzeSession(session, {
        rules: store.analysisFeedback.rules,
        events: store.analysisFeedback.events
      })
      const analyzedAt = new Date().toISOString()
      const previousTaskId = store.sessionAnalyses[session.id]?.taskId
      if (result.ok) {
        const taskId = taskSource.applySessionAnalysis({
          sessionId: session.id,
          sessionTitle: session.title,
          sessionCwd: session.cwd,
          projectId: matchProjectId(session.cwd, store.projects),
          analyzedAt,
          summary: result.output.summary,
          task: result.output.task,
          workItems: result.output.workItems
        })
        store.sessionAnalyses[session.id] = {
          sessionId: session.id,
          fingerprint,
          analyzedAt,
          summary: result.output.summary,
          outcome: result.output.outcome,
          tasks: result.output.workItems,
          taskId: taskId ?? undefined
        }
      } else {
        console.warn(`[analysis] 分析会话 ${session.id} 失败:`, result.error)
        store.sessionAnalyses[session.id] = {
          sessionId: session.id,
          fingerprint,
          analyzedAt,
          summary: '',
          outcome: 'unknown',
          tasks: [],
          taskId: previousTaskId,
          error: result.error || '分析失败'
        }
      }
      await store.save()
      broadcast('state:updated', buildState())
    }
  } finally {
    analysisRunning = false
    analysisPending = 0
    broadcast('state:updated', buildState())
    if (analysisDirty) {
      analysisDirty = false
      void triggerSessionAnalysis()
    }
  }
}

async function rescanClaude(): Promise<void> {
  claudeRoots = claudeProjectsRoots()
  parsedSessions = await scanClaudeSessions(claudeRoots)
  ensureProjectsForSessionDirs(parsedSessions)
  scannedAt = new Date().toISOString()
  reconcileTasks()
  await store.save()
  void triggerSessionAnalysis()
}

function buildState(): AppState {
  const tasks = taskSource.listTasks()
  const tasksBySession = new Map<string, TaskItem[]>()
  for (const task of tasks) {
    if (!task.sessionId) continue
    const list = tasksBySession.get(task.sessionId) ?? []
    list.push(task)
    tasksBySession.set(task.sessionId, list)
  }
  const sessions: SessionInfo[] = parsedSessions
    .map((session) => {
      const sessionTasks = tasksBySession.get(session.id) ?? []
      const analysis = store.sessionAnalyses[session.id]
      return {
        id: session.id,
        source: 'claude' as const,
        projectId: matchProjectId(session.cwd, store.projects),
        title: session.title,
        cwd: session.cwd,
        gitBranch: session.gitBranch,
        branches: session.branches,
        commits: session.commits,
        model: session.model,
        firstPrompt: session.firstPrompt,
        messageCount: session.messageCount,
        startedAt: session.startedAt,
        updatedAt: session.updatedAt,
        filePath: session.filePath,
        changedFiles: session.changedFiles,
        taskIds: sessionTasks.map((task) => task.id),
        taskTotal: sessionTasks.length,
        taskCompleted: sessionTasks.filter((task) => task.harnessStatus === 'completed').length,
        taskUnconfirmed: sessionTasks.filter((task) => task.statusId === 'unconfirmed').length,
        taskOpen: sessionTasks.filter(
          (task) => task.statusId !== 'unconfirmed' && task.statusId !== 'done' && task.statusId !== 'cancelled'
        ).length,
        summary: analysis?.summary || undefined,
        outcome: analysis?.outcome || undefined,
        analysisAt: analysis?.analyzedAt || undefined,
        analysisError: analysis?.error || undefined
      }
    })
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
  return {
    projects: store.projects,
    sessions,
    tasks: [...tasks].sort((a, b) => a.order - b.order || a.number - b.number),
    taskColumns: taskSource.getColumns(),
    taskSources: [taskSource.info, ...PLANNED_TASK_SOURCES],
    suggestedProjects: buildSuggestedProjects(sessions),
    archivedSessions: Object.values(store.archivedSessions).sort((a, b) =>
      (b.archivedAt || '').localeCompare(a.archivedAt || '')
    ),
    scannedAt,
    claudeRoots,
    analysisPending,
    analysisRunning,
    settings: { ...store.settings },
    analysisFeedback: { ...store.analysisFeedback, merging: ruleMergeRunning },
    dataFilePath: store.filePath,
    archiveDir: join(app.getPath('userData'), 'session-archives'),
    appVersion: app.getVersion()
  }
}

function scheduleRuleMerge(delay = 1500): void {
  if (ruleMergeTimer) clearTimeout(ruleMergeTimer)
  ruleMergeTimer = setTimeout(() => {
    ruleMergeTimer = null
    void runRuleMerge()
  }, delay)
}

async function runRuleMerge(): Promise<void> {
  if (ruleMergeRunning) {
    ruleMergeDirty = true
    return
  }
  ruleMergeRunning = true
  store.analysisFeedback.merging = true
  broadcast('state:updated', buildState())
  const targetRevision = store.analysisFeedback.revision
  try {
    const result = await consolidateAnalysisRules({
      existingRules: store.analysisFeedback.rules,
      events: store.analysisFeedback.events
    })
    const now = new Date().toISOString()
    if (result.ok) {
      const existingByText = new Map(store.analysisFeedback.rules.map((rule) => [rule.text, rule]))
      store.analysisFeedback.rules = result.rules.map((rule) => {
        const existing = existingByText.get(rule.text)
        return {
          id: existing?.id ?? `r-${randomUUID().slice(0, 8)}`,
          text: rule.text,
          enabled: existing?.enabled ?? true,
          sourceCount: rule.sourceCount,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now
        }
      })
      store.analysisFeedback.lastConsolidatedRevision = targetRevision
      store.analysisFeedback.lastMergeAt = now
      store.analysisFeedback.lastMergeError = undefined
    } else {
      store.analysisFeedback.lastMergeError = result.error
    }
  } catch (error) {
    store.analysisFeedback.lastMergeError = error instanceof Error ? error.message : String(error)
  } finally {
    ruleMergeRunning = false
    store.analysisFeedback.merging = false
    await store.save()
    broadcast('state:updated', buildState())
    if (ruleMergeDirty || store.analysisFeedback.revision > targetRevision) {
      ruleMergeDirty = false
      scheduleRuleMerge(500)
    }
  }
}

function buildSuggestedProjects(sessions: SessionInfo[]): SuggestedProject[] {
  const unassigned = sessions.filter((session) => !session.projectId && session.cwd)
  const cwds = [...new Set(unassigned.map((session) => session.cwd))].sort((a, b) => a.length - b.length)
  const roots: string[] = []
  for (const cwd of cwds) {
    if (roots.some((root) => cwd === root || cwd.startsWith(root === '/' ? '/' : `${root}/`))) continue
    roots.push(cwd)
  }
  const isUnder = (cwd: string, root: string) =>
    cwd === root || cwd.startsWith(root === '/' ? '/' : `${root}/`)
  const byRoot = new Map<string, { count: number; last: string }>()
  for (const session of unassigned) {
    const root = roots.find((candidate) => isUnder(session.cwd, candidate)) ?? session.cwd
    const entry = byRoot.get(root) ?? { count: 0, last: '' }
    entry.count++
    if ((session.updatedAt || '') > entry.last) entry.last = session.updatedAt || ''
    byRoot.set(root, entry)
  }
  return roots
    .map((root) => ({
      cwd: root,
      name: basename(root) || root,
      sessionCount: byRoot.get(root)?.count ?? 0,
      lastUpdatedAt: byRoot.get(root)?.last ?? ''
    }))
    .sort((a, b) => b.sessionCount - a.sessionCount)
}

async function convergeStoredTasks(): Promise<TaskConvergenceResult> {
  const preview = buildConvergencePreview(store)
  if (preview.tasksRemoved === 0) {
    if (store.taskConvergenceVersion < TASK_CONVERGENCE_VERSION) {
      store.taskConvergenceVersion = TASK_CONVERGENCE_VERSION
      await store.save()
    }
    return { preview }
  }
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
  const backupPath = `${store.filePath}.bak-${stamp}`
  let savedBackup: string | undefined
  try {
    await fs.copyFile(store.filePath, backupPath)
    savedBackup = backupPath
  } catch (error) {
    console.warn('[converge] 备份数据文件失败:', error)
  }
  const applied = applyTaskConvergence(store)
  store.taskConvergenceVersion = TASK_CONVERGENCE_VERSION
  await store.save()
  return { preview: applied, backupPath: savedBackup }
}

function registerIpc(): void {
  ipcMain.handle('state:get', async (): Promise<AppState> => {
    if (!scannedAt) await rescanClaude()
    return buildState()
  })

  ipcMain.handle('state:rescan', async (): Promise<AppState> => {
    await rescanClaude()
    return buildState()
  })

  ipcMain.handle('project:save', async (_event, input: ProjectInput): Promise<AppState> => {
    const name = (input.name ?? '').trim()
    if (!name) throw new Error('项目名称不能为空')
    const repoPaths = [...new Set((input.repoPaths ?? []).map((path) => normalizeRepoPath(path)).filter(Boolean))].slice(0, 1)
    const todoProject = (input.todoProject ?? '').trim() || undefined
    if (input.id) {
      if (repoPaths.length > 0) {
      store.ignoredProjectPaths = store.ignoredProjectPaths.filter((path) => path !== repoPaths[0])
    }
    const project = store.projects.find((item) => item.id === input.id)
      if (!project) throw new Error('项目不存在')
      project.name = name
      project.repoPaths = repoPaths
      project.todoProject = todoProject
    } else {
      store.projects.push({
        id: `p-${randomUUID().slice(0, 8)}`,
        name,
        repoPaths,
        todoProject,
        createdAt: new Date().toISOString()
      })
    }
    reconcileTasks()
    await store.save()
    return buildState()
  })

  ipcMain.handle('project:pick-directory', async (): Promise<string | null> => {
    const options: OpenDialogOptions = {
      title: '选择项目目录',
      properties: ['openDirectory']
    }
    const win = BrowserWindow.getFocusedWindow()
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    return result.canceled ? null : (result.filePaths[0] ?? null)
  })

  ipcMain.handle('settings:update', async (_event, patch: Partial<AppState['settings']>): Promise<AppState> => {
    const next = patch && typeof patch === 'object' ? patch : {}
    if (['dashboard', 'tasks', 'sessions'].includes(next.defaultView as string)) {
      store.settings.defaultView = next.defaultView as AppState['settings']['defaultView']
    }
    if (['list', 'board'].includes(next.defaultTaskView as string)) {
      store.settings.defaultTaskView = next.defaultTaskView as AppState['settings']['defaultTaskView']
    }
    if (typeof next.autoAnalyze === 'boolean') store.settings.autoAnalyze = next.autoAnalyze
    await store.save()
    broadcast('state:updated', buildState())
    if (!store.settings.autoAnalyze) analysisDirty = false
    else void triggerSessionAnalysis()
    return buildState()
  })

  ipcMain.handle(
    'analysis-feedback:rule-update',
    async (_event, id: string, patch: { text?: string; enabled?: boolean }): Promise<AppState> => {
      const rule = store.analysisFeedback.rules.find((item) => item.id === id)
      if (!rule) throw new Error('规则不存在')
      if (typeof patch?.text === 'string') {
        const text = patch.text.trim()
        if (text) rule.text = text.slice(0, 300)
      }
      if (typeof patch?.enabled === 'boolean') rule.enabled = patch.enabled
      rule.updatedAt = new Date().toISOString()
      await store.save()
      broadcast('state:updated', buildState())
      return buildState()
    }
  )

  ipcMain.handle('analysis-feedback:rule-delete', async (_event, id: string): Promise<AppState> => {
    store.analysisFeedback.rules = store.analysisFeedback.rules.filter((rule) => rule.id !== id)
    await store.save()
    broadcast('state:updated', buildState())
    return buildState()
  })

  ipcMain.handle('analysis-feedback:regenerate', async (): Promise<AppState> => {
    void runRuleMerge()
    return buildState()
  })

  ipcMain.handle('analysis-feedback:clear', async (): Promise<AppState> => {
    store.analysisFeedback = {
      events: [],
      rules: [],
      revision: 0,
      lastConsolidatedRevision: 0,
      merging: false
    }
    if (ruleMergeTimer) {
      clearTimeout(ruleMergeTimer)
      ruleMergeTimer = null
    }
    await store.save()
    broadcast('state:updated', buildState())
    return buildState()
  })

  ipcMain.handle('project:remove', async (_event, id: string): Promise<AppState> => {
    const project = store.projects.find((item) => item.id === id)
    if (project) {
      for (const path of project.repoPaths) {
        if (!store.ignoredProjectPaths.includes(path)) store.ignoredProjectPaths.push(path)
      }
    }
    store.projects = store.projects.filter((item) => item.id !== id)
    reconcileTasks()
    await store.save()
    return buildState()
  })

  ipcMain.handle('task:converge-preview', async () => buildConvergencePreview(store))
  ipcMain.handle('task:converge', async (): Promise<TaskConvergenceResult> => {
    const result = await convergeStoredTasks()
    buildTaskStateBroadcast()
    return result
  })

  ipcMain.handle('task:create', async (_event, input: TaskCreateInput): Promise<AppState> => {
    let linkedSession: { id: string; title: string; cwd: string; projectId: string | null } | undefined
    if (input.sessionId) {
      const session = parsedSessions.find((item) => item.id === input.sessionId)
      if (!session) throw new Error('关联的会话不存在或已归档')
      linkedSession = {
        id: session.id,
        title: session.title,
        cwd: session.cwd,
        projectId: matchProjectId(session.cwd, store.projects)
      }
    }
    taskSource.createTask(input, linkedSession)
    await store.save()
    return buildState()
  })

  ipcMain.handle('task:update', async (_event, id: string, patch: TaskUpdateInput): Promise<AppState> => {
    const revision = store.analysisFeedback.revision
    let linkedSession: { id: string; title: string; cwd: string; projectId: string | null } | undefined
    if (patch.sessionId) {
      const session = parsedSessions.find((item) => item.id === patch.sessionId)
      if (!session) throw new Error('关联的会话不存在或已归档')
      linkedSession = {
        id: session.id,
        title: session.title,
        cwd: session.cwd,
        projectId: matchProjectId(session.cwd, store.projects)
      }
    }
    taskSource.updateTask(id, patch, linkedSession)
    await store.save()
    if (store.analysisFeedback.revision > revision) scheduleRuleMerge()
    return buildState()
  })

  ipcMain.handle('task:comment', async (_event, id: string, text: string): Promise<AppState> => {
    taskSource.addComment(id, text)
    await store.save()
    return buildState()
  })

  ipcMain.handle(
    'task:comment-update',
    async (_event, taskId: string, commentId: string, text: string): Promise<AppState> => {
      taskSource.updateComment(taskId, commentId, text)
      await store.save()
      return buildState()
    }
  )

  ipcMain.handle(
    'task:comment-delete',
    async (_event, taskId: string, commentId: string): Promise<AppState> => {
      taskSource.deleteComment(taskId, commentId)
      await store.save()
      return buildState()
    }
  )

  ipcMain.handle('task:delete', async (_event, id: string): Promise<AppState> => {
    const revision = store.analysisFeedback.revision
    taskSource.deleteTask(id)
    await store.save()
    if (store.analysisFeedback.revision > revision) scheduleRuleMerge()
    return buildState()
  })

  ipcMain.handle('task:columns', async (_event, columns: TaskColumn[]): Promise<AppState> => {
    taskSource.saveColumns(columns)
    await store.save()
    return buildState()
  })

  ipcMain.handle('fs:list-directory', async (_event, dir: string) => listDirectory(dir))
  ipcMain.handle('fs:read-file-preview', async (_event, path: string) => readFilePreview(path))
  ipcMain.handle('fs:write-file-text', async (_event, path: string, content: string, expectedMtimeMs?: number) =>
    writeFileText(path, content, expectedMtimeMs)
  )
  ipcMain.handle('fs:create-entry', async (_event, parentDir: string, name: string, kind: 'file' | 'folder') =>
    createEntry(parentDir, name, kind)
  )
  ipcMain.handle('fs:rename-entry', async (_event, path: string, newName: string) => renameEntry(path, newName))
  ipcMain.handle('fs:delete-entry', async (_event, path: string) => deleteEntry(path))
  ipcMain.handle('fs:duplicate-entry', async (_event, path: string) => duplicateEntry(path))

  ipcMain.handle('shell:open-path', async (_event, path: string): Promise<void> => {
    if (path) await shell.openPath(path)
  })

  ipcMain.handle('shell:open-external', async (_event, url: string): Promise<void> => {
    if (/^https?:\/\//i.test(url)) await shell.openExternal(url)
  })

  ipcMain.handle('shell:show-item', async (_event, path: string): Promise<void> => {
    if (path) shell.showItemInFolder(path)
  })

  ipcMain.handle('git:changes', async (_event, repoPath: string) => getGitChanges(repoPath))
  ipcMain.handle('git:commit-detail', async (_event, repoPath: string, hash: string, fallbackCwd?: string) =>
    getCommitDetail(repoPath, hash, fallbackCwd)
  )
  ipcMain.handle('git:file-history', async (_event, repoPath: string, filePath: string) =>
    getFileHistory(repoPath, filePath)
  )
  ipcMain.handle(
    'git:file-commit-diff',
    async (_event, repoPath: string, hash: string, filePath: string, fallbackCwd?: string) =>
      getFileCommitDiff(repoPath, hash, filePath, fallbackCwd)
  )
  ipcMain.handle('session:file-history', async (_event, sessionId: string, filePath: string) => {
    const session = parsedSessions.find((item) => item.id === sessionId)
    if (!session) return { ok: false, events: [], error: '会话不存在' }
    try {
      const events = await extractFileChanges(session.filePath, filePath, session.cwd)
      return { ok: true, events }
    } catch (error) {
      return { ok: false, events: [], error: error instanceof Error ? error.message : String(error) }
    }
  })

  ipcMain.handle('session:file-histories', async (_event, sessionId: string) => {
    const session = parsedSessions.find((item) => item.id === sessionId)
    if (!session) return { ok: false, files: [], error: '会话不存在' }
    try {
      const files = await extractAllFileHistories(session.filePath, session.cwd)
      return { ok: true, files }
    } catch (error) {
      return { ok: false, files: [], error: error instanceof Error ? error.message : String(error) }
    }
  })

  ipcMain.handle('session:archive', async (_event, sessionId: string): Promise<AppState> => {
    const session = parsedSessions.find((item) => item.id === sessionId)
    if (!session) throw new Error('会话不存在')
    const archiveDir = join(app.getPath('userData'), 'session-archives')
    const info = await archiveSessionFiles(sessionId, session.filePath, archiveDir)
    const sessionTasks = taskSource.listTasks().filter((task) => task.sessionId === sessionId)
    const analysis = store.sessionAnalyses[sessionId]
    const record: ArchivedSessionRecord = {
      sessionId,
      title: session.title,
      cwd: session.cwd,
      archivedAt: new Date().toISOString(),
      archiveFile: info.archiveFile,
      entries: info.entries,
      originalSize: info.originalSize,
      archiveSize: info.archiveSize,
      summary: analysis?.summary || undefined,
      outcome: analysis?.outcome || undefined,
      taskCount: sessionTasks.length,
      completedTaskCount: sessionTasks.filter((task) => task.statusId === 'done').length
    }
    store.archivedSessions[sessionId] = record
    parsedSessions = parsedSessions.filter((item) => item.id !== sessionId)
    scannedAt = new Date().toISOString()
    await store.save()
    return buildState()
  })

  ipcMain.handle('session:delete', async (_event, sessionId: string): Promise<AppState> => {
    const session = parsedSessions.find((item) => item.id === sessionId)
    const archived = store.archivedSessions[sessionId]
    if (session) {
      await deleteSessionFiles(sessionId, session.filePath)
      parsedSessions = parsedSessions.filter((item) => item.id !== sessionId)
    } else if (archived) {
      await fs.rm(archived.archiveFile, { force: true })
      delete store.archivedSessions[sessionId]
    } else {
      throw new Error('会话不存在')
    }
    for (const task of [...taskSource.listTasks()].filter((item) => item.sessionId === sessionId)) {
      try {
        taskSource.deleteTask(task.id, false)
      } catch {
        // 忽略单个任务删除失败
      }
    }
    delete store.sessionAnalyses[sessionId]
    scannedAt = new Date().toISOString()
    await store.save()
    buildTaskStateBroadcast()
    return buildState()
  })

  ipcMain.handle('session:restore', async (_event, sessionId: string): Promise<AppState> => {
    const record = store.archivedSessions[sessionId]
    if (!record) throw new Error('归档记录不存在')
    await restoreArchivedSession(record)
    delete store.archivedSessions[sessionId]
    await rescanClaude()
    return buildState()
  })

  ipcMain.handle('terminal:start', async (_event, input: TerminalStartInput) => {
    const info = await terminalManager.start(input)
    if (input.taskId && info.sessionId) {
      try {
        taskSource.linkSession(input.taskId, info.sessionId)
        await store.save()
        broadcast('state:updated', buildState())
      } catch (error) {
        console.warn('[terminal] 关联任务会话失败:', error)
      }
    }
    return info
  })
  ipcMain.handle('terminal:list', async () => terminalManager.list())
  ipcMain.handle(
    'terminal:update',
    async (_event, id: string, patch: { title?: string; pinned?: boolean }) => terminalManager.update(id, patch)
  )
  ipcMain.handle('terminal:write', async (_event, id: string, data: string) => {
    terminalManager.write(id, data)
  })
  ipcMain.handle('terminal:resize', async (_event, id: string, cols: number, rows: number) => {
    terminalManager.resize(id, cols, rows)
  })
  ipcMain.handle('terminal:kill', async (_event, id: string) => {
    terminalManager.kill(id)
  })
  ipcMain.handle('terminal:close', async (_event, id: string) => {
    terminalManager.close(id)
  })
  ipcMain.handle('terminal:buffer', async (_event, id: string) => terminalManager.buffer(id))

  ipcMain.handle('acp:start', async (_event, input: AcpStartInput) => acpManager.start(input))
  ipcMain.handle('acp:prompt', async (_event, tabId: string, text: string) => acpManager.prompt(tabId, text))
  ipcMain.handle('acp:cancel', async (_event, tabId: string) => acpManager.cancel(tabId))
  ipcMain.handle(
    'acp:respond-permission',
    async (_event, tabId: string, requestId: string, optionId: string | null) => {
      acpManager.respondPermission(tabId, requestId, optionId)
    }
  )
  ipcMain.handle('acp:set-mode', async (_event, tabId: string, modeId: string) => acpManager.setMode(tabId, modeId))
  ipcMain.handle('acp:close', async (_event, tabId: string) => {
    acpManager.close(tabId)
  })
  ipcMain.handle('acp:list', async () => acpManager.listTabIds())
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1080,
    minHeight: 680,
    backgroundColor: '#0b0d12',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 16, y: 16 },
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.setName('Setaria')
// 应用名称改为 Setaria，但沿用旧数据目录，避免现有 data.json 丢失。
const explicitUserData = app.commandLine.getSwitchValue('user-data-dir')
if (explicitUserData) app.setPath('userData', explicitUserData)
else app.setPath('userData', join(app.getPath('appData'), 'Setaria Harness'))

app.whenReady().then(async () => {
  store = new Store(join(app.getPath('userData'), 'data.json'))
  await store.load()
  taskSource = new LocalTaskSource(store)
  if (store.taskConvergenceVersion < TASK_CONVERGENCE_VERSION) {
    try {
      await convergeStoredTasks()
    } catch (error) {
      console.warn('[converge] 启动时整理会话任务失败:', error)
    }
  }
  terminalManager = new TerminalManager(broadcast as any)
  acpManager = new AcpManager((event: AcpEvent) => broadcast('acp:event', event))
  registerIpc()
  await rescanClaude()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => {
  terminalManager?.closeAll()
  acpManager?.closeAll()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
