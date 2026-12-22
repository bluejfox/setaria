import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { claudeProjectsRoots, extractFileChanges, scanClaudeSessions, type ParsedClaudeSession } from './claude'
import { Store } from './store'
import { TerminalManager } from './terminal'
import { AcpManager } from './acp'
import { getCommitDetail, getFileCommitDiff, getFileHistory, getGitChanges } from './git'
import type {
  AcpEvent,
  AcpStartInput,
  AppState,
  ManualTaskInput,
  Project,
  ProjectInput,
  ReviewStatus,
  SessionInfo,
  SuggestedProject,
  TaskItem,
  TerminalStartInput
} from '../shared/types'

let store: Store
let parsedSessions: ParsedClaudeSession[] = []
let scannedAt = ''
let claudeRoots: string[] = []
let terminalManager: TerminalManager
let acpManager: AcpManager

function broadcast(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload)
  }
}

const REVIEW_STATUSES: ReviewStatus[] = ['unconfirmed', 'todo', 'in_progress', 'done', 'ignored']

function normalizeRepoPath(input: string): string {
  let value = input.trim()
  if (!value) return ''
  if (value === '~') value = homedir()
  else if (value.startsWith('~/')) value = join(homedir(), value.slice(2))
  value = resolve(value).replace(/\/+$/, '')
  return value || '/'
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
  const now = new Date().toISOString()
  for (const session of parsedSessions) {
    const projectId = matchProjectId(session.cwd, store.projects)
    for (const task of session.tasks) {
      const id = `claude:${session.id}:${task.taskKey}`
      const existing = store.tasks.find((item) => item.id === id)
      const harnessFields = {
        projectId,
        source: 'claude' as const,
        sessionId: session.id,
        sessionTitle: session.title,
        sessionCwd: session.cwd,
        title: task.title,
        description: task.description,
        harnessStatus: task.status,
        order: task.order,
        manual: false,
        updatedAt: task.updatedAt || session.updatedAt || now
      }
      if (existing) {
        Object.assign(existing, harnessFields)
      } else {
        const created: TaskItem = {
          id,
          ...harnessFields,
          reviewStatus: 'unconfirmed',
          createdAt: task.createdAt || session.startedAt || now
        }
        store.tasks.push(created)
      }
    }
  }
  for (const task of store.tasks) {
    if (task.sessionCwd) task.projectId = matchProjectId(task.sessionCwd, store.projects)
  }
}

async function rescanClaude(): Promise<void> {
  claudeRoots = claudeProjectsRoots()
  parsedSessions = await scanClaudeSessions(claudeRoots)
  scannedAt = new Date().toISOString()
  reconcileTasks()
  await store.save()
}

function buildState(): AppState {
  const tasksBySession = new Map<string, TaskItem[]>()
  for (const task of store.tasks) {
    if (!task.sessionId) continue
    const list = tasksBySession.get(task.sessionId) ?? []
    list.push(task)
    tasksBySession.set(task.sessionId, list)
  }
  const sessions: SessionInfo[] = parsedSessions
    .map((session) => {
      const tasks = tasksBySession.get(session.id) ?? []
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
        taskIds: tasks.map((task) => task.id),
        taskTotal: tasks.length,
        taskCompleted: tasks.filter((task) => task.harnessStatus === 'completed').length,
        taskUnconfirmed: tasks.filter((task) => task.reviewStatus === 'unconfirmed').length,
        taskOpen: tasks.filter((task) => task.reviewStatus === 'todo' || task.reviewStatus === 'in_progress').length
      }
    })
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
  const tasks = [...store.tasks].sort(
    (a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '') || a.order - b.order
  )
  return { projects: store.projects, sessions, tasks, suggestedProjects: buildSuggestedProjects(sessions), scannedAt, claudeRoots }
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
    const repoPaths = [...new Set((input.repoPaths ?? []).map((path) => normalizeRepoPath(path)).filter(Boolean))]
    const todoProject = (input.todoProject ?? '').trim() || undefined
    if (input.id) {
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

  ipcMain.handle('project:remove', async (_event, id: string): Promise<AppState> => {
    store.projects = store.projects.filter((item) => item.id !== id)
    reconcileTasks()
    await store.save()
    return buildState()
  })

  ipcMain.handle(
    'task:set-review',
    async (_event, id: string, reviewStatus: ReviewStatus): Promise<AppState> => {
      if (!REVIEW_STATUSES.includes(reviewStatus)) throw new Error('无效的状态')
      const task = store.tasks.find((item) => item.id === id)
      if (!task) throw new Error('任务不存在')
      const now = new Date().toISOString()
      task.reviewStatus = reviewStatus
      if (reviewStatus === 'todo' || reviewStatus === 'in_progress' || reviewStatus === 'done') {
        task.confirmedAt = task.confirmedAt ?? now
      }
      if (reviewStatus === 'done') {
        task.completedAt = now
      } else {
        task.completedAt = undefined
      }
      if (reviewStatus === 'ignored') task.confirmedAt = undefined
      await store.save()
      return buildState()
    }
  )

  ipcMain.handle('task:add', async (_event, input: ManualTaskInput): Promise<AppState> => {
    const title = (input.title ?? '').trim()
    if (!title) throw new Error('任务标题不能为空')
    const now = new Date().toISOString()
    const project = input.projectId ? store.projects.find((item) => item.id === input.projectId) : undefined
    const task: TaskItem = {
      id: `manual:${randomUUID()}`,
      projectId: project?.id ?? null,
      source: 'manual',
      sessionId: '',
      sessionTitle: '手动添加',
      sessionCwd: '',
      title,
      description: (input.description ?? '').trim(),
      harnessStatus: 'unknown',
      reviewStatus: 'todo',
      order: 0,
      manual: true,
      createdAt: now,
      updatedAt: now,
      confirmedAt: now
    }
    store.tasks.push(task)
    await store.save()
    return buildState()
  })

  ipcMain.handle('task:delete', async (_event, id: string): Promise<AppState> => {
    const task = store.tasks.find((item) => item.id === id)
    if (!task) throw new Error('任务不存在')
    if (!task.manual) throw new Error('只能删除手动添加的任务')
    store.tasks = store.tasks.filter((item) => item.id !== id)
    await store.save()
    return buildState()
  })

  ipcMain.handle('shell:open-path', async (_event, path: string): Promise<void> => {
    if (path) await shell.openPath(path)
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

  ipcMain.handle('terminal:start', async (_event, input: TerminalStartInput) => terminalManager.start(input))
  ipcMain.handle('terminal:list', async () => terminalManager.list())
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

app.setName('Setaria Harness')

app.whenReady().then(async () => {
  store = new Store(join(app.getPath('userData'), 'data.json'))
  await store.load()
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
