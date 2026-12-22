import { useMemo, useState } from 'react'
import { Folder, Search } from 'lucide-react'
import type { Project, SessionInfo } from '@shared/types'
import { useAppStore } from '@/store'
import { SessionList } from '@/components/SessionList'

function groupSessions(sessions: SessionInfo[], projects: Project[]) {
  const byProject = new Map<string, SessionInfo[]>()
  for (const session of sessions) {
    const key = session.projectId ?? '__none__'
    const list = byProject.get(key) ?? []
    list.push(session)
    byProject.set(key, list)
  }
  const groups: Array<{ key: string; project: Project | null; sessions: SessionInfo[] }> = []
  for (const project of projects) {
    const list = byProject.get(project.id)
    if (list?.length) groups.push({ key: project.id, project, sessions: list })
  }
  const none = byProject.get('__none__')
  if (none?.length) groups.push({ key: '__none__', project: null, sessions: none })
  return groups
}

export function SessionsView() {
  const state = useAppStore((s) => s.state)
  const setView = useAppStore((s) => s.setView)
  const [query, setQuery] = useState('')
  const [onlyWithTasks, setOnlyWithTasks] = useState(false)

  const filtered = useMemo(() => {
    if (!state) return []
    const needle = query.trim().toLowerCase()
    return state.sessions.filter((session) => {
      if (onlyWithTasks && session.taskTotal === 0) return false
      if (!needle) return true
      const projectName = state.projects.find((project) => project.id === session.projectId)?.name ?? ''
      const files = (session.changedFiles ?? []).map((file) => file.path).join(' ')
      const branches = (session.branches ?? []).join(' ')
      const commits = (session.commits ?? []).map((commit) => `${commit.hash} ${commit.subject} ${commit.branch}`).join(' ')
      return `${session.title} ${session.firstPrompt} ${session.cwd} ${session.gitBranch ?? ''} ${projectName} ${files} ${branches} ${commits}`
        .toLowerCase()
        .includes(needle)
    })
  }, [state, query, onlyWithTasks])

  if (!state) return null
  const groups = groupSessions(filtered, state.projects)

  return (
    <div className="mx-auto flex max-w-[1100px] flex-col gap-4 px-6 py-5">
      <div className="flex items-center gap-3">
        <div className="relative w-[260px]">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
          <input
            className="h-7 w-full rounded-md border border-line bg-panel pl-7 pr-2.5 text-[12px] text-ink outline-none placeholder:text-faint focus:border-line-strong"
            placeholder="搜索标题、请求、仓库、分支、提交"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-[12px] text-muted">
          <input
            type="checkbox"
            className="accent-[var(--color-primary)]"
            checked={onlyWithTasks}
            onChange={(event) => setOnlyWithTasks(event.target.checked)}
          />
          只看有任务清单
        </label>
        <span className="ml-auto text-[11.5px] tabular-nums text-faint">{filtered.length} 个会话</span>
      </div>

      {groups.length === 0 ? (
        <div className="py-16 text-center text-[12.5px] text-faint">
          没有找到会话（扫描根目录：{state.claudeRoots.join('、') || '—'}）
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {groups.map((group) => (
            <section key={group.key}>
              <div className="mb-1.5 flex items-center gap-2 px-0.5 text-[11px]">
                <Folder size={12} strokeWidth={1.8} className="text-faint" />
                {group.project ? (
                  <button
                    className="font-medium text-muted transition-colors hover:text-ink"
                    onClick={() => setView('project', group.project!.id)}
                  >
                    {group.project.name}
                  </button>
                ) : (
                  <span className="font-medium text-muted">未归类</span>
                )}
                <span className="truncate font-mono text-faint">{group.project?.repoPaths[0] ?? ''}</span>
                <span className="ml-auto tabular-nums text-faint">{group.sessions.length}</span>
              </div>
              <SessionList sessions={group.sessions} hideProject />
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
