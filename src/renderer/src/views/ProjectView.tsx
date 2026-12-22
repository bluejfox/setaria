import { FileDiff, Folder, FolderOpen, MessageSquare, Pencil, Plus, SquareTerminal, Trash2 } from 'lucide-react'
import type { Project } from '@shared/types'
import { projectById, useAppStore } from '@/store'
import { TaskRow } from '@/components/TaskRow'
import { SessionList } from '@/components/SessionList'
import { isActiveReview } from '@/lib/format'

const STATUS_RANK: Record<string, number> = { unconfirmed: 0, todo: 1, in_progress: 2 }
const BTN =
  'inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2.5 text-[12px] text-muted transition-colors hover:bg-hover hover:text-ink'

export function ProjectView({
  onEditProject,
  onNewTask
}: {
  onEditProject: (project: Project) => void
  onNewTask: () => void
}) {
  const state = useAppStore((s) => s.state)
  const projectId = useAppStore((s) => s.projectId)
  const setView = useAppStore((s) => s.setView)
  const removeProject = useAppStore((s) => s.removeProject)
  const openAcpTab = useAppStore((s) => s.openAcpTab)
  const openTerminalTab = useAppStore((s) => s.openTerminalTab)
  const openChangesTab = useAppStore((s) => s.openChangesTab)
  const notify = useAppStore((s) => s.notify)
  const project = projectById(state?.projects ?? [], projectId)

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
  const activeTasks = projectTasks
    .filter((task) => isActiveReview(task.reviewStatus))
    .sort(
      (a, b) =>
        (STATUS_RANK[a.reviewStatus] ?? 9) - (STATUS_RANK[b.reviewStatus] ?? 9) ||
        (b.updatedAt || '').localeCompare(a.updatedAt || '')
    )
  const doneTasks = projectTasks.filter((task) => task.reviewStatus === 'done')
  const ignoredCount = projectTasks.filter((task) => task.reviewStatus === 'ignored').length
  const sessions = state.sessions.filter((session) => session.projectId === project.id)
  const unconfirmed = projectTasks.filter((task) => task.reviewStatus === 'unconfirmed').length
  const open = projectTasks.filter(
    (task) => task.reviewStatus === 'todo' || task.reviewStatus === 'in_progress'
  ).length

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
    <div className="mx-auto flex max-w-[1100px] flex-col gap-6 px-6 py-5">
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

        <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-line pt-3 text-[12px] text-muted">
          <span>
            <span className="tabular-nums text-warn">{unconfirmed}</span> 待确认
          </span>
          <span>
            <span className="tabular-nums text-info">{open}</span> 未完成
          </span>
          <span>
            <span className="tabular-nums text-ok">{doneTasks.length}</span> 已完成
          </span>
          <span>
            <span className="tabular-nums text-ink">{sessions.length}</span> 会话
          </span>
          {ignoredCount > 0 && (
            <span className="text-faint">
              <span className="tabular-nums">{ignoredCount}</span> 已忽略
            </span>
          )}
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

      <section>
        <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-faint">
          未完成任务 <span className="ml-1 tabular-nums">{activeTasks.length}</span>
        </h2>
        {activeTasks.length === 0 ? (
          <div className="rounded-lg border border-line bg-panel px-3.5 py-6 text-center text-[12.5px] text-faint">
            该项目暂无未完成任务
          </div>
        ) : (
          <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-panel">
            {activeTasks.map((task) => (
              <TaskRow key={task.id} task={task} showProject={false} />
            ))}
          </div>
        )}
      </section>

      {doneTasks.length > 0 && (
        <details>
          <summary className="mb-2 cursor-pointer select-none text-[11px] font-semibold uppercase tracking-wider text-faint hover:text-muted">
            已完成 <span className="ml-1 tabular-nums">{doneTasks.length}</span>
          </summary>
          <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-panel">
            {doneTasks.map((task) => (
              <TaskRow key={task.id} task={task} showProject={false} />
            ))}
          </div>
        </details>
      )}

      <section>
        <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-faint">
          会话 <span className="ml-1 tabular-nums">{sessions.length}</span>
        </h2>
        {sessions.length === 0 ? (
          <div className="rounded-lg border border-line bg-panel px-3.5 py-6 text-center text-[12.5px] text-faint">
            没有归属到该项目的会话（检查仓库路径是否覆盖会话工作目录）
          </div>
        ) : (
          <SessionList sessions={sessions} hideProject />
        )}
      </section>
    </div>
  )
}
