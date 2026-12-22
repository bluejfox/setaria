import type { HarnessSource, HarnessTaskStatus, ReviewStatus } from '@shared/types'

export const REVIEW_META: Record<ReviewStatus, { label: string; text: string; dot: string; badge: string }> = {
  unconfirmed: { label: '待确认', text: 'text-warn', dot: 'bg-warn', badge: 'bg-warn/12 text-warn' },
  todo: { label: '待办', text: 'text-muted', dot: 'bg-faint', badge: 'bg-panel2 text-muted' },
  in_progress: { label: '进行中', text: 'text-info', dot: 'bg-info', badge: 'bg-info/12 text-info' },
  done: { label: '已完成', text: 'text-ok', dot: 'bg-ok', badge: 'bg-ok/12 text-ok' },
  ignored: { label: '已忽略', text: 'text-faint', dot: 'bg-faint', badge: 'bg-panel2 text-faint' }
}

export const REVIEW_ORDER: ReviewStatus[] = ['unconfirmed', 'todo', 'in_progress', 'done', 'ignored']

export const HARNESS_STATUS_LABEL: Record<HarnessTaskStatus, string> = {
  pending: '未开始',
  in_progress: '进行中',
  completed: '已完成',
  unknown: '未知'
}

export const SOURCE_LABEL: Record<HarnessSource, string> = {
  claude: 'Claude Code',
  codex: 'Codex',
  manual: '手动'
}

export function isActiveReview(status: ReviewStatus): boolean {
  return status === 'unconfirmed' || status === 'todo' || status === 'in_progress'
}

const pad = (n: number) => String(n).padStart(2, '0')

export function formatTime(iso?: string): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const now = new Date()
  const hm = `${pad(date.getHours())}:${pad(date.getMinutes())}`
  if (date.toDateString() === now.toDateString()) return `今天 ${hm}`
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (date.toDateString() === yesterday.toDateString()) return `昨天 ${hm}`
  if (date.getFullYear() === now.getFullYear()) return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${hm}`
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function formatDateTime(iso?: string): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function basename(path: string): string {
  if (!path) return ''
  const parts = path.replace(/\/+$/, '').split('/')
  return parts[parts.length - 1] || path
}

export function shortModel(model?: string): string {
  if (!model) return '—'
  return model.replace(/^claude-/, '')
}

export function relativeTo(path: string, base: string): string {
  if (!base) return path
  const root = base.replace(/\/+$/, '')
  if (path === root) return path
  if (path.startsWith(`${root}/`)) return path.slice(root.length + 1)
  return path
}
