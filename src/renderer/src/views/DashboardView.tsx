import { useState } from 'react'
import { Folder, Plus } from 'lucide-react'
import { useAppStore } from '@/store'
import { SessionList } from '@/components/SessionList'
import { formatTime } from '@/lib/format'
import { isClosedStatus } from '@/lib/task'

export function DashboardView({ onNewProject }: { onNewProject: () => void }) {
  const state = useAppStore((s) => s.state)
  const setView = useAppStore((s) => s.setView)
  const openTaskFilter = useAppStore((s) => s.openTaskFilter)
  const saveProject = useAppStore((s) => s.saveProject)
  const [adding, setAdding] = useState<string | null>(null)
  if (!state) return null

  const { projects, tasks, sessions, suggestedProjects } = state
  const unconfirmed = tasks.filter((task) => task.statusId === 'unconfirmed').length
  const open = tasks.filter((task) => task.statusId !== 'unconfirmed' && !isClosedStatus(task.statusId)).length
  const done = tasks.filter((task) => task.statusId === 'done').length
  const recentSessions = sessions.slice(0, 6)

  const addSuggestion = async (cwd: string, name: string) => {
    setAdding(cwd)
    await saveProject({ name, repoPaths: [cwd] })
    setAdding(null)
  }

  const addAllSuggestions = async () => {
    for (const suggestion of suggestedProjects) {
      setAdding(suggestion.cwd)
      await saveProject({ name: suggestion.name, repoPaths: [suggestion.cwd] })
    }
    setAdding(null)
  }

  return (
    <div className="mx-auto flex max-w-[1100px] flex-col gap-6 px-6 py-5">
      <div className="grid grid-cols-4 divide-x divide-line overflow-hidden rounded-lg border border-line bg-panel">
        <Metric label="项目" value={projects.length} />
        <Metric
          label="待确认任务"
          value={unconfirmed}
          dot="bg-warn"
          onClick={() => openTaskFilter('unconfirmed')}
          title="查看待确认任务"
        />
        <Metric label="未完成任务" value={open} dot="bg-info" />
        <Metric label="已完成" value={done} dot="bg-ok" />
      </div>

      {suggestedProjects.length > 0 && (
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-faint">未归类目录</h2>
            {suggestedProjects.length > 1 && (
              <button
                className="text-[11.5px] text-muted transition-colors hover:text-ink disabled:opacity-40"
                disabled={adding !== null}
                onClick={() => void addAllSuggestions()}
              >
                全部添加为项目
              </button>
            )}
          </div>
          <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-panel">
            {suggestedProjects.map((suggestion) => (
              <div key={suggestion.cwd} className="flex items-center gap-2.5 px-3.5 py-2.5">
                <Folder size={14} strokeWidth={1.8} className="shrink-0 text-faint" />
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] text-ink">{suggestion.name}</div>
                  <div className="truncate font-mono text-[11px] text-faint">{suggestion.cwd}</div>
                </div>
                <span className="shrink-0 text-[11px] tabular-nums text-faint">
                  {suggestion.sessionCount} 会话
                </span>
                <button
                  className="h-7 shrink-0 rounded-md border border-line px-2.5 text-[12px] text-muted transition-colors hover:bg-hover hover:text-ink disabled:opacity-40"
                  disabled={adding === suggestion.cwd}
                  onClick={() => void addSuggestion(suggestion.cwd, suggestion.name)}
                >
                  {adding === suggestion.cwd ? '添加中…' : '添加为项目'}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-faint">项目</h2>
        </div>

        {projects.length === 0 ? (
          <div className="flex items-center justify-between rounded-lg border border-line bg-panel px-3.5 py-3">
            <p className="text-[12.5px] text-muted">
              还没有项目。添加上方目录，或手动填写仓库路径，会话会按工作目录自动归属。
            </p>
            <button
              className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-line px-2.5 text-[12px] text-muted transition-colors hover:bg-hover hover:text-ink"
              onClick={onNewProject}
            >
              <Plus size={12} />
              新建项目
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3">
            {projects.map((project) => {
              const projectTasks = tasks.filter((task) => task.projectId === project.id)
              const total = projectTasks.filter((task) => task.statusId !== 'cancelled').length
              const projectDone = projectTasks.filter((task) => task.statusId === 'done').length
              const projectUnconfirmed = projectTasks.filter((task) => task.statusId === 'unconfirmed').length
              const projectOpen = projectTasks.filter(
                (task) => task.statusId !== 'unconfirmed' && !isClosedStatus(task.statusId)
              ).length
              const projectSessions = sessions.filter((session) => session.projectId === project.id).length
              const percent = total > 0 ? Math.round((projectDone / total) * 100) : 0
              return (
                <button
                  key={project.id}
                  onClick={() => setView('tasks', project.id)}
                  className="flex flex-col rounded-lg border border-line bg-panel p-3.5 text-left transition-colors hover:border-line-strong hover:bg-panel2/40"
                >
                  <div className="flex items-center gap-2">
                    <Folder size={14} strokeWidth={1.8} className="shrink-0 text-faint" />
                    <span className="truncate text-[13px] font-medium text-ink">{project.name}</span>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-muted">
                    <span>
                      <span className="tabular-nums text-ink">{projectDone}</span>
                      <span className="text-faint">/{total}</span> 已完成
                    </span>
                    {projectUnconfirmed > 0 && <span className="text-warn">{projectUnconfirmed} 待确认</span>}
                    {projectOpen > 0 && <span className="text-info">{projectOpen} 未完成</span>}
                    <span className="ml-auto text-faint">{projectSessions} 会话</span>
                  </div>

                  <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-panel2">
                    <div className="h-full rounded-full bg-ink/40" style={{ width: `${percent}%` }} />
                  </div>

                  <div className="mt-2.5 flex flex-col gap-0.5 font-mono text-[11px] text-faint">
                    {project.repoPaths.length === 0 && <span>未配置仓库路径</span>}
                    {project.repoPaths.slice(0, 2).map((path) => (
                      <span key={path} className="truncate" title={path}>
                        {path}
                      </span>
                    ))}
                    {project.repoPaths.length > 2 && <span>+{project.repoPaths.length - 2} 个路径</span>}
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-faint">最近会话</h2>
          <button
            className="text-[11.5px] text-muted transition-colors hover:text-ink"
            onClick={() => setView('sessions')}
          >
            查看全部
          </button>
        </div>
        {recentSessions.length === 0 ? (
          <div className="rounded-lg border border-line bg-panel px-3.5 py-6 text-center text-[12.5px] text-faint">
            没有找到 Claude Code 会话
          </div>
        ) : (
          <SessionList sessions={recentSessions} />
        )}
      </section>

      <div className="text-[11px] text-faint">最近扫描：{formatTime(state.scannedAt)}</div>
    </div>
  )
}

function Metric({
  label,
  value,
  dot,
  onClick,
  title
}: {
  label: string
  value: number
  dot?: string
  onClick?: () => void
  title?: string
}) {
  const inner = (
    <>
      <div className="flex items-center gap-1.5 text-[11px] text-faint">
        {dot && <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />}
        {label}
      </div>
      <div className="mt-1 text-[18px] font-semibold leading-6 tabular-nums text-ink">{value}</div>
    </>
  )
  if (onClick) {
    return (
      <button
        className="px-4 py-3 text-left transition-colors hover:bg-hover/50"
        onClick={onClick}
        title={title}
      >
        {inner}
      </button>
    )
  }
  return <div className="px-4 py-3">{inner}</div>
}
