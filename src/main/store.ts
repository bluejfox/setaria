import { promises as fs } from 'node:fs'
import { dirname } from 'node:path'
import type {
  AnalysisFeedbackEvent,
  AnalysisFeedbackState,
  AnalysisRule,
  AppSettings,
  ArchivedSessionRecord,
  Project,
  SessionAnalysisRecord,
  TaskActivity,
  TaskColumn,
  TaskColumnTone,
  TaskComment,
  TaskItem,
  TaskPriority
} from '../shared/types'

export const DEFAULT_TASK_COLUMNS: TaskColumn[] = [
  { id: 'unconfirmed', name: '待确认', tone: 'warn' },
  { id: 'todo', name: '待办', tone: 'muted' },
  { id: 'in_progress', name: '进行中', tone: 'info' },
  { id: 'done', name: '已完成', tone: 'ok' },
  { id: 'cancelled', name: '已取消', tone: 'muted' }
]

const VALID_TONES: TaskColumnTone[] = ['warn', 'info', 'ok', 'bad', 'muted']
const VALID_PRIORITIES: TaskPriority[] = ['P0', 'P1', 'P2', 'P3', null]

interface DataFile {
  version?: number
  projects?: Project[]
  tasks?: unknown[]
  taskColumns?: unknown[]
  nextTaskNumber?: number
  deletedTaskIds?: string[]
  sessionAnalyses?: Record<string, SessionAnalysisRecord>
  archivedSessions?: Record<string, ArchivedSessionRecord>
  settings?: unknown
  analysisFeedback?: unknown
  ignoredProjectPaths?: unknown
  taskConvergenceVersion?: number
}

export const DEFAULT_SETTINGS: AppSettings = {
  defaultView: 'dashboard',
  defaultTaskView: 'list',
  autoAnalyze: true
}

function normalizeSettings(raw: unknown): AppSettings {
  const value = (raw && typeof raw === 'object' ? raw : {}) as any
  return {
    defaultView: ['dashboard', 'tasks', 'sessions'].includes(value.defaultView)
      ? value.defaultView
      : DEFAULT_SETTINGS.defaultView,
    defaultTaskView: ['list', 'board'].includes(value.defaultTaskView)
      ? value.defaultTaskView
      : DEFAULT_SETTINGS.defaultTaskView,
    autoAnalyze: typeof value.autoAnalyze === 'boolean' ? value.autoAnalyze : DEFAULT_SETTINGS.autoAnalyze
  }
}

function normalizeFeedback(raw: unknown): AnalysisFeedbackState {
  const value = (raw && typeof raw === 'object' ? raw : {}) as any
  const events: AnalysisFeedbackEvent[] = []
  if (Array.isArray(value.events)) {
    for (const item of value.events) {
      if (!item || typeof item !== 'object') continue
      const event = item as any
      if (!['delete', 'edit'].includes(event.type)) continue
      if (typeof event.taskTitle !== 'string' || !event.taskTitle.trim()) continue
      events.push({
        id: typeof event.id === 'string' && event.id ? event.id : `f-${Math.random().toString(36).slice(2, 10)}`,
        type: event.type,
        taskId: typeof event.taskId === 'string' ? event.taskId : '',
        taskTitle: event.taskTitle.trim(),
        description: typeof event.description === 'string' ? event.description : undefined,
        sessionId: typeof event.sessionId === 'string' ? event.sessionId : undefined,
        projectId: typeof event.projectId === 'string' ? event.projectId : null,
        statusId: typeof event.statusId === 'string' ? event.statusId : undefined,
        field: ['title', 'description', 'status'].includes(event.field) ? event.field : undefined,
        before: typeof event.before === 'string' ? event.before : undefined,
        after: typeof event.after === 'string' ? event.after : undefined,
        at: typeof event.at === 'string' ? event.at : new Date().toISOString()
      })
    }
  }
  const rules: AnalysisRule[] = []
  if (Array.isArray(value.rules)) {
    for (const item of value.rules) {
      if (!item || typeof item !== 'object') continue
      const rule = item as any
      const text = typeof rule.text === 'string' ? rule.text.trim() : ''
      if (!text) continue
      rules.push({
        id: typeof rule.id === 'string' && rule.id ? rule.id : `r-${Math.random().toString(36).slice(2, 8)}`,
        text,
        enabled: rule.enabled !== false,
        sourceCount: typeof rule.sourceCount === 'number' ? Math.max(0, Math.floor(rule.sourceCount)) : 0,
        createdAt: typeof rule.createdAt === 'string' ? rule.createdAt : new Date().toISOString(),
        updatedAt: typeof rule.updatedAt === 'string' ? rule.updatedAt : new Date().toISOString()
      })
    }
  }
  const revision = typeof value.revision === 'number' && value.revision >= 0 ? Math.floor(value.revision) : 0
  return {
    events,
    rules,
    revision,
    lastConsolidatedRevision:
      typeof value.lastConsolidatedRevision === 'number' && value.lastConsolidatedRevision >= 0
        ? Math.floor(value.lastConsolidatedRevision)
        : 0,
    merging: false,
    lastMergeAt: typeof value.lastMergeAt === 'string' ? value.lastMergeAt : undefined,
    lastMergeError: typeof value.lastMergeError === 'string' ? value.lastMergeError : undefined
  }
}

function normalizeColumns(raw: unknown): TaskColumn[] {
  if (!Array.isArray(raw)) return DEFAULT_TASK_COLUMNS.map((column) => ({ ...column }))
  const columns: TaskColumn[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const value = item as any
    if (typeof value.id !== 'string' || !value.id.trim()) continue
    const name = typeof value.name === 'string' && value.name.trim() ? value.name.trim() : value.id
    const tone: TaskColumnTone = VALID_TONES.includes(value.tone) ? value.tone : 'muted'
    columns.push({ id: value.id.trim(), name, tone })
  }
  return columns.length > 0 ? columns : DEFAULT_TASK_COLUMNS.map((column) => ({ ...column }))
}

export function normalizeTaskTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    for (const part of item.split(',')) {
      const tag = part.trim()
      if (!tag || seen.has(tag)) continue
      seen.add(tag)
      result.push(tag)
    }
  }
  return result
}

export function isValidDueDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
}

function normalizePriority(value: unknown): TaskPriority {
  return VALID_PRIORITIES.includes(value as TaskPriority) ? (value as TaskPriority) : null
}

function migrateActivity(
  raw: unknown,
  rawComments: unknown,
  fallbackAt: string
): { activity: TaskActivity[]; comments: TaskComment[] } {
  const activity: TaskActivity[] = []
  const comments: TaskComment[] = []
  const seenComments = new Set<string>()
  if (Array.isArray(rawComments)) {
    for (const item of rawComments) {
      if (!item || typeof item !== 'object') continue
      const value = item as any
      const text = typeof value.text === 'string' ? value.text : ''
      if (!text.trim()) continue
      const id = typeof value.id === 'string' ? value.id : `c-${Math.random().toString(36).slice(2, 8)}`
      seenComments.add(id)
      comments.push({
        id,
        text,
        createdAt: typeof value.createdAt === 'string' ? value.createdAt : fallbackAt,
        updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : undefined,
        edited: Boolean(value.edited)
      })
    }
  }
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue
      const value = item as any
      const id = typeof value.id === 'string' ? value.id : `a-${Math.random().toString(36).slice(2, 8)}`
      const at = typeof value.at === 'string' ? value.at : fallbackAt
      const text = typeof value.text === 'string' ? value.text : ''
      if (value.type === 'comment') {
        // 旧数据把评论混在 activity 里，迁移到 comments
        if (!seenComments.has(id) && text.trim()) {
          seenComments.add(id)
          comments.push({ id, text, createdAt: at })
        }
        continue
      }
      activity.push({
        id,
        type: ['created', 'status', 'edited', 'session'].includes(value.type) ? value.type : 'edited',
        text,
        at,
        author: value.author === 'me' || value.author === 'system' ? value.author : undefined,
        field: typeof value.field === 'string' ? value.field : undefined,
        oldValue: typeof value.oldValue === 'string' ? value.oldValue : undefined,
        newValue: typeof value.newValue === 'string' ? value.newValue : undefined
      })
    }
  }
  if (activity.length === 0) {
    activity.push({ id: 'created', type: 'created', text: '任务已创建', at: fallbackAt, author: 'system' })
  }
  comments.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  return { activity, comments }
}

export class Store {
  projects: Project[] = []
  tasks: TaskItem[] = []
  taskColumns: TaskColumn[] = DEFAULT_TASK_COLUMNS.map((column) => ({ ...column }))
  nextTaskNumber = 1
  deletedTaskIds: string[] = []
  sessionAnalyses: Record<string, SessionAnalysisRecord> = {}
  archivedSessions: Record<string, ArchivedSessionRecord> = {}
  settings: AppSettings = { ...DEFAULT_SETTINGS }
  analysisFeedback: AnalysisFeedbackState = normalizeFeedback(null)
  ignoredProjectPaths: string[] = []
  taskConvergenceVersion = 0

  constructor(private readonly file: string) {}

  get filePath(): string {
    return this.file
  }

  async load(): Promise<void> {
    let data: DataFile = {}
    try {
      const raw = await fs.readFile(this.file, 'utf8')
      data = JSON.parse(raw) as DataFile
    } catch (error: any) {
      if (error?.code !== 'ENOENT') console.error('[store] 加载失败:', error)
    }
    this.projects = Array.isArray(data.projects) ? data.projects : []
    this.taskColumns = normalizeColumns(data.taskColumns)
    this.deletedTaskIds = Array.isArray(data.deletedTaskIds)
      ? data.deletedTaskIds.filter((id): id is string => typeof id === 'string')
      : []
    let nextNumber = typeof data.nextTaskNumber === 'number' && data.nextTaskNumber > 0 ? data.nextTaskNumber : 1
    const rawTasks = Array.isArray(data.tasks) ? data.tasks : []
    const migrated: TaskItem[] = []
    for (const item of rawTasks) {
      const task = this.migrateTask(item, nextNumber)
      if (task.number >= nextNumber) nextNumber = task.number + 1
      migrated.push(task)
    }
    this.tasks = migrated
    this.nextTaskNumber = nextNumber
    const analyses: Record<string, SessionAnalysisRecord> = {}
    if (data.sessionAnalyses && typeof data.sessionAnalyses === 'object') {
      for (const [sessionId, raw] of Object.entries(data.sessionAnalyses)) {
        if (!raw || typeof raw !== 'object') continue
        const value = raw as any
        const record: SessionAnalysisRecord = {
          sessionId,
          fingerprint: typeof value.fingerprint === 'string' ? value.fingerprint : '',
          analyzedAt: typeof value.analyzedAt === 'string' ? value.analyzedAt : '',
          summary: typeof value.summary === 'string' ? value.summary : '',
          outcome: ['completed', 'partial', 'blocked', 'unknown'].includes(value.outcome)
            ? value.outcome
            : 'unknown',
          tasks: Array.isArray(value.tasks)
            ? value.tasks
                .filter((task: any) => task && typeof task.title === 'string')
                .map((task: any) => ({
                  title: String(task.title),
                  description: typeof task.description === 'string' ? task.description : '',
                  status: ['completed', 'in_progress', 'not_started', 'blocked'].includes(task.status)
                    ? task.status
                    : 'not_started',
                  evidence: typeof task.evidence === 'string' ? task.evidence : undefined
                }))
            : [],
          taskId: typeof value.taskId === 'string' ? value.taskId : undefined,
          error: typeof value.error === 'string' ? value.error : undefined
        }
        analyses[sessionId] = record
      }
    }
    this.sessionAnalyses = analyses
    const archived: Record<string, ArchivedSessionRecord> = {}
    if (data.archivedSessions && typeof data.archivedSessions === 'object') {
      for (const [sessionId, raw] of Object.entries(data.archivedSessions)) {
        if (!raw || typeof raw !== 'object') continue
        const value = raw as any
        if (typeof value.archiveFile !== 'string' || !Array.isArray(value.entries)) continue
        archived[sessionId] = {
          sessionId,
          title: typeof value.title === 'string' ? value.title : sessionId.slice(0, 8),
          cwd: typeof value.cwd === 'string' ? value.cwd : '',
          archivedAt: typeof value.archivedAt === 'string' ? value.archivedAt : '',
          archiveFile: value.archiveFile,
          entries: value.entries.filter((entry: unknown): entry is string => typeof entry === 'string'),
          originalSize: typeof value.originalSize === 'number' ? value.originalSize : 0,
          archiveSize: typeof value.archiveSize === 'number' ? value.archiveSize : 0,
          summary: typeof value.summary === 'string' ? value.summary : undefined,
          outcome: typeof value.outcome === 'string' ? value.outcome : undefined,
          taskCount: typeof value.taskCount === 'number' ? value.taskCount : 0,
          completedTaskCount: typeof value.completedTaskCount === 'number' ? value.completedTaskCount : 0
        }
      }
    }
    this.archivedSessions = archived
    this.settings = normalizeSettings(data.settings)
    this.analysisFeedback = normalizeFeedback(data.analysisFeedback)
    this.ignoredProjectPaths = Array.isArray(data.ignoredProjectPaths)
      ? data.ignoredProjectPaths.filter((item): item is string => typeof item === 'string')
      : []
    this.taskConvergenceVersion =
      typeof data.taskConvergenceVersion === 'number' ? data.taskConvergenceVersion : 0
  }

  private migrateTask(raw: unknown, fallbackNumber: number): TaskItem {
    const value = (raw && typeof raw === 'object' ? raw : {}) as any
    const columns = this.taskColumns
    const reviewMap: Record<string, string> = {
      unconfirmed: 'unconfirmed',
      todo: 'todo',
      in_progress: 'in_progress',
      done: 'done',
      ignored: 'cancelled'
    }
    let statusId = typeof value.statusId === 'string' ? value.statusId : reviewMap[String(value.reviewStatus ?? '')] ?? columns[0].id
    if (!columns.some((column) => column.id === statusId)) statusId = columns[0].id
    const createdAt = typeof value.createdAt === 'string' ? value.createdAt : new Date().toISOString()
    const updatedAt = typeof value.updatedAt === 'string' ? value.updatedAt : createdAt
    const origin: TaskItem['origin'] =
      value.origin === 'session' || value.origin === 'manual'
        ? value.origin
        : value.manual
          ? 'manual'
          : value.sessionId
            ? 'session'
            : 'manual'
    const source: TaskItem['source'] =
      value.source === 'claude' || value.source === 'codex' || value.source === 'manual'
        ? value.source
        : origin === 'manual'
          ? 'manual'
          : 'claude'
    const { activity, comments } = migrateActivity(value.activity, value.comments, createdAt)
    return {
      id: typeof value.id === 'string' && value.id ? value.id : `local:${Math.random().toString(36).slice(2, 10)}`,
      number: typeof value.number === 'number' && value.number > 0 ? value.number : fallbackNumber,
      provider: 'local',
      projectId: typeof value.projectId === 'string' ? value.projectId : null,
      origin,
      source,
      sessionId: typeof value.sessionId === 'string' ? value.sessionId : '',
      sessionTitle: typeof value.sessionTitle === 'string' ? value.sessionTitle : '',
      sessionCwd: typeof value.sessionCwd === 'string' ? value.sessionCwd : '',
      title: typeof value.title === 'string' && value.title.trim() ? value.title : '未命名任务',
      description: typeof value.description === 'string' ? value.description : '',
      statusId,
      priority: normalizePriority(value.priority),
      tags: normalizeTaskTags(value.tags),
      dueDate: isValidDueDate(value.dueDate) ? value.dueDate : null,
      harnessStatus: ['pending', 'in_progress', 'completed', 'unknown'].includes(value.harnessStatus)
        ? value.harnessStatus
        : 'unknown',
      order: typeof value.order === 'number' ? value.order : 0,
      createdAt,
      updatedAt,
      completedAt: typeof value.completedAt === 'string' ? value.completedAt : undefined,
      titleOverridden: Boolean(value.titleOverridden),
      descriptionOverridden: Boolean(value.descriptionOverridden),
      analysis: Boolean(value.analysis),
      comments,
      activity
    }
  }

  async save(): Promise<void> {
    await fs.mkdir(dirname(this.file), { recursive: true })
    const data = {
      version: 2,
      projects: this.projects,
      tasks: this.tasks,
      taskColumns: this.taskColumns,
      nextTaskNumber: this.nextTaskNumber,
      deletedTaskIds: this.deletedTaskIds,
      sessionAnalyses: this.sessionAnalyses,
      archivedSessions: this.archivedSessions,
      settings: this.settings,
      analysisFeedback: {
        ...this.analysisFeedback,
        merging: false
      },
      ignoredProjectPaths: this.ignoredProjectPaths,
      taskConvergenceVersion: this.taskConvergenceVersion
    }
    const tmp = `${this.file}.tmp`
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8')
    await fs.rename(tmp, this.file)
  }
}
