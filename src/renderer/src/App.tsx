import { useEffect, useState } from 'react'
import { Plus, RefreshCw } from 'lucide-react'
import type { Project } from '@shared/types'
import { projectById, useAppStore, type View } from '@/store'
import { Sidebar } from '@/components/Sidebar'
import { SessionDrawer } from '@/components/SessionDrawer'
import { WorkspaceTabBar } from '@/components/WorkspaceTabBar'
import { SessionPane } from '@/components/SessionPane'
import { ProjectDialog, TaskDialog } from '@/components/Dialogs'
import { DashboardView } from '@/views/DashboardView'
import { TasksView } from '@/views/TasksView'
import { SessionsView } from '@/views/SessionsView'
import { ProjectView } from '@/views/ProjectView'
import { formatTime } from '@/lib/format'

const VIEW_TITLE: Record<Exclude<View, 'project'>, string> = {
  dashboard: '总览',
  tasks: '任务',
  sessions: '会话'
}

export default function App() {
  const state = useAppStore((s) => s.state)
  const loading = useAppStore((s) => s.loading)
  const scanning = useAppStore((s) => s.scanning)
  const view = useAppStore((s) => s.view)
  const projectId = useAppStore((s) => s.projectId)
  const sessionId = useAppStore((s) => s.sessionId)
  const toast = useAppStore((s) => s.toast)
  const init = useAppStore((s) => s.init)
  const rescan = useAppStore((s) => s.rescan)
  const tabs = useAppStore((s) => s.tabs)
  const activeTabId = useAppStore((s) => s.activeTabId)
  const openAcpTab = useAppStore((s) => s.openAcpTab)
  const notify = useAppStore((s) => s.notify)

  const [projectDialog, setProjectDialog] = useState<{ project?: Project } | null>(null)
  const [taskDialog, setTaskDialog] = useState(false)

  useEffect(() => {
    void init()
  }, [init])

  if (loading || !state) {
    return (
      <div className="flex h-full items-center justify-center bg-bg text-[12.5px] text-faint">
        <RefreshCw size={13} className="mr-2 animate-spin" />
        正在扫描本地会话…
      </div>
    )
  }

  const project = projectById(state.projects, projectId)
  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? null
  const title = activeTab
    ? activeTab.title
    : view === 'project'
      ? (project?.name ?? '项目')
      : VIEW_TITLE[view]
  const unconfirmed = state.tasks.filter((task) => task.reviewStatus === 'unconfirmed').length

  const subtitle = activeTab
    ? `${{ terminal: '终端', acp: '对话', changes: '改动' }[activeTab.kind]} · ${activeTab.cwd}`
    : view === 'dashboard'
      ? `${state.projects.length} 个项目 · ${state.sessions.length} 个会话 · ${formatTime(state.scannedAt)} 扫描`
      : view === 'tasks'
        ? `${unconfirmed} 个待确认 · 共 ${state.tasks.length} 个任务`
        : view === 'sessions'
          ? `共 ${state.sessions.length} 个会话`
          : (project?.repoPaths[0] ?? '未配置仓库路径')

  const startNewChat = () => {
    const target = projectById(state.projects, projectId)
    if (!target) {
      notify('请先在左侧选择一个项目', 'error')
      return
    }
    const cwd = target.repoPaths[0]
    if (!cwd) {
      notify('该项目还没有配置仓库路径', 'error')
      return
    }
    void openAcpTab({ cwd, title: `Claude Code · ${target.name}`, projectId: target.id })
  }

  return (
    <div className="flex h-full overflow-hidden bg-bg text-ink">
      <Sidebar onNewProject={() => setProjectDialog({})} />

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="drag flex h-12 shrink-0 items-center justify-between border-b border-line bg-bg px-5">
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="shrink-0 text-[13px] font-medium text-ink">{title}</h1>
            <span className="truncate font-mono text-[11px] text-faint">{subtitle}</span>
          </div>
          <div className="no-drag flex shrink-0 items-center gap-1.5">
            <button
              className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] text-muted transition-colors hover:bg-hover hover:text-ink disabled:opacity-50"
              disabled={scanning}
              onClick={() => void rescan()}
            >
              <RefreshCw size={13} className={scanning ? 'animate-spin' : ''} />
              {scanning ? '扫描中…' : '重新扫描'}
            </button>
            <button
              className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2.5 text-[12px] text-muted transition-colors hover:bg-hover hover:text-ink"
              onClick={() => setProjectDialog({})}
            >
              <Plus size={12} />
              新建项目
            </button>
            <button
              className="inline-flex h-7 items-center gap-1.5 rounded-md bg-primary px-2.5 text-[12px] font-medium text-primary-fg transition-opacity hover:opacity-90"
              onClick={() => setTaskDialog(true)}
            >
              <Plus size={12} />
              新建任务
            </button>
          </div>
        </header>

        <WorkspaceTabBar onNewChat={startNewChat} />

        {activeTab ? (
          <div className="min-h-0 flex-1">
            <SessionPane />
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto">
            {view === 'dashboard' && <DashboardView onNewProject={() => setProjectDialog({})} />}
            {view === 'tasks' && <TasksView />}
            {view === 'sessions' && <SessionsView />}
            {view === 'project' && (
              <ProjectView
                onEditProject={(editing) => setProjectDialog({ project: editing })}
                onNewTask={() => setTaskDialog(true)}
              />
            )}
          </div>
        )}
      </main>

      {sessionId && <SessionDrawer />}
      {projectDialog && (
        <ProjectDialog project={projectDialog.project} onClose={() => setProjectDialog(null)} />
      )}
      {taskDialog && (
        <TaskDialog
          defaultProjectId={view === 'project' ? projectId : null}
          onClose={() => setTaskDialog(false)}
        />
      )}

      {toast && (
        <div
          className={`fixed bottom-4 right-4 z-[60] rounded-md border bg-panel2 px-3 py-2 text-[12px] shadow-2xl ${
            toast.kind === 'error' ? 'border-bad/40 text-bad' : 'border-line text-ink'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  )
}
