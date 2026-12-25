import { useEffect, useState } from 'react'
import { PanelLeftClose, PanelLeftOpen, Plus, RefreshCw } from 'lucide-react'
import type { Project } from '@shared/types'
import { projectById, useAppStore, type View } from '@/store'
import { Sidebar } from '@/components/Sidebar'
import { SessionDrawer } from '@/components/SessionDrawer'
import { TaskDetailDrawer } from '@/components/TaskDetailDrawer'
import { WorkspaceTabBar } from '@/components/WorkspaceTabBar'
import { SessionPane } from '@/components/SessionPane'
import { ProjectDialog, TaskDialog } from '@/components/Dialogs'
import { SettingsPanel } from '@/components/SettingsPanel'
import { DashboardView } from '@/views/DashboardView'
import { SessionsView } from '@/views/SessionsView'
import { ProjectView } from '@/views/ProjectView'
import { formatTime } from '@/lib/format'

const VIEW_TITLE: Record<View, string> = {
  dashboard: '总览',
  tasks: '任务',
  sessions: '会话',
  project: '项目',
  unassigned: '未归类会话'
}

export default function App() {
  const state = useAppStore((s) => s.state)
  const loading = useAppStore((s) => s.loading)
  const scanning = useAppStore((s) => s.scanning)
  const view = useAppStore((s) => s.view)
  const viewNonce = useAppStore((s) => s.viewNonce)
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed)
  const sidebarWidth = useAppStore((s) => s.sidebarWidth)
  const setSidebarCollapsed = useAppStore((s) => s.setSidebarCollapsed)
  const projectId = useAppStore((s) => s.projectId)
  const sessionId = useAppStore((s) => s.sessionId)
  const selectedTaskId = useAppStore((s) => s.selectedTaskId)
  const toast = useAppStore((s) => s.toast)
  const init = useAppStore((s) => s.init)
  const rescan = useAppStore((s) => s.rescan)
  const tabs = useAppStore((s) => s.tabs)
  const activeTabId = useAppStore((s) => s.activeTabId)
  const openAcpTab = useAppStore((s) => s.openAcpTab)
  const notify = useAppStore((s) => s.notify)

  const [projectDialog, setProjectDialog] = useState<{ project?: Project } | null>(null)
  const [taskDialog, setTaskDialog] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)

  useEffect(() => {
    void init()
  }, [init])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === ',') {
        event.preventDefault()
        setSettingsOpen(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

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
  const projectScoped = view === 'tasks' || view === 'sessions' || view === 'project'
  const title = activeTab
    ? activeTab.title
    : projectScoped && project
      ? project.name
      : VIEW_TITLE[view]

  const subtitle = activeTab
    ? `${{ terminal: '终端', acp: '对话', changes: '改动', file: '文件' }[activeTab.kind]} · ${activeTab.cwd}`
    : view === 'dashboard'
      ? `${state.projects.length} 个项目 · ${state.sessions.length} 个会话 · ${formatTime(state.scannedAt)} 扫描`
      : view === 'unassigned'
        ? `${state.sessions.filter((session) => !session.projectId).length} 个未归类会话`
        : projectScoped
          ? (project?.repoPaths[0] ?? '未配置仓库路径')
          : '未配置仓库路径'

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

  const brandWidth = sidebarCollapsed ? 140 : 44 + sidebarWidth + 6

  return (
    <div className="flex h-full flex-col overflow-hidden bg-bg text-ink">
      <header className="drag flex h-12 shrink-0 items-center border-b border-line bg-bg">
        <div
          className="no-drag flex shrink-0 items-center whitespace-nowrap"
          style={{ width: brandWidth }}
        >
          <span className="w-[74px] shrink-0" />
          <span className="pl-[10px] text-[12px] font-semibold tracking-tight text-muted">Setaria</span>
          <button
            className="ml-1.5 flex h-6 w-6 items-center justify-center rounded text-faint transition-colors hover:bg-hover hover:text-ink"
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            title={sidebarCollapsed ? '展开项目列表' : '收起项目列表'}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen size={14} strokeWidth={1.8} />
            ) : (
              <PanelLeftClose size={14} strokeWidth={1.8} />
            )}
          </button>
        </div>
        <div className="flex min-w-0 flex-1 items-center gap-2 px-5">
          <h1 className="shrink-0 text-[13px] font-medium text-ink">{title}</h1>
          <span className="truncate font-mono text-[11px] text-faint">{subtitle}</span>
        </div>
        <div className="no-drag flex shrink-0 items-center gap-1.5 px-5">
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

      <div className="flex min-h-0 flex-1">
        <Sidebar onNewProject={() => setProjectDialog({})} onOpenSettings={() => setSettingsOpen(true)} />

        <main className="flex min-w-0 flex-1 flex-col">
          <WorkspaceTabBar onNewChat={startNewChat} />

          {activeTab ? (
            <div className="min-h-0 flex-1">
              <SessionPane />
            </div>
          ) : (
            <div
              key={`${view}:${projectId ?? ''}:${viewNonce}`}
              data-main-scroll
              className="flex-1 overflow-y-auto"
            >
              {view === 'dashboard' && <DashboardView onNewProject={() => setProjectDialog({})} />}
              {view === 'unassigned' && <SessionsView unassignedOnly />}
              {projectScoped && (
                <ProjectView
                  key={`${view}:${projectId ?? 'none'}:${viewNonce}`}
                  initialTab={view === 'sessions' ? 'sessions' : 'all'}
                  onEditProject={(editing) => setProjectDialog({ project: editing })}
                  onNewTask={() => setTaskDialog(true)}
                />
              )}
            </div>
          )}
        </main>
      </div>

      {sessionId && <SessionDrawer />}
      {selectedTaskId && <TaskDetailDrawer />}
      {settingsOpen && <SettingsPanel onClose={() => setSettingsOpen(false)} />}
      {projectDialog && (
        <ProjectDialog project={projectDialog.project} onClose={() => setProjectDialog(null)} />
      )}
      {taskDialog && (
        <TaskDialog
          defaultProjectId={projectScoped ? projectId : null}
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
