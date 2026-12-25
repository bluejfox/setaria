import { randomUUID } from 'node:crypto'
import type {
  SessionAnalysisTaskResult,
  TaskConvergencePreview,
  TaskConvergenceSessionPreview,
  TaskItem
} from '../shared/types'
import type { Store } from './store'

export const TASK_CONVERGENCE_VERSION = 1

const SUPPLEMENT_MARKER = '\n\n---\n会话分析补充：'
const MAX_WORK_ITEMS = 20
const MAX_ITEM_DESCRIPTION = 240
const MAX_DESCRIPTION = 6000

const TASK_STATUS_LABEL: Record<string, string> = {
  unconfirmed: '待确认',
  todo: '待办',
  in_progress: '进行中',
  done: '已完成',
  cancelled: '已取消'
}

const ANALYSIS_STATUS_LABEL: Record<string, string> = {
  completed: '已完成',
  in_progress: '进行中',
  not_started: '未开始',
  blocked: '阻塞'
}

export interface ConvergenceWorkItem {
  title: string
  description?: string
  statusLabel: string
}

export function analysisTaskStatusLabel(status: SessionAnalysisTaskResult['status']): string {
  return ANALYSIS_STATUS_LABEL[status] ?? '未开始'
}

export function isUserRetainedTask(task: TaskItem): boolean {
  if (task.origin === 'manual') return true
  if (task.statusId && task.statusId !== 'unconfirmed') return true
  if (task.titleOverridden || task.descriptionOverridden) return true
  if ((task.comments ?? []).length > 0) return true
  if ((task.tags ?? []).length > 0) return true
  if (task.priority) return true
  if (task.dueDate) return true
  if ((task.activity ?? []).some((item) => item.author === 'me')) return true
  return false
}

export function pickConvergenceTarget(
  tasks: TaskItem[],
  preferredId?: string
): { target: TaskItem; reason: TaskConvergenceSessionPreview['targetReason'] } | null {
  if (tasks.length === 0) return null
  const retained = tasks.filter(isUserRetainedTask)
  const preferred = preferredId ? tasks.find((task) => task.id === preferredId) : undefined
  if (preferred && (retained.length === 0 || isUserRetainedTask(preferred))) {
    return { target: preferred, reason: 'session-analysis' }
  }
  if (retained.length > 0) {
    const sorted = [...retained].sort(
      (a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '') || b.number - a.number
    )
    const target = sorted[0]
    return { target, reason: target.origin === 'manual' ? 'manual' : 'user-modified' }
  }
  if (preferred) return { target: preferred, reason: 'session-analysis' }
  const sorted = [...tasks].sort((a, b) => {
    const aAnalysis = a.analysis ? 1 : 0
    const bAnalysis = b.analysis ? 1 : 0
    if (aAnalysis !== bAnalysis) return bAnalysis - aAnalysis
    return (b.updatedAt || '').localeCompare(a.updatedAt || '') || b.number - a.number
  })
  return { target: sorted[0], reason: 'auto' }
}

export function stripAnalysisSupplement(description: string): string {
  const index = description.indexOf(SUPPLEMENT_MARKER)
  if (index >= 0) return description.slice(0, index).trimEnd()
  if (description.trimStart().startsWith('会话分析补充：')) return ''
  return description.trimEnd()
}

export function composeSessionDescription(
  baseDescription: string,
  summary: string,
  items: ConvergenceWorkItem[]
): string {
  const base = stripAnalysisSupplement(baseDescription).trim()
  const seen = new Set<string>()
  const lines: string[] = []
  for (const item of items) {
    const title = item.title.replace(/\s+/g, ' ').trim()
    if (!title) continue
    const key = title.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    const desc = (item.description ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_ITEM_DESCRIPTION)
    lines.push(`- [${item.statusLabel}] ${title}${desc ? `：${desc}` : ''}`)
    if (lines.length >= MAX_WORK_ITEMS) break
  }
  const cleanSummary = summary.replace(/\s+/g, ' ').trim()
  if (!cleanSummary && lines.length === 0) return base

  const parts: string[] = []
  if (cleanSummary) parts.push(cleanSummary)
  if (lines.length > 0) parts.push(['包含工作项：', ...lines].join('\n'))
  let supplement = parts.join('\n\n')
  const prefix = base ? SUPPLEMENT_MARKER : '会话分析补充：\n'
  const maxSupplement = MAX_DESCRIPTION - (base ? base.length + SUPPLEMENT_MARKER.length : prefix.length)
  if (supplement.length > maxSupplement && maxSupplement > 0) {
    supplement = `${supplement.slice(0, Math.max(0, maxSupplement - 1))}…`
  }
  return `${base ? base + SUPPLEMENT_MARKER : prefix}${supplement}`
}

export function taskToWorkItem(task: TaskItem): ConvergenceWorkItem {
  return {
    title: task.title,
    description: task.description,
    statusLabel: TASK_STATUS_LABEL[task.statusId] ?? task.statusId
  }
}

export function analysisTaskToWorkItem(item: SessionAnalysisTaskResult): ConvergenceWorkItem {
  return {
    title: item.title,
    description: item.description,
    statusLabel: analysisTaskStatusLabel(item.status)
  }
}

export function absorbIntoTask(
  target: TaskItem,
  input: {
    summary?: string
    workItems?: ConvergenceWorkItem[]
    mergedTasks?: TaskItem[]
    now?: string
  }
): void {
  const now = input.now ?? new Date().toISOString()
  const merged = input.mergedTasks ?? []
  const items = [...(input.workItems ?? []), ...merged.map(taskToWorkItem)]
  const summary = (input.summary ?? '').trim()
  if (!target.descriptionOverridden && (summary || items.length > 0)) {
    target.description = composeSessionDescription(target.description, summary, items)
  }
  for (const source of merged) {
    for (const comment of source.comments ?? []) {
      if (!(target.comments ?? []).some((item) => item.id === comment.id)) {
        target.comments.push(comment)
      }
    }
    for (const tag of source.tags ?? []) {
      if (!target.tags.includes(tag)) target.tags.push(tag)
    }
  }
  if (target.comments.length > 1) {
    target.comments.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  }
  if (merged.length > 0) {
    target.updatedAt = now
    target.activity.push({
      id: `a-${randomUUID().slice(0, 8)}`,
      type: 'session',
      text: `自动收敛：合并任务 ${merged.map((task) => `#${task.number}`).join('、')}`,
      at: now,
      author: 'system'
    })
  }
}

interface SessionConvergencePlan {
  sessionId: string
  sessionTitle: string
  target: TaskItem
  targetReason: TaskConvergenceSessionPreview['targetReason']
  preserved: TaskItem[]
  merged: TaskItem[]
}

function buildPlans(store: Store): SessionConvergencePlan[] {
  const groups = new Map<string, TaskItem[]>()
  for (const task of store.tasks) {
    if (!task.sessionId) continue
    const list = groups.get(task.sessionId)
    if (list) list.push(task)
    else groups.set(task.sessionId, [task])
  }
  const plans: SessionConvergencePlan[] = []
  for (const [sessionId, tasks] of groups) {
    if (tasks.length <= 1) continue
    const picked = pickConvergenceTarget(tasks, store.sessionAnalyses[sessionId]?.taskId)
    if (!picked) continue
    const merged = tasks.filter((task) => task.id !== picked.target.id && !isUserRetainedTask(task))
    if (merged.length === 0) continue
    const preserved = tasks.filter((task) => task.id !== picked.target.id && isUserRetainedTask(task))
    const sessionTitle = tasks.find((task) => task.sessionTitle)?.sessionTitle || picked.target.title
    plans.push({
      sessionId,
      sessionTitle,
      target: picked.target,
      targetReason: picked.reason,
      preserved,
      merged
    })
  }
  const reasonOrder: Record<TaskConvergenceSessionPreview['targetReason'], number> = {
    'session-analysis': 0,
    manual: 1,
    'user-modified': 2,
    auto: 3
  }
  return plans.sort(
    (a, b) =>
      reasonOrder[a.targetReason] - reasonOrder[b.targetReason] ||
      a.sessionTitle.localeCompare(b.sessionTitle)
  )
}

export function buildConvergencePreview(store: Store): TaskConvergencePreview {
  const plans = buildPlans(store)
  const sessions: TaskConvergenceSessionPreview[] = plans.map((plan) => {
    const preservedNumbers = plan.preserved.map((task) => task.number).sort((a, b) => a - b)
    return {
      sessionId: plan.sessionId,
      sessionTitle: plan.sessionTitle,
      targetTaskNumber: plan.target.number,
      targetTaskTitle: plan.target.title,
      targetReason: plan.targetReason,
      preservedTaskNumbers: preservedNumbers,
      mergedTaskNumbers: plan.merged.map((task) => task.number).sort((a, b) => a - b),
      remainingTaskNumbers: [plan.target.number, ...preservedNumbers].sort((a, b) => a - b)
    }
  })
  const tasksRemoved = plans.reduce((sum, plan) => sum + plan.merged.length, 0)
  return {
    sessions,
    tasksBefore: store.tasks.length,
    tasksAfter: store.tasks.length - tasksRemoved,
    tasksRemoved,
    affectedSessions: sessions.length
  }
}

export function applyTaskConvergence(store: Store): TaskConvergencePreview {
  const preview = buildConvergencePreview(store)
  if (preview.tasksRemoved === 0) return preview
  const now = new Date().toISOString()
  const removeIds = new Set<string>()
  const plans = buildPlans(store)
  for (const plan of plans) {
    const record = store.sessionAnalyses[plan.sessionId]
    absorbIntoTask(plan.target, {
      summary: record?.summary,
      mergedTasks: plan.merged,
      now
    })
    for (const task of plan.merged) removeIds.add(task.id)
    if (record) record.taskId = plan.target.id
  }
  if (removeIds.size > 0) {
    store.tasks = store.tasks.filter((task) => !removeIds.has(task.id))
  }
  return preview
}
