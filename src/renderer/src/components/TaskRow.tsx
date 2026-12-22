import { Check, CircleCheck, Play, Trash2, X } from 'lucide-react'
import type { TaskItem } from '@shared/types'
import { projectById, useAppStore } from '@/store'
import { HARNESS_STATUS_LABEL, REVIEW_META, REVIEW_ORDER, SOURCE_LABEL, formatTime } from '@/lib/format'

const ACTION =
  'inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-2 text-[11.5px] font-medium transition-colors'

export function TaskRow({ task, showProject = true }: { task: TaskItem; showProject?: boolean }) {
  const projects = useAppStore((s) => s.state?.projects ?? [])
  const setTaskReview = useAppStore((s) => s.setTaskReview)
  const deleteTask = useAppStore((s) => s.deleteTask)
  const openSession = useAppStore((s) => s.openSession)

  const project = projectById(projects, task.projectId)
  const meta = REVIEW_META[task.reviewStatus]

  return (
    <div className="group flex items-start gap-3 px-3.5 py-2.5 transition-colors hover:bg-hover/40">
      <select
        value={task.reviewStatus}
        onChange={(event) => void setTaskReview(task.id, event.target.value as TaskItem['reviewStatus'])}
        className={`mt-px h-6 shrink-0 cursor-pointer appearance-none rounded-md px-1.5 text-[11.5px] font-medium outline-none transition-colors hover:bg-hover ${meta.text}`}
        title="人工确认状态"
      >
        {REVIEW_ORDER.map((status) => (
          <option key={status} value={status} className="bg-panel2 text-ink">
            {REVIEW_META[status].label}
          </option>
        ))}
      </select>

      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1 text-[13px] font-medium leading-5 text-ink">{task.title}</div>
          <div className="flex shrink-0 items-center gap-1">
            {task.reviewStatus === 'unconfirmed' && (
              <>
                <button
                  className={`${ACTION} bg-primary text-primary-fg hover:opacity-90`}
                  onClick={() => void setTaskReview(task.id, 'todo')}
                >
                  <Check size={12} />
                  确认
                </button>
                <button
                  className={`${ACTION} text-faint hover:bg-hover hover:text-ink`}
                  onClick={() => void setTaskReview(task.id, 'ignored')}
                >
                  <X size={12} />
                  忽略
                </button>
              </>
            )}
            {task.reviewStatus === 'todo' && (
              <button
                className={`${ACTION} border border-line text-muted hover:bg-hover hover:text-ink`}
                onClick={() => void setTaskReview(task.id, 'in_progress')}
              >
                <Play size={12} />
                开始
              </button>
            )}
            {task.reviewStatus === 'in_progress' && (
              <button
                className={`${ACTION} bg-primary text-primary-fg hover:opacity-90`}
                onClick={() => void setTaskReview(task.id, 'done')}
              >
                <CircleCheck size={12} />
                完成
              </button>
            )}
            {task.manual && (
              <button
                className="rounded-md p-1 text-faint opacity-0 transition-colors hover:bg-hover hover:text-bad group-hover:opacity-100"
                title="删除手动任务"
                onClick={() => {
                  if (window.confirm(`删除任务「${task.title}」？`)) void deleteTask(task.id)
                }}
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
        </div>

        {task.description && (
          <p className="mt-0.5 line-clamp-2 text-[12px] leading-[18px] text-muted">{task.description}</p>
        )}

        <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-faint">
          {showProject && (
            <>
              <span>{project?.name ?? '未归类'}</span>
              <span>·</span>
            </>
          )}
          <span>{SOURCE_LABEL[task.source]}</span>
          {!task.manual && task.sessionTitle && (
            <>
              <span>·</span>
              <button
                className="max-w-[220px] truncate transition-colors hover:text-link"
                onClick={() => openSession(task.sessionId)}
                title={`会话：${task.sessionTitle}`}
              >
                {task.sessionTitle}
              </button>
            </>
          )}
          {task.source !== 'manual' && (
            <>
              <span>·</span>
              <span className={task.harnessStatus === 'completed' ? 'text-ok/80' : ''}>
                {SOURCE_LABEL[task.source]} 自报 {HARNESS_STATUS_LABEL[task.harnessStatus]}
              </span>
            </>
          )}
          <span className="ml-auto tabular-nums">{formatTime(task.updatedAt)}</span>
        </div>
      </div>
    </div>
  )
}
