import { useState } from 'react'
import { Pencil } from 'lucide-react'
import type { TaskItem } from '@shared/types'
import { useAppStore } from '@/store'

export function EditableTaskTitle({
  task,
  className,
  onEditingChange
}: {
  task: TaskItem
  className?: string
  onEditingChange?: (editing: boolean) => void
}) {
  const updateTask = useAppStore((s) => s.updateTask)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(task.title)

  const start = () => {
    setDraft(task.title)
    setEditing(true)
    onEditingChange?.(true)
  }

  const finish = (save: boolean) => {
    if (save) {
      const value = draft.trim()
      if (value && value !== task.title) void updateTask(task.id, { title: value })
    }
    setEditing(false)
    onEditingChange?.(false)
  }

  if (editing) {
    return (
      <input
        autoFocus
        className={`min-w-0 flex-1 rounded border border-line-strong bg-frame px-1 text-[13px] font-medium leading-5 text-ink outline-none ${className ?? ''}`}
        value={draft}
        onClick={(event) => event.stopPropagation()}
        onMouseDown={(event) => event.stopPropagation()}
        onDragStart={(event) => event.stopPropagation()}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => finish(true)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            finish(true)
          } else if (event.key === 'Escape') {
            event.preventDefault()
            finish(false)
          }
        }}
        placeholder="任务名称"
      />
    )
  }

  return (
    <span className={`group/title inline-flex min-w-0 max-w-full items-center gap-1 ${className ?? ''}`}>
      <span className="min-w-0 truncate">{task.title}</span>
      <button
        className="shrink-0 rounded p-0.5 text-faint opacity-0 transition-opacity hover:bg-hover hover:text-ink group-hover/title:opacity-100 focus:opacity-100"
        title="修改名称"
        onClick={(event) => {
          event.stopPropagation()
          start()
        }}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <Pencil size={11} />
      </button>
    </span>
  )
}
