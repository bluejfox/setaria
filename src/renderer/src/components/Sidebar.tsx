import { useRef, useState } from 'react'
import { Copy, Folder, FolderOpen, LayoutDashboard, ListTodo, MessagesSquare, Pencil, Plus, Settings, Trash2 } from 'lucide-react'
import { useAppStore, type View } from '@/store'
import { isClosedStatus } from '@/lib/task'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/ContextMenu'

export function Sidebar({ onNewProject, onOpenSettings }: { onNewProject: () => void; onOpenSettings: () => void }) {
  const state = useAppStore((s) => s.state)
  const view = useAppStore((s) => s.view)
  const projectId = useAppStore((s) => s.projectId)
  const setView = useAppStore((s) => s.setView)
  const setTaskStatusFilter = useAppStore((s) => s.setTaskStatusFilter)
  const collapsed = useAppStore((s) => s.sidebarCollapsed)
  const sidebarWidth = useAppStore((s) => s.sidebarWidth)
  const setSidebarWidth = useAppStore((s) => s.setSidebarWidth)
  const saveProject = useAppStore((s) => s.saveProject)
  const removeProject = useAppStore((s) => s.removeProject)
  const notify = useAppStore((s) => s.notify)
  const [renamingProjectId, setRenamingProjectId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const skipRenameBlurRef = useRef(false)

  if (!state) return null

  const startRename = (project: { id: string; name: string }) => {
    setRenameDraft(project.name)
    setRenamingProjectId(project.id)
  }
  const finishRename = async () => {
    if (skipRenameBlurRef.current) {
      skipRenameBlurRef.current = false
      setRenamingProjectId(null)
      return
    }
    const id = renamingProjectId
    setRenamingProjectId(null)
    if (!id) return
    const project = state.projects.find((item) => item.id === id)
    const value = renameDraft.trim()
    if (!project || !value || value === project.name) return
    await saveProject({
      id: project.id,
      name: value,
      repoPaths: project.repoPaths,
      todoProject: project.todoProject ?? ''
    })
  }

  const tasks = state.tasks
  const unconfirmed = tasks.filter((task) => task.statusId === 'unconfirmed').length
  const active = tasks.filter((task) => task.statusId !== 'unconfirmed' && !isClosedStatus(task.statusId)).length
  const unassignedSessions = state.sessions.filter((session) => !session.projectId).length

  const navItems: Array<{ id: View; label: string; icon: typeof LayoutDashboard; alert?: boolean }> = [
    { id: 'dashboard', label: '总览', icon: LayoutDashboard },
    {
      id: 'tasks',
      label: unconfirmed > 0 ? `任务（${unconfirmed} 待确认）` : `任务（${active} 未完成）`,
      icon: ListTodo,
      alert: unconfirmed > 0
    },
    { id: 'sessions', label: `会话（${state.sessions.length}）`, icon: MessagesSquare }
  ]

  return (
    <div
      className="flex shrink-0 flex-col border-r border-line bg-frame"
      style={{ width: collapsed ? 44 : 44 + sidebarWidth + 6 }}
    >
      <div className="flex min-h-0 flex-1">
        <nav className="flex w-11 shrink-0 flex-col items-center gap-1 border-r border-line px-1.5 py-2">
          {navItems.map((item) => {
            const Icon = item.icon
            const selected = view === item.id
            return (
              <button
                key={item.id}
                title={item.label}
                onClick={() => {
                  if (item.id === 'tasks') setTaskStatusFilter('all')
                  setView(item.id)
                }}
                className={`relative flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
                  selected ? 'bg-hover text-ink' : 'text-faint hover:bg-hover/60 hover:text-muted'
                }`}
              >
                <Icon size={16} strokeWidth={1.8} />
                {item.alert && <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-warn" />}
              </button>
            )
          })}
          <button
            title="设置"
            onClick={onOpenSettings}
            className="mt-auto flex h-8 w-8 items-center justify-center rounded-md text-faint transition-colors hover:bg-hover/60 hover:text-muted"
          >
            <Settings size={16} strokeWidth={1.8} />
          </button>
        </nav>

        {!collapsed && (
          <aside className="flex min-w-0 shrink-0 flex-col bg-panel" style={{ width: sidebarWidth }}>
            <div className="flex items-center justify-between px-3 pb-1 pt-3">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-faint">项目</span>
              <div className="flex items-center gap-0.5">
                <button
                  className="flex h-5 w-5 items-center justify-center rounded text-faint transition-colors hover:bg-hover hover:text-ink"
                  onClick={onNewProject}
                  title="新建项目"
                >
                  <Plus size={13} />
                </button>
              </div>
            </div>

          <div className="flex-1 overflow-y-auto px-1.5 pb-2">
            {state.projects.length === 0 && (
              <div className="px-2 py-1 text-[12px] text-faint">还没有项目</div>
            )}
            {state.projects.map((project) => {
              const projectTasks = tasks.filter((task) => task.projectId === project.id)
              const projectUnconfirmed = projectTasks.filter((task) => task.statusId === 'unconfirmed').length
              const projectActive = projectTasks.filter(
                (task) => task.statusId !== 'unconfirmed' && !isClosedStatus(task.statusId)
              ).length
              const selected =
                view !== 'dashboard' && view !== 'unassigned' && projectId === project.id
              if (renamingProjectId === project.id) {
                return (
                  <div key={project.id} className="flex h-8 items-center gap-2 rounded-md bg-hover/60 px-2">
                    <Folder size={14} strokeWidth={1.8} className="shrink-0 text-faint" />
                    <input
                      autoFocus
                      className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none"
                      value={renameDraft}
                      onChange={(event) => setRenameDraft(event.target.value)}
                      onBlur={() => void finishRename()}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          event.currentTarget.blur()
                        } else if (event.key === 'Escape') {
                          event.preventDefault()
                          skipRenameBlurRef.current = true
                          event.currentTarget.blur()
                        }
                      }}
                    />
                  </div>
                )
              }
              return (
                <ContextMenu key={project.id}>
                  <ContextMenuTrigger asChild>
                    <button
                      onClick={() => setView(view === 'sessions' ? 'sessions' : 'tasks', project.id)}
                      className={`flex h-8 w-full items-center gap-2 rounded-md px-2 text-[13px] transition-colors ${
                        selected ? 'bg-hover text-ink' : 'text-muted hover:bg-hover/60 hover:text-ink'
                      }`}
                    >
                      <Folder size={14} strokeWidth={1.8} className={selected ? 'text-ink' : 'text-faint'} />
                      <span className="truncate">{project.name}</span>
                      {projectUnconfirmed > 0 ? (
                        <span className="ml-auto text-[11px] tabular-nums text-warn">{projectUnconfirmed}</span>
                      ) : projectActive > 0 ? (
                        <span className="ml-auto text-[11px] tabular-nums text-faint">{projectActive}</span>
                      ) : null}
                    </button>
                  </ContextMenuTrigger>
                  <ContextMenuContent>
                    <ContextMenuItem onSelect={() => startRename(project)}>
                      <Pencil size={13} />
                      重命名
                    </ContextMenuItem>
                    {project.repoPaths[0] && (
                      <ContextMenuItem onSelect={() => void window.api.openPath(project.repoPaths[0])}>
                        <FolderOpen size={13} />
                        打开目录
                      </ContextMenuItem>
                    )}
                    {project.repoPaths[0] && (
                      <ContextMenuItem
                        onSelect={async () => {
                          try {
                            await navigator.clipboard.writeText(project.repoPaths[0])
                            notify('已复制项目路径')
                          } catch {
                            notify('复制失败', 'error')
                          }
                        }}
                      >
                        <Copy size={13} />
                        复制路径
                      </ContextMenuItem>
                    )}
                    <ContextMenuSeparator />
                    <ContextMenuItem
                      destructive
                      onSelect={() => {
                        if (window.confirm(`删除项目「${project.name}」？会话与已提取任务不会被删除。`)) {
                          void removeProject(project.id)
                        }
                      }}
                    >
                      <Trash2 size={13} />
                      删除项目
                    </ContextMenuItem>
                  </ContextMenuContent>
                </ContextMenu>
              )
            })}
            {unassignedSessions > 0 && (
              <button
                onClick={() => setView('unassigned')}
                className={`flex h-8 w-full items-center gap-2 rounded-md px-2 text-[12.5px] transition-colors hover:bg-hover/60 hover:text-muted ${
                  view === 'unassigned' ? 'bg-hover text-ink' : 'text-faint'
                }`}
              >
                <span className="w-3.5" />
                <span className="truncate">未归类会话</span>
                <span className="ml-auto text-[11px] tabular-nums">{unassignedSessions}</span>
              </button>
            )}
          </div>

            <div className="border-t border-line px-3 py-2 text-[11px] text-faint">
              {unconfirmed > 0 && <span className="text-warn">{unconfirmed} 待确认 · </span>}
              {state.tasks.length} 任务 · {state.sessions.length} 会话
            </div>
          </aside>
        )}
        {!collapsed && (
          <div
            role="separator"
            aria-orientation="vertical"
            title="拖动调整项目列表宽度"
            className="w-1.5 shrink-0 cursor-col-resize bg-frame transition-colors hover:bg-line-strong"
            onMouseDown={(event) => {
              event.preventDefault()
              const startX = event.clientX
              const startWidth = sidebarWidth
              document.body.style.userSelect = 'none'
              const onMove = (moveEvent: MouseEvent) => {
                setSidebarWidth(Math.min(420, Math.max(160, startWidth + moveEvent.clientX - startX)))
              }
              const onUp = () => {
                document.body.style.userSelect = ''
                window.removeEventListener('mousemove', onMove)
              }
              window.addEventListener('mousemove', onMove)
              window.addEventListener('mouseup', onUp, { once: true })
            }}
          />
        )}
      </div>
    </div>
  )
}
