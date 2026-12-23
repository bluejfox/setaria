import { Folder, LayoutDashboard, ListTodo, MessagesSquare, Plus } from 'lucide-react'
import { useAppStore, type View } from '@/store'
import { isClosedStatus } from '@/lib/task'

export function Sidebar({ onNewProject }: { onNewProject: () => void }) {
  const state = useAppStore((s) => s.state)
  const view = useAppStore((s) => s.view)
  const projectId = useAppStore((s) => s.projectId)
  const setView = useAppStore((s) => s.setView)
  const setTaskStatusFilter = useAppStore((s) => s.setTaskStatusFilter)
  const collapsed = useAppStore((s) => s.sidebarCollapsed)
  const sidebarWidth = useAppStore((s) => s.sidebarWidth)
  const setSidebarWidth = useAppStore((s) => s.setSidebarWidth)

  if (!state) return null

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
              return (
                <button
                  key={project.id}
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
