import { useEffect, useRef, useState } from 'react'
import { Archive, FileDiff, Folder, FolderOpen, Kanban, List, MessageSquare, Pencil, Plus, RotateCcw, SquareTerminal, Trash2 } from 'lucide-react'
import type { Project } from '@shared/types'
import { projectById, useAppStore } from '@/store'
import { TaskRow } from '@/components/TaskRow'
import { SessionList } from '@/components/SessionList'
import { BoardView } from '@/views/TasksView'
import { ListSearchBar } from '@/components/ListSearchBar'
import { VirtualTaskList } from '@/components/VirtualTaskList'
import { isClosedStatus } from '@/lib/task'
import { formatBytes, formatTime } from '@/lib/format'

export type ProjectTab = 'all' | 'unconfirmed' | 'open' | 'done' | 'cancelled' | 'sessions' | 'archived'

const BTN =
  'inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2.5 text-[12px] text-muted transition-colors hover:bg-hover hover:text-ink'

const SESSION_FILTERS = [
  { id: 'withTasks', label: '有任务' },
  { id: 'unconfirmed', label: '有待确认任务' },
  { id: 'open', label: '有未完成任务' },
  { id: 'commits', label: '有 Git 提交' },
  { id: 'changes', label: '有改动文件' }
] as const

type SessionFilterId = (typeof SESSION_FILTERS)[number]['id']

const TASK_FILTERS = [
  { id: 'withPriority', label: '有优先级' },
  { id: 'withDueDate', label: '有截止日期' },
  { id: 'withTags', label: '有标签' },
  { id: 'withComments', label: '有评论' },
  { id: 'withSession', label: '关联会话' }
] as const

type TaskFilterId = (typeof TASK_FILTERS)[number]['id']

export function ProjectView({
  initialTab = 'all',
  onEditProject,
  onNewTask
}: {
  initialTab?: ProjectTab
  onEditProject: (project: Project) => void
  onNewTask: () => void
}) {
  const state = useAppStore((s) => s.state)
  const projectId = useAppStore((s) => s.projectId)
  const view = useAppStore((s) => s.view)
  const sessionsPage = view === 'sessions'
  const setView = useAppStore((s) => s.setView)
  const removeProject = useAppStore((s) => s.removeProject)
  const openAcpTab = useAppStore((s) => s.openAcpTab)
  const openTerminalTab = useAppStore((s) => s.openTerminalTab)
  const openChangesTab = useAppStore((s) => s.openChangesTab)
  const notify = useAppStore((s) => s.notify)
  const restoreSession = useAppStore((s) => s.restoreSession)
  const deleteSession = useAppStore((s) => s.deleteSession)
  const taskView = useAppStore((s) => s.taskView)
  const setTaskView = useAppStore((s) => s.setTaskView)
  const updateTask = useAppStore((s) => s.updateTask)
  const openTask = useAppStore((s) => s.openTask)
  const [tab, setTab] = useState<ProjectTab>(initialTab)
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null)
  const [dragOverColumn, setDragOverColumn] = useState<string | null>(null)
  const [sessionQuery, setSessionQuery] = useState('')
  const [sessionFilters, setSessionFilters] = useState<Set<SessionFilterId>>(new Set())
  const [taskQuery, setTaskQuery] = useState('')
  const [taskFilters, setTaskFilters] = useState<Set<TaskFilterId>>(new Set())
  const searchRef = useRef<HTMLInputElement>(null)
  const taskSearchRef = useRef<HTMLInputElement>(null)
  const project = projectById(state?.projects ?? [], projectId)

  useEffect(() => {
    setTab(initialTab)
    setDraggingTaskId(null)
    setDragOverColumn(null)
    setSessionQuery('')
    setSessionFilters(new Set())
    setTaskQuery('')
    setTaskFilters(new Set())
  }, [project?.id, initialTab])

  useEffect(() => {
    const targetRef = sessionsPage ? searchRef : taskSearchRef
    if (!targetRef) return
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        targetRef.current?.focus()
        targetRef.current?.select()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [sessionsPage, taskView])

  if (!state || !project) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-20 text-center">
        <div className="text-[13px] text-muted">项目不存在或已被删除</div>
        <button className={BTN} onClick={() => setView('dashboard')}>
          返回总览
        </button>
      </div>
    )
  }

  const projectTasks = state.tasks.filter((task) => task.projectId === project.id)
  const doneTasks = projectTasks.filter((task) => task.statusId === 'done')
  const sessions = state.sessions.filter((session) => session.projectId === project.id)
  const unconfirmedTasks = projectTasks.filter((task) => task.statusId === 'unconfirmed')
  const openTasks = projectTasks.filter(
    (task) => task.statusId !== 'unconfirmed' && !isClosedStatus(task.statusId)
  )
  const cancelledTasks = projectTasks.filter((task) => task.statusId === 'cancelled')
  const archivedForProject = state.archivedSessions.filter(
    (record) =>
      record.cwd &&
      project.repoPaths.some((path) => record.cwd === path || record.cwd.startsWith(`${path}/`))
  )
  const activeTasks = [...projectTasks].sort((a, b) => a.order - b.order || a.number - b.number)
  const tasksForTab =
    tab === 'unconfirmed'
      ? unconfirmedTasks
      : tab === 'open'
        ? openTasks
        : tab === 'done'
          ? doneTasks
          : tab === 'cancelled'
            ? cancelledTasks
            : activeTasks
  const taskTokens = taskQuery.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const matchesTaskFilters = (task: (typeof projectTasks)[number]) => {
    if (taskFilters.has('withPriority') && !task.priority) return false
    if (taskFilters.has('withDueDate') && !task.dueDate) return false
    if (taskFilters.has('withTags') && task.tags.length === 0) return false
    if (taskFilters.has('withComments') && task.comments.length === 0) return false
    if (taskFilters.has('withSession') && !task.sessionId) return false
    if (taskTokens.length === 0) return true
    const haystack = [
      `#${task.number}`,
      task.title,
      task.description,
      task.tags.join(' '),
      task.priority ?? '',
      task.dueDate ?? '',
      task.sessionTitle,
      task.origin === 'manual' ? '手动' : 'Claude Code',
      task.comments.map((comment) => comment.text).join(' ')
    ]
      .join(' ')
      .toLowerCase()
    return taskTokens.every((token) => haystack.includes(token))
  }
  const filteredTasks = tasksForTab.filter(matchesTaskFilters)
  const filteredBoardTasks = activeTasks.filter(matchesTaskFilters)
  const taskFilterActive = taskTokens.length > 0 || taskFilters.size > 0

  const taskTabs: Array<{ id: ProjectTab; label: string; count: number }> = [
    { id: 'all', label: '所有', count: projectTasks.length },
    { id: 'unconfirmed', label: '待确认', count: unconfirmedTasks.length },
    { id: 'open', label: '未完成', count: openTasks.length },
    { id: 'done', label: '已完成', count: doneTasks.length },
    ...(cancelledTasks.length > 0 ? [{ id: 'cancelled' as ProjectTab, label: '已取消', count: cancelledTasks.length }] : [])
  ]
  const sessionTabs: Array<{ id: ProjectTab; label: string; count: number }> = [
    { id: 'sessions', label: '会话', count: sessions.length },
    { id: 'archived', label: '已归档', count: archivedForProject.length }
  ]

  const tasksForColumn = (columnId: string) =>
    filteredBoardTasks
      .filter((task) => task.statusId === columnId)
      .sort((a, b) => a.order - b.order || a.number - b.number)

  const handleDropOnColumn = async (columnId: string, event: React.DragEvent) => {
    event.preventDefault()
    const taskId = event.dataTransfer.getData('text/task-id') || draggingTaskId
    setDragOverColumn(null)
    setDraggingTaskId(null)
    if (!taskId) return
    const task = projectTasks.find((item) => item.id === taskId)
    if (!task || task.statusId === columnId) return
    await updateTask(taskId, { statusId: columnId })
  }

  const sessionTokens = sessionQuery.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const matchesSessionTokens = (haystack: string) =>
    sessionTokens.length === 0 || sessionTokens.every((token) => haystack.includes(token))
  const sessionTaskTitles = new Map<string, string>()
  for (const task of state.tasks) {
    if (!task.sessionId) continue
    sessionTaskTitles.set(task.sessionId, `${sessionTaskTitles.get(task.sessionId) ?? ''} ${task.title}`)
  }
  const filteredSessions = sessions.filter((session) => {
    if (sessionFilters.has('withTasks') && session.taskTotal === 0) return false
    if (sessionFilters.has('unconfirmed') && session.taskUnconfirmed === 0) return false
    if (sessionFilters.has('open') && session.taskOpen === 0) return false
    if (sessionFilters.has('commits') && (session.commits?.length ?? 0) === 0) return false
    if (sessionFilters.has('changes') && (session.changedFiles?.length ?? 0) === 0) return false
    if (sessionTokens.length === 0) return true
    const haystack = [
      session.title,
      session.firstPrompt,
      session.cwd,
      session.gitBranch ?? '',
      session.summary ?? '',
      session.model ?? '',
      sessionTaskTitles.get(session.id) ?? '',
      (session.branches ?? []).join(' '),
      (session.commits ?? [])
        .map((commit) => `${commit.hash} ${commit.subject} ${commit.branch} ${commit.repoName ?? ''}`)
        .join(' '),
      (session.changedFiles ?? []).map((file) => file.path).join(' ')
    ]
      .join(' ')
      .toLowerCase()
    return matchesSessionTokens(haystack)
  })
  const filteredArchived = archivedForProject.filter((record) => {
    if (sessionTokens.length === 0) return true
    return matchesSessionTokens(
      `${record.title} ${record.cwd} ${record.summary ?? ''}`.toLowerCase()
    )
  })

  const launchChat = () => {
    const cwd = project.repoPaths[0]
    if (!cwd) {
      notify('请先在项目设置里填写仓库路径', 'error')
      return
    }
    void openAcpTab({ cwd, title: `Claude Code · ${project.name}`, projectId: project.id })
  }

  const launchTerminal = () => {
    const cwd = project.repoPaths[0]
    if (!cwd) {
      notify('请先在项目设置里填写仓库路径', 'error')
      return
    }
    void openTerminalTab({ cwd, title: `Claude Code · ${project.name}`, projectId: project.id })
  }

  const launchChanges = () => {
    const cwd = project.repoPaths[0]
    if (!cwd) {
      notify('请先在项目设置里填写仓库路径', 'error')
      return
    }
    openChangesTab({ cwd, title: `改动 · ${project.name}`, projectId: project.id })
  }

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col gap-4 overflow-hidden px-[10px] py-5">
      <section className="rounded-lg border border-line bg-panel p-4">
        <div className="flex items-start gap-3">
          <Folder size={16} strokeWidth={1.8} className="mt-1 shrink-0 text-muted" />
          <div className="min-w-0 flex-1">
            <h1 className="text-[16px] font-semibold leading-6 text-ink">{project.name}</h1>
            <div className="mt-1 flex flex-col gap-0.5">
              {project.repoPaths.length === 0 && (
                <span className="text-[12px] text-faint">未配置仓库路径（会话不会被自动归类）</span>
              )}
              {project.repoPaths.map((path) => (
                <span key={path} className="selectable truncate font-mono text-[11.5px] text-muted">
                  {path}
                </span>
              ))}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {project.repoPaths[0] && (
              <button className={BTN} onClick={() => void window.api.openPath(project.repoPaths[0])}>
                <FolderOpen size={13} />
                打开目录
              </button>
            )}
            <button className={BTN} onClick={() => onEditProject(project)}>
              <Pencil size={13} />
              编辑
            </button>
            <button
              className="inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[12px] text-faint transition-colors hover:bg-hover hover:text-bad"
              onClick={() => {
                if (window.confirm(`删除项目「${project.name}」？会话与已提取任务不会被删除。`)) {
                  void removeProject(project.id)
                }
              }}
            >
              <Trash2 size={13} />
              删除
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
          {!sessionsPage && (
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
          )}
          {sessionsPage || taskView === 'list' ? (
            <div className="flex flex-wrap items-center gap-1" role="tablist">
              {(sessionsPage ? sessionTabs : taskTabs).map((item) => {
                const active = tab === item.id
                return (
                  <button
                    key={item.id}
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTab(item.id)}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[12px] transition-colors ${
                      active ? 'bg-hover font-medium text-ink' : 'text-muted hover:bg-hover/60 hover:text-ink'
                    }`}
                  >
                    {item.label}
                    <span className={`tabular-nums ${active ? 'text-muted' : 'text-faint'}`}>{item.count}</span>
                  </button>
                )
              })}
            </div>
          ) : null}
          <div className="ml-auto flex items-center gap-1.5">
            <button className={BTN} onClick={launchChanges} title="查看项目工作区 git 改动">
              <FileDiff size={13} />
              改动
            </button>
            <button className={BTN} onClick={launchTerminal} title="在项目目录打开 Claude Code 终端">
              <SquareTerminal size={13} />
              终端
            </button>
            <button
              className="inline-flex h-7 items-center gap-1.5 rounded-md bg-primary px-2.5 text-[12px] font-medium text-primary-fg transition-opacity hover:opacity-90"
              onClick={launchChat}
              title="用 ACP Chat 新建 Claude Code 会话"
            >
              <MessageSquare size={13} />
              新建对话
            </button>
            <button className={BTN} onClick={onNewTask}>
              <Plus size={12} />
              新建任务
            </button>
          </div>
        </div>
      </section>

      {sessionsPage ? (
        <section className="flex min-h-0 flex-1 flex-col">
          <ListSearchBar
            query={sessionQuery}
            onQueryChange={setSessionQuery}
            inputRef={searchRef}
            showFilters={tab === 'sessions'}
            filters={sessionFilters}
            filterOptions={SESSION_FILTERS.map((item) => ({ id: item.id, label: item.label }))}
            onToggleFilter={(id) =>
              setSessionFilters((prev) => {
                const next = new Set(prev)
                if (next.has(id as SessionFilterId)) next.delete(id as SessionFilterId)
                else next.add(id as SessionFilterId)
                return next
              })
            }
            onClearFilters={() => setSessionFilters(new Set())}
            resultLabel={
              tab === 'sessions'
                ? sessionTokens.length > 0 || sessionFilters.size > 0
                  ? `显示 ${filteredSessions.length} / ${sessions.length} 个会话`
                  : ''
                : sessionTokens.length > 0
                  ? `显示 ${filteredArchived.length} / ${archivedForProject.length} 个已归档会话`
                  : ''
            }
          />

          <div className="min-h-0 flex-1 overflow-y-auto">
          {tab === 'sessions' ? (
            sessions.length === 0 ? (
              <div className="rounded-lg border border-line bg-panel px-3.5 py-6 text-center text-[12.5px] text-faint">
                没有归属到该项目的会话（检查仓库路径是否覆盖会话工作目录）
              </div>
            ) : filteredSessions.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-lg border border-line bg-panel px-3.5 py-6 text-center text-[12.5px] text-faint">
                没有符合搜索或筛选条件的会话
                <button
                  className="text-[11.5px] text-muted underline-offset-2 hover:text-ink hover:underline"
                  onClick={() => {
                    setSessionQuery('')
                    setSessionFilters(new Set())
                  }}
                >
                  清除搜索与筛选
                </button>
              </div>
            ) : (
              <SessionList sessions={filteredSessions} hideProject />
            )
          ) : archivedForProject.length === 0 ? (
            <div className="rounded-lg border border-line bg-panel px-3.5 py-6 text-center text-[12.5px] text-faint">
              该项目暂无已归档会话
            </div>
          ) : filteredArchived.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-lg border border-line bg-panel px-3.5 py-6 text-center text-[12.5px] text-faint">
              没有符合搜索条件的已归档会话
              <button
                className="text-[11.5px] text-muted underline-offset-2 hover:text-ink hover:underline"
                onClick={() => setSessionQuery('')}
              >
                清除搜索
              </button>
            </div>
          ) : (
            <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-panel">
              {filteredArchived.map((record) => (
                <div key={record.sessionId} className="flex items-start gap-3 px-3.5 py-2.5">
                  <Archive size={14} strokeWidth={1.8} className="mt-0.5 shrink-0 text-faint" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[13px] font-medium text-ink">{record.title}</span>
                      <span className="shrink-0 text-[11px] text-faint">归档于 {formatTime(record.archivedAt)}</span>
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[11px] text-faint">{record.cwd || '—'}</div>
                    {record.summary && (
                      <p className="mt-1 line-clamp-2 text-[12px] leading-[18px] text-muted">{record.summary}</p>
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-x-2.5 text-[11px] text-faint">
                      <span>
                        {record.taskCount > 0
                          ? `任务 ${record.completedTaskCount}/${record.taskCount} 完成`
                          : '无关联任务'}
                      </span>
                      <span>·</span>
                      <span>
                        {formatBytes(record.originalSize)} → {formatBytes(record.archiveSize)}
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 self-center">
                    <button
                      className={BTN}
                      onClick={() => void restoreSession(record.sessionId)}
                      title="解压归档并恢复到 Claude Code 会话目录"
                    >
                      <RotateCcw size={12} />
                      恢复
                    </button>
                    <button
                      className={`${BTN} hover:border-bad/40 hover:text-bad`}
                      onClick={() => {
                        if (window.confirm(`物理删除已归档会话「${record.title}」及其压缩包？\n无法恢复。`)) {
                          void deleteSession(record.sessionId)
                        }
                      }}
                      title="永久删除归档压缩包"
                    >
                      <Trash2 size={12} />
                      删除
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          </div>
        </section>
      ) : taskView === 'board' ? (
        <section className="flex min-h-0 flex-1 flex-col">
          <ListSearchBar
            query={taskQuery}
            onQueryChange={setTaskQuery}
            inputRef={taskSearchRef}
            filters={taskFilters}
            filterOptions={TASK_FILTERS.map((item) => ({ id: item.id, label: item.label }))}
            onToggleFilter={(id) =>
              setTaskFilters((prev) => {
                const next = new Set(prev)
                if (next.has(id as TaskFilterId)) next.delete(id as TaskFilterId)
                else next.add(id as TaskFilterId)
                return next
              })
            }
            onClearFilters={() => setTaskFilters(new Set())}
            resultLabel={
              taskFilterActive ? `显示 ${filteredBoardTasks.length} / ${projectTasks.length} 个任务` : ''
            }
          />
          {projectTasks.length > 0 && filteredBoardTasks.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-lg border border-line bg-panel px-3.5 py-8 text-center text-[12.5px] text-faint">
              没有符合搜索或筛选条件的任务
              <button
                className="text-[11.5px] text-muted underline-offset-2 hover:text-ink hover:underline"
                onClick={() => {
                  setTaskQuery('')
                  setTaskFilters(new Set())
                }}
              >
                清除搜索与筛选
              </button>
            </div>
          ) : (
            <BoardView
              columns={state.taskColumns}
              tasksForColumn={tasksForColumn}
              projects={state.projects}
              openTask={openTask}
              draggingTaskId={draggingTaskId}
              dragOverColumn={dragOverColumn}
              setDraggingTaskId={setDraggingTaskId}
              onDragOverColumn={setDragOverColumn}
              onDropColumn={handleDropOnColumn}
            />
          )}
        </section>
      ) : (
        <section className="flex min-h-0 flex-1 flex-col">
          <ListSearchBar
            query={taskQuery}
            onQueryChange={setTaskQuery}
            inputRef={taskSearchRef}
            filters={taskFilters}
            filterOptions={TASK_FILTERS.map((item) => ({ id: item.id, label: item.label }))}
            onToggleFilter={(id) =>
              setTaskFilters((prev) => {
                const next = new Set(prev)
                if (next.has(id as TaskFilterId)) next.delete(id as TaskFilterId)
                else next.add(id as TaskFilterId)
                return next
              })
            }
            onClearFilters={() => setTaskFilters(new Set())}
            resultLabel={
              taskFilterActive ? `显示 ${filteredTasks.length} / ${tasksForTab.length} 个任务` : ''
            }
          />
          {tasksForTab.length === 0 ? (
            <div className="rounded-lg border border-line bg-panel px-3.5 py-6 text-center text-[12.5px] text-faint">
              {tab === 'all' ? '该项目暂无任务' : '该页签暂无任务'}
            </div>
          ) : filteredTasks.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-lg border border-line bg-panel px-3.5 py-6 text-center text-[12.5px] text-faint">
              没有符合搜索或筛选条件的任务
              <button
                className="text-[11.5px] text-muted underline-offset-2 hover:text-ink hover:underline"
                onClick={() => {
                  setTaskQuery('')
                  setTaskFilters(new Set())
                }}
              >
                清除搜索与筛选
              </button>
            </div>
          ) : filteredTasks.length > 40 ? (
            <VirtualTaskList tasks={filteredTasks} columns={state.taskColumns} />
          ) : (
            <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-panel">
              {filteredTasks.map((task) => (
                <TaskRow key={task.id} task={task} columns={state.taskColumns} showProject={false} />
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  )
}
