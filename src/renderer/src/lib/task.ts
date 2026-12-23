import type { TaskColumn, TaskColumnTone, TaskPriority } from '@shared/types'

export const PRIORITY_META: Record<string, { label: string; cls: string }> = {
  P0: { label: 'P0', cls: 'border-bad/40 bg-bad/10 text-bad' },
  P1: { label: 'P1', cls: 'border-warn/40 bg-warn/10 text-warn' },
  P2: { label: 'P2', cls: 'border-info/40 bg-info/10 text-info' },
  P3: { label: 'P3', cls: 'border-line bg-panel2 text-muted' }
}

export const PRIORITY_OPTIONS: Array<{ value: TaskPriority; label: string }> = [
  { value: null, label: '无优先级' },
  { value: 'P0', label: 'P0' },
  { value: 'P1', label: 'P1' },
  { value: 'P2', label: 'P2' },
  { value: 'P3', label: 'P3' }
]

export const TONE_META: Record<TaskColumnTone, { dot: string; text: string; badge: string; option: string }> = {
  warn: { dot: 'bg-warn', text: 'text-warn', badge: 'border-warn/30 bg-warn/10 text-warn', option: '警告（琥珀）' },
  info: { dot: 'bg-info', text: 'text-info', badge: 'border-info/30 bg-info/10 text-info', option: '进行（蓝）' },
  ok: { dot: 'bg-ok', text: 'text-ok', badge: 'border-ok/30 bg-ok/10 text-ok', option: '完成（绿）' },
  bad: { dot: 'bg-bad', text: 'text-bad', badge: 'border-bad/30 bg-bad/10 text-bad', option: '拒绝（红）' },
  muted: { dot: 'bg-faint', text: 'text-muted', badge: 'border-line bg-panel2 text-muted', option: '中性（灰）' }
}

export const TONE_OPTIONS: TaskColumnTone[] = ['warn', 'info', 'ok', 'bad', 'muted']

export function priorityMeta(priority: TaskPriority | undefined): { label: string; cls: string } | null {
  if (!priority) return null
  return PRIORITY_META[priority] ?? null
}

export function columnOf(columns: TaskColumn[], statusId: string): TaskColumn | undefined {
  return columns.find((column) => column.id === statusId) ?? columns[0]
}

export function columnStyle(columns: TaskColumn[], statusId: string) {
  const column = columnOf(columns, statusId)
  return { column, ...TONE_META[column?.tone ?? 'muted'] }
}

export function isUnconfirmedStatus(statusId: string): boolean {
  return statusId === 'unconfirmed'
}

export function isClosedStatus(statusId: string): boolean {
  return statusId === 'done' || statusId === 'cancelled'
}

const pad = (value: number) => String(value).padStart(2, '0')

export function todayString(): string {
  const now = new Date()
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export function dueMeta(
  dueDate: string | null | undefined,
  closed: boolean
): { label: string; cls: string; overdue: boolean } | null {
  if (!dueDate) return null
  const today = todayString()
  if (!closed && dueDate < today) return { label: dueDate, cls: 'text-bad', overdue: true }
  if (dueDate === today) return { label: dueDate, cls: 'text-warn', overdue: false }
  return { label: dueDate, cls: 'text-faint', overdue: false }
}
