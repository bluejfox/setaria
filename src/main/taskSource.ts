import { createHash, randomUUID } from 'node:crypto'
import type {
  AnalysisFeedbackEvent,
  HarnessTaskStatus,
  SessionAnalysisTaskResult,
  TaskActivity,
  TaskColumn,
  TaskColumnTone,
  TaskCreateInput,
  TaskItem,
  TaskPriority,
  TaskSourceInfo,
  TaskUpdateInput
} from '../shared/types'
import { isValidDueDate, normalizeTaskTags, Store } from './store'

export interface SessionAnalysisIngest {
  sessionId: string
  sessionTitle: string
  sessionCwd: string
  projectId: string | null
  analyzedAt: string
  tasks: SessionAnalysisTaskResult[]
}

/**
 * 任务源抽象：本地任务先实现本地 provider，后续 GitHub/Jira 等按同一接口接入。
 */
export interface LinkedSessionInfo {
  id: string
  title: string
  cwd: string
  projectId: string | null
}

export interface TaskSourceProvider {
  readonly info: TaskSourceInfo
  listTasks(): TaskItem[]
  getColumns(): TaskColumn[]
  createTask(input: TaskCreateInput, linkedSession?: LinkedSessionInfo): TaskItem
  updateTask(id: string, patch: TaskUpdateInput, linkedSession?: LinkedSessionInfo): TaskItem
  deleteTask(id: string, recordFeedback?: boolean): void
  linkSession(id: string, sessionId: string): TaskItem
  addComment(id: string, text: string): TaskItem
  updateComment(taskId: string, commentId: string, text: string): TaskItem
  deleteComment(taskId: string, commentId: string): TaskItem
  saveColumns(columns: TaskColumn[]): void
  applySessionAnalysis(input: SessionAnalysisIngest): void
  reassignProjects(resolver: (cwd: string) => string | null): void
}

function normalizeTitleKey(title: string): string {
  return title.trim().toLowerCase().replace(/\s+/g, ' ')
}

function analysisTaskId(sessionId: string, title: string): string {
  const hash = createHash('sha1').update(normalizeTitleKey(title)).digest('hex').slice(0, 10)
  return `claude:${sessionId}:a-${hash}`
}

function analysisToHarnessStatus(status: SessionAnalysisTaskResult['status']): HarnessTaskStatus {
  if (status === 'completed') return 'completed'
  if (status === 'in_progress') return 'in_progress'
  if (status === 'not_started') return 'pending'
  return 'unknown'
}

const VALID_TONES: TaskColumnTone[] = ['warn', 'info', 'ok', 'bad', 'muted']
const VALID_PRIORITIES: TaskPriority[] = ['P0', 'P1', 'P2', 'P3', null]

function nowIso(): string {
  return new Date().toISOString()
}

function normalizePriority(value: unknown): TaskPriority {
  return VALID_PRIORITIES.includes(value as TaskPriority) ? (value as TaskPriority) : null
}

function makeActivity(
  type: TaskActivity['type'],
  text: string,
  author: TaskActivity['author'] = 'system',
  field?: string,
  oldValue?: string,
  newValue?: string
): TaskActivity {
  return { id: `a-${randomUUID().slice(0, 8)}`, type, text, at: nowIso(), author, field, oldValue, newValue }
}

function clipValue(value: string, max = 60): string {
  const single = value.replace(/\s+/g, ' ').trim()
  if (!single) return '无'
  return single.length > max ? `${single.slice(0, max)}…` : single
}

function cleanColumns(input: TaskColumn[]): TaskColumn[] {
  const columns: TaskColumn[] = []
  const seen = new Set<string>()
  for (const item of input ?? []) {
    if (!item) continue
    let id = typeof item.id === 'string' ? item.id.trim() : ''
    if (!id || seen.has(id)) id = `col-${randomUUID().slice(0, 6)}`
    if (seen.has(id)) continue
    const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : '未命名列'
    const tone: TaskColumnTone = VALID_TONES.includes(item.tone) ? item.tone : 'muted'
    seen.add(id)
    columns.push({ id, name, tone })
  }
  if (columns.length === 0) {
    return [{ id: 'todo', name: '待办', tone: 'muted' }]
  }
  return columns
}

export class LocalTaskSource implements TaskSourceProvider {
  readonly info: TaskSourceInfo = {
    id: 'local',
    label: '本地任务',
    description: '保存在本机的任务',
    available: true
  }

  constructor(private readonly store: Store) {}

  listTasks(): TaskItem[] {
    return this.store.tasks
  }

  getColumns(): TaskColumn[] {
    return this.store.taskColumns
  }

  private requireTask(id: string): TaskItem {
    const task = this.store.tasks.find((item) => item.id === id)
    if (!task) throw new Error('任务不存在')
    return task
  }

  private resolveStatus(statusId: string | undefined, fallback?: string): string {
    const columns = this.store.taskColumns
    if (statusId && columns.some((column) => column.id === statusId)) return statusId
    if (fallback && columns.some((column) => column.id === fallback)) return fallback
    return columns[0].id
  }

  private reorderColumn(columnId: string, task: TaskItem, beforeTaskId?: string | null): void {
    const columnTasks = this.store.tasks
      .filter((item) => item.statusId === columnId && item.id !== task.id)
      .sort((a, b) => a.order - b.order || a.number - b.number)
    let index = beforeTaskId ? columnTasks.findIndex((item) => item.id === beforeTaskId) : 0
    if (index < 0) index = 0
    columnTasks.splice(index, 0, task)
    columnTasks.forEach((item, order) => {
      item.order = order
    })
  }

  createTask(input: TaskCreateInput, linkedSession?: LinkedSessionInfo): TaskItem {
    const title = String(input.title ?? '').trim()
    if (!title) throw new Error('任务标题不能为空')
    const columns = this.store.taskColumns
    const statusId = this.resolveStatus(input.statusId, 'todo')
    const requestedProjectId = input.projectId || linkedSession?.projectId || null
    const projectId = requestedProjectId && this.store.projects.some((project) => project.id === requestedProjectId)
      ? requestedProjectId
      : null
    const now = nowIso()
    const minOrder = this.store.tasks
      .filter((task) => task.statusId === statusId)
      .reduce((min, task) => Math.min(min, task.order), 1)
    const task: TaskItem = {
      id: `local:${randomUUID()}`,
      number: this.store.nextTaskNumber++,
      provider: 'local',
      projectId,
      origin: 'manual',
      source: 'manual',
      sessionId: linkedSession?.id ?? '',
      sessionTitle: linkedSession?.title ?? '',
      sessionCwd: linkedSession?.cwd ?? '',
      title,
      description: String(input.description ?? '').trim(),
      statusId,
      priority: normalizePriority(input.priority),
      tags: normalizeTaskTags(input.tags ?? []),
      dueDate: isValidDueDate(input.dueDate) ? input.dueDate : null,
      harnessStatus: 'unknown',
      order: minOrder - 1,
      createdAt: now,
      updatedAt: now,
      comments: [],
      activity: [
        makeActivity(
          'created',
          linkedSession ? `任务已创建并关联会话：${linkedSession.title}` : '任务已创建'
        )
      ]
    }
    this.store.tasks.push(task)
    return task
  }

  private recordFeedback(event: Omit<AnalysisFeedbackEvent, 'id' | 'at'>, at: string): void {
    const feedback = this.store.analysisFeedback
    if (event.type === 'edit' && event.field) {
      const existing = [...feedback.events]
        .reverse()
        .find((item) => item.type === 'edit' && item.taskId === event.taskId && item.field === event.field)
      if (existing && existing.after === event.before) {
        existing.after = event.after
        existing.taskTitle = event.taskTitle
        existing.at = at
        feedback.revision++
        return
      }
    }
    feedback.events.push({
      ...event,
      id: `f-${randomUUID().slice(0, 10)}`,
      at
    })
    feedback.revision++
  }

  private projectLabel(projectId: string | null): string {
    if (!projectId) return '未归类'
    return this.store.projects.find((project) => project.id === projectId)?.name ?? projectId
  }

  updateTask(id: string, patch: TaskUpdateInput, linkedSession?: LinkedSessionInfo): TaskItem {
    const task = this.requireTask(id)
    const now = nowIso()
    let changed = false
    let statusChanged = false
    const edits: Array<{ field: 'title' | 'description' | 'status'; before: string; after: string }> = []

    if (patch.sessionId && linkedSession && task.sessionId !== linkedSession.id) {
      const hadSession = Boolean(task.sessionId)
      const oldSessionLabel = task.sessionTitle || task.sessionId.slice(0, 8)
      task.sessionId = linkedSession.id
      task.sessionTitle = linkedSession.title
      task.sessionCwd = linkedSession.cwd
      changed = true
      const oldProject = task.projectId
      if (linkedSession.projectId && this.store.projects.some((project) => project.id === linkedSession.projectId)) {
        task.projectId = linkedSession.projectId
        if (oldProject !== task.projectId) {
          const oldLabel = this.projectLabel(oldProject)
          const newLabel = this.projectLabel(task.projectId)
          task.activity.push(
            makeActivity('edited', `项目：${oldLabel} → ${newLabel}`, 'me', 'project', oldLabel, newLabel)
          )
        }
      }
      const newSessionLabel = linkedSession.title || linkedSession.id.slice(0, 8)
      task.activity.push(
        makeActivity(
          'session',
          hadSession ? `更换关联会话：${oldSessionLabel} → ${newSessionLabel}` : `关联会话：${newSessionLabel}`,
          'me'
        )
      )
    }

    if (typeof patch.title === 'string') {
      const title = patch.title.trim()
      if (title && title !== task.title) {
        const oldTitle = task.title
        task.title = title
        task.titleOverridden = true
        edits.push({ field: 'title', before: oldTitle, after: title })
        changed = true
        task.activity.push(
          makeActivity(
            'edited',
            `标题：${clipValue(oldTitle, 40)} → ${clipValue(title, 40)}`,
            'me',
            'title',
            clipValue(oldTitle, 40),
            clipValue(title, 40)
          )
        )
      }
    }
    if (typeof patch.description === 'string' && patch.description !== task.description) {
      const oldDescription = task.description
      task.description = patch.description
      task.descriptionOverridden = true
      edits.push({ field: 'description', before: oldDescription, after: patch.description })
      changed = true
      task.activity.push(makeActivity('edited', '描述已更新', 'me', 'description'))
    }
    if (patch.projectId !== undefined) {
      const oldProject = task.projectId
      const nextProject =
        patch.projectId && this.store.projects.some((project) => project.id === patch.projectId)
          ? patch.projectId
          : null
      if (nextProject !== task.projectId) {
        task.projectId = nextProject
        changed = true
        const oldLabel = this.projectLabel(oldProject)
        const newLabel = this.projectLabel(nextProject)
        task.activity.push(makeActivity('edited', `项目：${oldLabel} → ${newLabel}`, 'me', 'project', oldLabel, newLabel))
      }
    }
    if (patch.statusId !== undefined) {
      const nextStatus = this.resolveStatus(patch.statusId, task.statusId)
      if (nextStatus !== task.statusId) {
        const columns = this.store.taskColumns
        const oldName = columns.find((column) => column.id === task.statusId)?.name ?? task.statusId
        const newName = columns.find((column) => column.id === nextStatus)?.name ?? nextStatus
        task.statusId = nextStatus
        edits.push({ field: 'status', before: oldName, after: newName })
        task.completedAt = nextStatus === 'done' ? now : undefined
        task.activity.push(makeActivity('status', `状态：${oldName} → ${newName}`, 'me', 'status', oldName, newName))
        statusChanged = true
        changed = true
      }
    }
    if (patch.priority !== undefined) {
      const nextPriority = normalizePriority(patch.priority)
      if (nextPriority !== task.priority) {
        const oldPriority = task.priority
        task.priority = nextPriority
        changed = true
        task.activity.push(
          makeActivity(
            'edited',
            `优先级：${oldPriority ?? '无'} → ${nextPriority ?? '无'}`,
            'me',
            'priority',
            oldPriority ?? '',
            nextPriority ?? ''
          )
        )
      }
    }
    if (patch.tags !== undefined) {
      const tags = normalizeTaskTags(patch.tags)
      if (tags.join('\u0000') !== task.tags.join('\u0000')) {
        const oldTags = task.tags.length > 0 ? task.tags.join(', ') : '无'
        const newTags = tags.length > 0 ? tags.join(', ') : '无'
        task.tags = tags
        changed = true
        task.activity.push(makeActivity('edited', `标签：${oldTags} → ${newTags}`, 'me', 'tags', oldTags, newTags))
      }
    }
    if (patch.dueDate !== undefined) {
      const dueDate = isValidDueDate(patch.dueDate) ? patch.dueDate : null
      if (dueDate !== task.dueDate) {
        const oldDue = task.dueDate ?? '无'
        const newDue = dueDate ?? '无'
        task.dueDate = dueDate
        changed = true
        task.activity.push(makeActivity('edited', `截止日期：${oldDue} → ${newDue}`, 'me', 'dueDate', oldDue, newDue))
      }
    }
    if (changed) {
      task.updatedAt = now
    }
    if (task.analysis) {
      for (const edit of edits) {
        this.recordFeedback(
          {
            type: 'edit',
            taskId: task.id,
            taskTitle: task.title,
            description: task.description,
            sessionId: task.sessionId,
            projectId: task.projectId,
            statusId: task.statusId,
            field: edit.field,
            before: edit.before,
            after: edit.after
          },
          now
        )
      }
    }
    if (statusChanged || (patch.beforeTaskId !== undefined && patch.beforeTaskId !== null)) {
      this.reorderColumn(task.statusId, task, patch.beforeTaskId ?? null)
    }
    return task
  }

  deleteTask(id: string, recordFeedback = true): void {
    const task = this.requireTask(id)
    if (task.analysis && recordFeedback) {
      this.recordFeedback(
        {
          type: 'delete',
          taskId: task.id,
          taskTitle: task.title,
          description: task.description,
          sessionId: task.sessionId,
          projectId: task.projectId,
          statusId: task.statusId
        },
        nowIso()
      )
    }
    if (!this.store.deletedTaskIds.includes(id)) this.store.deletedTaskIds.push(task.id)
    this.store.tasks = this.store.tasks.filter((item) => item.id !== id)
  }

  linkSession(id: string, sessionId: string): TaskItem {
    const task = this.requireTask(id)
    const value = String(sessionId ?? '').trim()
    if (!value) return task
    if (task.sessionId !== value) {
      task.sessionId = value
      task.updatedAt = nowIso()
      task.activity.push(makeActivity('session', `关联会话：${value.slice(0, 8)}`, 'system'))
    }
    return task
  }

  addComment(id: string, text: string): TaskItem {
    const value = String(text ?? '').trim()
    if (!value) throw new Error('评论内容不能为空')
    const task = this.requireTask(id)
    const now = nowIso()
    task.comments.push({ id: `c-${randomUUID().slice(0, 8)}`, text: value, createdAt: now })
    task.updatedAt = now
    return task
  }

  updateComment(taskId: string, commentId: string, text: string): TaskItem {
    const value = String(text ?? '').trim()
    if (!value) throw new Error('评论内容不能为空')
    const task = this.requireTask(taskId)
    const comment = task.comments.find((item) => item.id === commentId)
    if (!comment) throw new Error('评论不存在')
    if (comment.text !== value) {
      comment.text = value
      comment.edited = true
      const now = nowIso()
      comment.updatedAt = now
      task.updatedAt = now
    }
    return task
  }

  deleteComment(taskId: string, commentId: string): TaskItem {
    const task = this.requireTask(taskId)
    const index = task.comments.findIndex((item) => item.id === commentId)
    if (index < 0) throw new Error('评论不存在')
    task.comments.splice(index, 1)
    task.updatedAt = nowIso()
    return task
  }

  saveColumns(input: TaskColumn[]): void {
    const columns = cleanColumns(input)
    const validIds = new Set(columns.map((column) => column.id))
    const fallback = columns[0]
    const now = nowIso()
    for (const task of this.store.tasks) {
      if (!validIds.has(task.statusId)) {
        task.statusId = fallback.id
        task.activity.push(makeActivity('status', `状态列被删除，移至 ${fallback.name}`, 'system'))
        task.updatedAt = now
      }
    }
    this.store.taskColumns = columns
  }

  applySessionAnalysis(input: SessionAnalysisIngest): void {
    const columns = this.store.taskColumns
    const now = input.analyzedAt || nowIso()
    const statusId = columns.some((column) => column.id === 'unconfirmed') ? 'unconfirmed' : columns[0].id

    // 旧版基于 TaskCreate/ToolWrite 自动提取的任务：被分析结果取代，未确认且未手改的移除
    this.store.tasks = this.store.tasks.filter((task) => {
      if (task.sessionId !== input.sessionId || task.analysis) return true
      if (task.origin === 'session' && task.statusId === 'unconfirmed' && !task.titleOverridden && !task.descriptionOverridden) {
        return false
      }
      return true
    })

    const existingAnalysisTasks = this.store.tasks.filter(
      (task) => task.sessionId === input.sessionId && task.analysis
    )
    const existingById = new Map(this.store.tasks.map((task) => [task.id, task]))
    const existingByTitle = new Map(existingAnalysisTasks.map((task) => [normalizeTitleKey(task.title), task]))
    const kept = new Set<string>()

    input.tasks.slice(0, 12).forEach((raw, index) => {
      const title = String(raw.title ?? '').trim()
      if (!title) return
      const description = String(raw.description ?? '').trim()
      const status = analysisToHarnessStatus(raw.status)
      const candidateId = analysisTaskId(input.sessionId, title)
      const existing =
        existingById.get(candidateId) ?? existingByTitle.get(normalizeTitleKey(title)) ?? undefined
      if (existing) {
        existing.analysis = true
        existing.origin = 'session'
        existing.source = 'claude'
        existing.sessionId = input.sessionId
        existing.sessionTitle = input.sessionTitle
        existing.sessionCwd = input.sessionCwd
        existing.projectId = input.projectId
        existing.harnessStatus = status
        if (!existing.titleOverridden) existing.title = title
        if (!existing.descriptionOverridden) existing.description = description
        if (now > existing.updatedAt) existing.updatedAt = now
        existing.order = index
        if (!columns.some((column) => column.id === existing.statusId)) existing.statusId = columns[0].id
        kept.add(existing.id)
        return
      }
      if (this.store.deletedTaskIds.includes(candidateId)) return
      const task: TaskItem = {
        id: candidateId,
        number: this.store.nextTaskNumber++,
        provider: 'local',
        projectId: input.projectId,
        origin: 'session',
        source: 'claude',
        sessionId: input.sessionId,
        sessionTitle: input.sessionTitle,
        sessionCwd: input.sessionCwd,
        title,
        description,
        statusId,
        priority: null,
        tags: [],
        dueDate: null,
        harnessStatus: status,
        order: index,
        createdAt: now,
        updatedAt: now,
        analysis: true,
        comments: [],
        activity: [
          {
            id: `a-${randomUUID().slice(0, 8)}`,
            type: 'created',
            text: '由会话分析提取',
            at: now,
            author: 'system'
          }
        ]
      }
      this.store.tasks.push(task)
      kept.add(task.id)
    })

    // 重新分析后不再出现的旧分析任务：仍为待确认且未手改的移除，已确认/手改的保留
    this.store.tasks = this.store.tasks.filter((task) => {
      if (task.sessionId !== input.sessionId || !task.analysis) return true
      if (kept.has(task.id)) return true
      return !(task.statusId === 'unconfirmed' && !task.titleOverridden && !task.descriptionOverridden)
    })
  }

  reassignProjects(resolver: (cwd: string) => string | null): void {
    for (const task of this.store.tasks) {
      if (!task.sessionCwd) continue
      task.projectId = resolver(task.sessionCwd)
    }
  }
}

export const PLANNED_TASK_SOURCES: TaskSourceInfo[] = [
  { id: 'github', label: 'GitHub', description: '后续接入', available: false },
  { id: 'jira', label: 'Jira', description: '后续接入', available: false }
]

export function createTaskSources(store: Store): TaskSourceProvider[] {
  return [new LocalTaskSource(store)]
}
