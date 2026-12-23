import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Kanban, List, Loader2, Plus, Search, SlidersHorizontal, Trash2, X } from 'lucide-react'
import type { Project, TaskColumn, TaskColumnTone, TaskItem } from '@shared/types'
import { useAppStore } from '@/store'
import { formatTime } from '@/lib/format'
import { EditableTaskTitle } from '@/components/EditableTaskTitle'
import { PRIORITY_OPTIONS, TONE_META, TONE_OPTIONS, dueMeta, isClosedStatus, priorityMeta } from '@/lib/task'

export function TasksView() {
  const state = useAppStore((s) => s.state)
  const taskView = useAppStore((s) => s.taskView)
  const setTaskView = useAppStore((s) => s.setTaskView)
  const statusFilter = useAppStore((s) => s.taskStatusFilter)
  const setStatusFilter = useAppStore((s) => s.setTaskStatusFilter)
  const updateTask = useAppStore((s) => s.updateTask)
  const openTask = useAppStore((s) => s.openTask)
  const [query, setQuery] = useState('')
  const [projectFilter, setProjectFilter] = useState('all')
  const [priorityFilter, setPriorityFilter] = useState('all')
  const [tagFilter, setTagFilter] = useState('all')
  const [columnsOpen, setColumnsOpen] = useState(false)
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null)
  const [dragOverColumn, setDragOverColumn] = useState<string | null>(null)

  const allTags = useMemo(() => {
    const tags = new Set<string>()
    for (const task of state?.tasks ?? []) for (const tag of task.tags) tags.add(tag)
    return [...tags].sort((a, b) => a.localeCompare(b))
  }, [state?.tasks])

  if (!state) return null
  const { tasks, taskColumns, projects, taskSources } = state
  const needle = query.trim().toLowerCase()

  const filtered = tasks.filter((task) => {
    if (statusFilter !== 'all' && task.statusId !== statusFilter) return false
    if (projectFilter === '__none__') {
      if (task.projectId) return false
    } else if (projectFilter !== 'all' && task.projectId !== projectFilter) {
      return false
    }
    if (priorityFilter === 'none') {
      if (task.priority) return false
    } else if (priorityFilter !== 'all' && task.priority !== priorityFilter) {
      return false
    }
    if (tagFilter !== 'all' && !task.tags.includes(tagFilter)) return false
    if (needle) {
      const projectName = projects.find((project) => project.id === task.projectId)?.name ?? ''
      const haystack = `#${task.number} ${task.title} ${task.description} ${task.tags.join(' ')} ${projectName} ${task.sessionTitle}`
      if (!haystack.toLowerCase().includes(needle)) return false
    }
    return true
  })

  const tasksForColumn = (columnId: string) =>
    filtered
      .filter((task) => task.statusId === columnId)
      .sort((a, b) => a.order - b.order || a.number - b.number)

  const handleDropOnColumn = async (columnId: string, event: React.DragEvent) => {
    event.preventDefault()
    const taskId = event.dataTransfer.getData('text/task-id') || draggingTaskId
    setDragOverColumn(null)
    setDraggingTaskId(null)
    if (!taskId) return
    const task = tasks.find((item) => item.id === taskId)
    if (!task || task.statusId === columnId) return
    await updateTask(taskId, { statusId: columnId })
  }

  return (
    <div className="mx-auto flex max-w-[1180px] flex-col gap-4 px-6 py-5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-0.5 rounded-md border border-line bg-panel p-0.5">
          <button
            onClick={() => setTaskView('list')}
            className={`flex h-6 items-center gap-1.5 rounded px-2 text-[12px] transition-colors ${
              taskView === 'list' ? 'bg-hover text-ink' : 'text-faint hover:text-ink'
            }`}
          >
            <List size={12} />
            列表
          </button>
          <button
            onClick={() => setTaskView('board')}
            className={`flex h-6 items-center gap-1.5 rounded px-2 text-[12px] transition-colors ${
              taskView === 'board' ? 'bg-hover text-ink' : 'text-faint hover:text-ink'
            }`}
          >
            <Kanban size={12} />
            看板
          </button>
        </div>

        <select
          className="h-7 rounded-md border border-line bg-panel px-2 text-[12px] text-muted outline-none focus:border-line-strong"
          value="local"
          onChange={() => undefined}
          title="任务来源"
        >
          {taskSources.map((source) => (
            <option key={source.id} value={source.id} disabled={!source.available}>
              {source.label}
              {source.available ? '' : '（后续支持）'}
            </option>
          ))}
        </select>

        <div className="relative w-[200px]">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
          <input
            className="h-7 w-full rounded-md border border-line bg-panel pl-7 pr-2.5 text-[12px] text-ink outline-none placeholder:text-faint focus:border-line-strong"
            placeholder="搜索任务标题、标签、编号…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <select
            className="h-7 rounded-md border border-line bg-panel px-2 text-[12px] text-muted outline-none focus:border-line-strong"
            value={projectFilter}
            onChange={(event) => setProjectFilter(event.target.value)}
            title="按项目筛选"
          >
            <option value="all">全部项目</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
            <option value="__none__">未归类</option>
          </select>
          <select
            className="h-7 rounded-md border border-line bg-panel px-2 text-[12px] text-muted outline-none focus:border-line-strong"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            title="按状态筛选"
          >
            <option value="all">全部状态</option>
            {taskColumns.map((column) => (
              <option key={column.id} value={column.id}>
                {column.name}
              </option>
            ))}
          </select>
          <select
            className="h-7 rounded-md border border-line bg-panel px-2 text-[12px] text-muted outline-none focus:border-line-strong"
            value={priorityFilter}
            onChange={(event) => setPriorityFilter(event.target.value)}
            title="按优先级筛选"
          >
            <option value="all">全部优先级</option>
            {PRIORITY_OPTIONS.filter((option) => option.value).map((option) => (
              <option key={option.label} value={option.value as string}>
                {option.label}
              </option>
            ))}
            <option value="none">无优先级</option>
          </select>
          {allTags.length > 0 && (
            <select
              className="h-7 rounded-md border border-line bg-panel px-2 text-[12px] text-muted outline-none focus:border-line-strong"
              value={tagFilter}
              onChange={(event) => setTagFilter(event.target.value)}
              title="按标签筛选"
            >
              <option value="all">全部标签</option>
              {allTags.map((tag) => (
                <option key={tag} value={tag}>
                  {tag}
                </option>
              ))}
            </select>
          )}
          <button
            className="flex h-7 items-center gap-1.5 rounded-md border border-line px-2 text-[12px] text-muted transition-colors hover:bg-hover hover:text-ink"
            onClick={() => setColumnsOpen(true)}
          >
            <SlidersHorizontal size={12} />
            列配置
          </button>
          <span className="ml-1 text-[11.5px] tabular-nums text-faint">{filtered.length}</span>
        </div>
      </div>

      {state.analysisRunning && (
        <div className="flex items-center gap-1.5 text-[11.5px] text-faint">
          <Loader2 size={12} className="animate-spin" />
          正在分析本月会话{state.analysisPending > 0 ? `（剩余 ${state.analysisPending} 个）` : ''}…
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-line bg-panel px-4 py-14 text-center">
          <div className="text-[12.5px] text-muted">
            {tasks.length === 0 ? '还没有任务' : '没有符合筛选条件的任务'}
          </div>
          <div className="mt-1 text-[11.5px] text-faint">
            {tasks.length === 0 ? '用顶部「新建任务」创建，或从 Claude Code 会话提取' : '调整筛选条件或搜索关键词'}
          </div>
        </div>
      ) : taskView === 'list' ? (
        <ListView
          columns={taskColumns}
          filtered={filtered}
          projects={projects}
          openTask={openTask}
          statusFilter={statusFilter}
        />
      ) : (
        <BoardView
          columns={taskColumns}
          tasksForColumn={tasksForColumn}
          projects={projects}
          openTask={openTask}
          draggingTaskId={draggingTaskId}
          dragOverColumn={dragOverColumn}
          setDraggingTaskId={setDraggingTaskId}
          onDragOverColumn={setDragOverColumn}
          onDropColumn={handleDropOnColumn}
        />
      )}

      {columnsOpen && <ColumnsDialog onClose={() => setColumnsOpen(false)} />}
    </div>
  )
}

function ListView({
  columns,
  filtered,
  projects,
  openTask,
  statusFilter
}: {
  columns: TaskColumn[]
  filtered: TaskItem[]
  projects: Project[]
  openTask: (taskId: string) => void
  statusFilter: string
}) {
  return (
    <div className="flex flex-col gap-5">
      {columns.map((column) => {
        const columnTasks = filtered
          .filter((task) => task.statusId === column.id)
          .sort((a, b) => a.order - b.order || a.number - b.number)
        if (columnTasks.length === 0 && statusFilter !== column.id) return null
        const tone = TONE_META[column.tone]
        return (
          <section key={column.id}>
            <div className="mb-1.5 flex items-center gap-2 px-0.5 text-[11px]">
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${tone.dot}`} />
              <span className={`font-medium ${tone.text}`}>{column.name}</span>
              <span className="tabular-nums text-faint">{columnTasks.length}</span>
            </div>
            {columnTasks.length === 0 ? (
              <div className="rounded-lg border border-line bg-panel px-3.5 py-4 text-[12px] text-faint">
                该状态暂无任务
              </div>
            ) : (
              <div className="overflow-hidden rounded-lg border border-line bg-panel">
                <div className="hidden items-center gap-3 border-b border-line bg-frame/50 px-3.5 py-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-faint md:flex">
                  <span className="min-w-0 flex-1">任务</span>
                  <span className="w-14 shrink-0">优先级</span>
                  <span className="w-36 shrink-0">标签</span>
                  <span className="w-24 shrink-0">截止日期</span>
                  <span className="w-28 shrink-0">项目</span>
                </div>
                {columnTasks.map((task) => (
                  <TaskListRow
                    key={task.id}
                    task={task}
                    projectName={projects.find((project) => project.id === task.projectId)?.name ?? '未归类'}
                    onOpen={() => openTask(task.id)}
                  />
                ))}
              </div>
            )}
          </section>
        )
      })}
    </div>
  )
}

function TaskListRow({
  task,
  projectName,
  onOpen
}: {
  task: TaskItem
  projectName: string
  onOpen: () => void
}) {
  const priority = priorityMeta(task.priority)
  const due = dueMeta(task.dueDate, isClosedStatus(task.statusId))
  return (
    <div
      className="flex w-full cursor-pointer items-start gap-3 border-b border-line/70 px-3.5 py-2.5 text-left transition-colors last:border-b-0 hover:bg-hover/40"
      onClick={onOpen}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="shrink-0 font-mono text-[11px] text-faint">#{task.number}</span>
          <EditableTaskTitle task={task} className="min-w-0 flex-1 text-[13px] font-medium text-ink" />
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-faint">
          {task.origin === 'session' && task.sessionTitle && (
            <span className="max-w-[260px] truncate">来自：{task.sessionTitle}</span>
          )}
          {task.description && (
            <span className="max-w-[420px] truncate text-muted">{task.description}</span>
          )}
          <span className="shrink-0 text-faint">更新于 {formatTime(task.updatedAt)}</span>
        </div>
      </div>
      <div className="flex w-14 shrink-0 items-center pt-0.5">
        {priority ? (
          <span className={`rounded border px-1.5 py-px text-[10px] font-semibold ${priority.cls}`}>
            {priority.label}
          </span>
        ) : (
          <span className="text-[11px] text-faint">—</span>
        )}
      </div>
      <div className="flex w-36 shrink-0 flex-wrap items-center gap-1 pt-0.5">
        {task.tags.slice(0, 3).map((tag) => (
          <span key={tag} className="max-w-[64px] truncate rounded bg-panel2 px-1.5 py-px text-[10.5px] text-muted">
            {tag}
          </span>
        ))}
        {task.tags.length > 3 && <span className="text-[10.5px] text-faint">+{task.tags.length - 3}</span>}
        {task.tags.length === 0 && <span className="text-[11px] text-faint">—</span>}
      </div>
      <div className="w-24 shrink-0 pt-0.5 text-[11px] tabular-nums">
        {due ? <span className={due.cls}>{due.label}</span> : <span className="text-faint">—</span>}
      </div>
      <div className="w-28 shrink-0 truncate pt-0.5 text-[11px] text-muted">{projectName}</div>
    </div>
  )
}

export function BoardView({
  columns,
  tasksForColumn,
  projects,
  openTask,
  draggingTaskId,
  dragOverColumn,
  setDraggingTaskId,
  onDragOverColumn,
  onDropColumn
}: {
  columns: TaskColumn[]
  tasksForColumn: (columnId: string) => TaskItem[]
  projects: Project[]
  openTask: (taskId: string) => void
  draggingTaskId: string | null
  dragOverColumn: string | null
  setDraggingTaskId: (taskId: string | null) => void
  onDragOverColumn: (columnId: string | null) => void
  onDropColumn: (columnId: string, event: React.DragEvent) => Promise<void>
}) {
  return (
    <div className="flex min-h-0 gap-3 overflow-x-auto pb-2">
      {columns.map((column) => {
        const columnTasks = tasksForColumn(column.id)
        const tone = TONE_META[column.tone]
        const over = dragOverColumn === column.id
        return (
          <div
            key={column.id}
            className={`flex max-h-[calc(100vh-200px)] w-[286px] shrink-0 flex-col rounded-lg border bg-panel transition-colors ${
              over ? 'border-line-strong bg-hover/20' : 'border-line'
            }`}
            onDragOver={(event) => {
              event.preventDefault()
              event.dataTransfer.dropEffect = 'move'
              if (dragOverColumn !== column.id) onDragOverColumn(column.id)
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                onDragOverColumn(null)
              }
            }}
            onDrop={(event) => void onDropColumn(column.id, event)}
          >
            <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line px-3 text-[12px]">
              <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
              <span className={`font-medium ${tone.text}`}>{column.name}</span>
              <span className="text-[11px] tabular-nums text-faint">{columnTasks.length}</span>
            </div>
            <div className="flex min-h-[96px] flex-1 flex-col gap-2 overflow-y-auto p-2">
              {columnTasks.length === 0 ? (
                <div className="flex flex-1 items-center justify-center rounded-md border border-dashed border-line px-3 py-6 text-center text-[11.5px] text-faint">
                  拖拽任务到这里
                </div>
              ) : (
                columnTasks.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    projectName={projects.find((project) => project.id === task.projectId)?.name ?? '未归类'}
                    dragging={draggingTaskId === task.id}
                    onOpen={() => openTask(task.id)}
                    onDragStart={(event) => {
                      event.dataTransfer.setData('text/task-id', task.id)
                      event.dataTransfer.effectAllowed = 'move'
                      setDraggingTaskId(task.id)
                    }}
                    onDragEnd={() => {
                      setDraggingTaskId(null)
                      onDragOverColumn(null)
                    }}
                  />
                ))
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function TaskCard({
  task,
  projectName,
  dragging,
  onOpen,
  onDragStart,
  onDragEnd
}: {
  task: TaskItem
  projectName: string
  dragging: boolean
  onOpen: () => void
  onDragStart: (event: React.DragEvent) => void
  onDragEnd: () => void
}) {
  const priority = priorityMeta(task.priority)
  const due = dueMeta(task.dueDate, isClosedStatus(task.statusId))
  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={onOpen}
      className={`cursor-grab rounded-lg border border-line/80 bg-frame/60 px-2.5 py-2 transition-all hover:border-line-strong hover:bg-frame active:cursor-grabbing ${
        dragging ? 'opacity-50' : ''
      }`}
    >
      <div className="flex items-start gap-2">
        <span className="shrink-0 font-mono text-[10.5px] text-faint">#{task.number}</span>
        <EditableTaskTitle task={task} className="min-w-0 flex-1 text-[12.5px] font-medium leading-[18px] text-ink" />
        {priority && (
          <span className={`shrink-0 rounded border px-1 py-px text-[9.5px] font-semibold ${priority.cls}`}>
            {priority.label}
          </span>
        )}
      </div>
      {task.tags.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {task.tags.slice(0, 4).map((tag) => (
            <span key={tag} className="max-w-[96px] truncate rounded bg-panel2 px-1.5 py-px text-[10.5px] text-muted">
              {tag}
            </span>
          ))}
          {task.tags.length > 4 && <span className="text-[10.5px] text-faint">+{task.tags.length - 4}</span>}
        </div>
      )}
      <div className="mt-1.5 flex items-center gap-2 text-[10.5px] text-faint">
        <span className="truncate">{projectName}</span>
        {task.origin === 'session' && <span className="shrink-0 text-muted">Claude 提取</span>}
        <span className="ml-auto flex shrink-0 items-center gap-1.5">
          {due && <span className={`tabular-nums ${due.cls}`}>{due.label}</span>}
          <span className="tabular-nums text-faint" title="最后更新时间">
            更新 {formatTime(task.updatedAt)}
          </span>
        </span>
      </div>
    </div>
  )
}

function ColumnsDialog({ onClose }: { onClose: () => void }) {
  const state = useAppStore((s) => s.state)
  const saveTaskColumns = useAppStore((s) => s.saveTaskColumns)
  const [columns, setColumns] = useState<TaskColumn[]>(
    () => (state?.taskColumns ?? []).map((column) => ({ ...column }))
  )
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const tasks = state?.tasks ?? []

  const updateColumn = (index: number, patch: Partial<TaskColumn>) => {
    setColumns((prev) => prev.map((column, i) => (i === index ? { ...column, ...patch } : column)))
  }

  const moveColumn = (index: number, delta: number) => {
    const target = index + delta
    if (target < 0 || target >= columns.length) return
    setColumns((prev) => {
      const next = [...prev]
      const [item] = next.splice(index, 1)
      next.splice(target, 0, item)
      return next
    })
  }

  const removeColumn = (index: number) => {
    const column = columns[index]
    if (columns.length <= 1) return
    const count = tasks.filter((task) => task.statusId === column.id).length
    if (count > 0 && !window.confirm(`删除列「${column.name}」？该列的 ${count} 个任务会移到第一列。`)) return
    setColumns((prev) => prev.filter((_, i) => i !== index))
  }

  const addColumn = () => {
    setColumns((prev) => [
      ...prev,
      { id: `col-${Date.now().toString(36)}`, name: '新列', tone: 'muted' as TaskColumnTone }
    ])
  }

  const submit = async () => {
    if (columns.length === 0) return
    setSaving(true)
    const ok = await saveTaskColumns(
      columns.map((column) => ({ ...column, name: column.name.trim() || '未命名列' }))
    )
    setSaving(false)
    if (ok) onClose()
  }

  const invalid = columns.length === 0 || columns.some((column) => !column.name.trim())

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-6" onClick={onClose}>
      <div
        className="w-[520px] max-w-full rounded-lg border border-line bg-panel p-4 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-1 flex items-center justify-between">
          <h2 className="text-[13.5px] font-medium text-ink">配置状态列</h2>
          <button
            className="rounded-md p-1 text-faint transition-colors hover:bg-hover hover:text-ink"
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </div>
        <p className="mb-3 text-[11.5px] leading-4 text-faint">
          列表与看板按这些列分组；可拖动排序。删除列时，该列任务会移到第一列。
        </p>

        <div className="flex flex-col gap-1.5">
          {columns.map((column, index) => {
            const count = tasks.filter((task) => task.statusId === column.id).length
            return (
              <div
                key={column.id}
                draggable
                onDragStart={(event) => {
                  setDragIndex(index)
                  event.dataTransfer.effectAllowed = 'move'
                }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault()
                  if (dragIndex === null || dragIndex === index) return
                  setColumns((prev) => {
                    const next = [...prev]
                    const [item] = next.splice(dragIndex, 1)
                    next.splice(index, 0, item)
                    return next
                  })
                  setDragIndex(null)
                }}
                onDragEnd={() => setDragIndex(null)}
                className={`flex items-center gap-1.5 rounded-md border border-line bg-frame/50 px-2 py-1.5 ${
                  dragIndex === index ? 'opacity-60' : ''
                }`}
              >
                <span className="cursor-grab px-1 text-faint" title="拖动排序">
                  ⋮⋮
                </span>
                <select
                  className="h-6 rounded border border-line bg-panel px-1 text-[11px] text-muted outline-none"
                  value={column.tone}
                  onChange={(event) =>
                    updateColumn(index, { tone: event.target.value as TaskColumnTone })
                  }
                  title="列颜色"
                >
                  {TONE_OPTIONS.map((tone) => (
                    <option key={tone} value={tone}>
                      {TONE_META[tone].option}
                    </option>
                  ))}
                </select>
                <input
                  className="h-6 min-w-0 flex-1 rounded border border-line bg-panel px-2 text-[12px] text-ink outline-none focus:border-line-strong"
                  value={column.name}
                  onChange={(event) => updateColumn(index, { name: event.target.value })}
                />
                <span className="w-10 shrink-0 text-right text-[10.5px] tabular-nums text-faint">{count} 个</span>
                <button
                  className="rounded p-1 text-faint hover:bg-hover hover:text-ink disabled:opacity-30"
                  onClick={() => moveColumn(index, -1)}
                  disabled={index === 0}
                  title="上移"
                >
                  <ArrowUp size={12} />
                </button>
                <button
                  className="rounded p-1 text-faint hover:bg-hover hover:text-ink disabled:opacity-30"
                  onClick={() => moveColumn(index, 1)}
                  disabled={index === columns.length - 1}
                  title="下移"
                >
                  <ArrowDown size={12} />
                </button>
                <button
                  className="rounded p-1 text-faint hover:bg-hover hover:text-bad disabled:opacity-30"
                  onClick={() => removeColumn(index)}
                  disabled={columns.length <= 1}
                  title="删除列"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            )
          })}
        </div>

        <button
          className="mt-2 inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2.5 text-[12px] text-muted transition-colors hover:bg-hover hover:text-ink"
          onClick={addColumn}
        >
          <Plus size={12} />
          添加列
        </button>

        <div className="mt-4 flex justify-end gap-2">
          <button
            className="h-7 rounded-md px-2.5 text-[12px] text-muted transition-colors hover:bg-hover hover:text-ink"
            onClick={onClose}
          >
            取消
          </button>
          <button
            className="h-7 rounded-md bg-primary px-2.5 text-[12px] font-medium text-primary-fg transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            disabled={invalid || saving}
            onClick={() => void submit()}
          >
            {saving ? '保存中…' : '保存'}
          </button>
        </div>
      </div>
    </div>
  )
}
