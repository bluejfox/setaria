import type { TaskItem } from '@shared/types'
import { projectById, useAppStore } from '@/store'
import { HARNESS_STATUS_LABEL, formatTime } from '@/lib/format'
import { columnStyle, dueMeta, isClosedStatus, priorityMeta } from '@/lib/task'
import { EditableTaskTitle } from './EditableTaskTitle'

export function TaskRow({ task, showProject = true }: { task: TaskItem; showProject?: boolean }) {
  const state = useAppStore((s) => s.state)
  const updateTask = useAppStore((s) => s.updateTask)
  const openTask = useAppStore((s) => s.openTask)
  const openSession = useAppStore((s) => s.openSession)

  if (!state) return null
  const project = projectById(state.projects, task.projectId)
  const style = columnStyle(state.taskColumns, task.statusId)
  const due = dueMeta(task.dueDate, isClosedStatus(task.statusId))
  const priority = priorityMeta(task.priority)

  return (
    <div
      className="group flex cursor-pointer items-start gap-3 px-3.5 py-2.5 transition-colors hover:bg-hover/40"
      onClick={() => openTask(task.id)}
    >
      <select
        value={task.statusId}
        onClick={(event) => event.stopPropagation()}
        onChange={(event) => void updateTask(task.id, { statusId: event.target.value })}
        className={`mt-px h-6 shrink-0 cursor-pointer appearance-none rounded-md px-1.5 text-[11.5px] font-medium outline-none transition-colors hover:bg-hover ${style.text}`}
        title="状态"
      >
        {state.taskColumns.map((column) => (
          <option key={column.id} value={column.id} className="bg-panel2 text-ink">
            {column.name}
          </option>
        ))}
      </select>

      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <div
            className="flex min-w-0 flex-1 items-center text-left text-[13px] font-medium leading-5 text-ink transition-colors hover:text-link"
          >
            <span className="mr-1.5 shrink-0 font-mono text-[11px] font-normal text-faint">#{task.number}</span>
            <EditableTaskTitle task={task} className="flex-1" />
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {priority && (
              <span className={`rounded border px-1.5 py-px text-[10px] font-semibold ${priority.cls}`}>
                {priority.label}
              </span>
            )}
            {due && <span className={`text-[11px] tabular-nums ${due.cls}`}>{due.label}</span>}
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
          {task.tags.map((tag) => (
            <span key={tag} className="rounded bg-panel2 px-1.5 py-px text-muted">
              {tag}
            </span>
          ))}
          <span>{task.origin === 'manual' ? '手动' : 'Claude Code'}</span>
          {task.origin === 'session' && task.sessionTitle && (
            <>
              <span>·</span>
              <button
                className="max-w-[200px] truncate transition-colors hover:text-link"
                onClick={(event) => {
                  event.stopPropagation()
                  openSession(task.sessionId)
                }}
                title={`会话：${task.sessionTitle}`}
              >
                {task.sessionTitle}
              </button>
            </>
          )}
          {task.origin === 'session' && (
            <>
              <span>·</span>
              <span className={task.harnessStatus === 'completed' ? 'text-ok/80' : ''}>
                自报 {HARNESS_STATUS_LABEL[task.harnessStatus]}
              </span>
            </>
          )}
          <span className="ml-auto tabular-nums">{formatTime(task.updatedAt)}</span>
        </div>
      </div>
    </div>
  )
}
