import { memo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check } from 'lucide-react'
import type { TaskColumn, TaskItem } from '@shared/types'
import { useAppStore } from '@/store'
import { HARNESS_STATUS_LABEL, formatTime } from '@/lib/format'
import { columnStyle, dueMeta, isClosedStatus, priorityMeta } from '@/lib/task'
import { EditableTaskTitle } from './EditableTaskTitle'

function TaskStatusMenu({
  task,
  columns,
  className
}: {
  task: TaskItem
  columns: TaskColumn[]
  className: string
}) {
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null)

  return (
    <div
      className="shrink-0"
      onClick={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
    >
      <button
        className={`inline-flex h-6 items-center rounded-md px-1.5 text-[11.5px] font-medium transition-colors hover:bg-hover ${className}`}
        title="状态"
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect()
          setPosition(position ? null : { left: rect.left, top: rect.bottom + 4 })
        }}
      >
        {columns.find((column) => column.id === task.statusId)?.name ?? task.statusId}
      </button>
      {position &&
        createPortal(
          <>
            <div className="fixed inset-0 z-[80]" onClick={() => setPosition(null)} />
            <div
              className="fixed z-[90] min-w-[132px] rounded-lg border border-line-strong bg-panel2 p-1 shadow-[0_16px_36px_rgba(0,0,0,0.45)]"
              style={{ left: position.left, top: position.top }}
            >
              {columns.map((column) => {
                const optionStyle = columnStyle(columns, column.id)
                const active = column.id === task.statusId
                return (
                  <button
                    key={column.id}
                    className="flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-[12px] text-muted transition-colors hover:bg-hover hover:text-ink"
                    onClick={() => {
                      setPosition(null)
                      if (!active) void useAppStore.getState().updateTask(task.id, { statusId: column.id })
                    }}
                  >
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${optionStyle.dot}`} />
                    <span className={`min-w-0 flex-1 truncate ${optionStyle.text}`}>{column.name}</span>
                    {active && <Check size={12} className="shrink-0 text-faint" />}
                  </button>
                )
              })}
            </div>
          </>,
          document.body
        )}
    </div>
  )
}

export const TaskRow = memo(function TaskRow({
  task,
  columns,
  projectName,
  showProject = true
}: {
  task: TaskItem
  columns: TaskColumn[]
  projectName?: string
  showProject?: boolean
}) {
  const style = columnStyle(columns, task.statusId)
  const due = dueMeta(task.dueDate, isClosedStatus(task.statusId))
  const priority = priorityMeta(task.priority)
  const openTask = () => useAppStore.getState().openTask(task.id)
  const openSession = () => useAppStore.getState().openSession(task.sessionId)

  return (
    <div
      className="group flex cursor-pointer items-start gap-3 px-3.5 py-2.5 transition-colors hover:bg-hover/40"
      onClick={openTask}
    >
      <TaskStatusMenu task={task} columns={columns} className={style.text} />

      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <div className="flex min-w-0 flex-1 items-center text-left text-[13px] font-medium leading-5 text-ink transition-colors hover:text-link">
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
              <span>{projectName ?? '未归类'}</span>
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
                  openSession()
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
})
