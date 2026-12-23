import { useMemo, useState } from 'react'
import { Archive, Folder, RotateCcw, Search, Trash2 } from 'lucide-react'
import type { Project, SessionInfo } from '@shared/types'
import { useAppStore } from '@/store'
import { SessionList } from '@/components/SessionList'
import { formatBytes, formatTime } from '@/lib/format'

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

const SMALL_BTN =
  'inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2.5 text-[12px] text-muted transition-colors hover:bg-hover hover:text-ink'

export function SessionsView({ unassignedOnly = false }: { unassignedOnly?: boolean } = {}) {
  const state = useAppStore((s) => s.state)
  const setView = useAppStore((s) => s.setView)
  const restoreSession = useAppStore((s) => s.restoreSession)
  const deleteSession = useAppStore((s) => s.deleteSession)
  const [query, setQuery] = useState('')
  const [onlyWithTasks, setOnlyWithTasks] = useState(false)
  const [showArchived, setShowArchived] = useState(false)

  const filtered = useMemo(() => {
    if (!state) return []
    const needle = query.trim().toLowerCase()
    return state.sessions.filter((session) => {
      if (unassignedOnly && session.projectId) return false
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
  }, [state, query, onlyWithTasks, unassignedOnly])

  const archived = useMemo(() => {
    if (!state) return []
    const needle = query.trim().toLowerCase()
    return state.archivedSessions.filter((record) => {
      if (!needle) return true
      return `${record.title} ${record.cwd} ${record.summary ?? ''}`.toLowerCase().includes(needle)
    })
  }, [state, query])

  if (!state) return null
  const groups = groupSessions(filtered, state.projects)
  const archivedCount = state.archivedSessions.length

  const handleRestore = async (sessionId: string) => {
    const ok = await restoreSession(sessionId)
    if (ok) setShowArchived(false)
  }

  const handleDeleteArchived = async (sessionId: string, title: string) => {
    if (!window.confirm(`物理删除已归档会话「${title}」及其压缩包？\n无法恢复。`)) return
    await deleteSession(sessionId)
  }

  return (
    <div className="mx-auto flex max-w-[1100px] flex-col gap-4 px-6 py-5">
      <div className="flex items-center gap-3">
        <div className="relative w-[260px]">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
          <input
            className="h-7 w-full rounded-md border border-line bg-panel pl-7 pr-2.5 text-[12px] text-ink outline-none placeholder:text-faint focus:border-line-strong"
            placeholder={showArchived ? '搜索已归档会话' : '搜索标题、请求、仓库、分支、提交'}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        {!showArchived && (
          <label className="flex cursor-pointer items-center gap-2 text-[12px] text-muted">
            <input
              type="checkbox"
              className="accent-[var(--color-primary)]"
              checked={onlyWithTasks}
              onChange={(event) => setOnlyWithTasks(event.target.checked)}
            />
            只看有任务清单
          </label>
        )}
        {!unassignedOnly && archivedCount > 0 && (
          <button
            className={`flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[12px] transition-colors ${
              showArchived
                ? 'border-line-strong bg-hover text-ink'
                : 'border-line text-muted hover:bg-hover hover:text-ink'
            }`}
            onClick={() => setShowArchived((value) => !value)}
          >
            <Archive size={12} />
            已归档（{archivedCount}）
          </button>
        )}
        <span className="ml-auto text-[11.5px] tabular-nums text-faint">
          {showArchived ? `${archived.length} 个已归档会话` : `${filtered.length} 个会话`}
        </span>
      </div>

      {showArchived ? (
        archived.length === 0 ? (
          <div className="py-16 text-center text-[12.5px] text-faint">没有符合条件的已归档会话</div>
        ) : (
          <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-panel">
            {archived.map((record) => {
              const saved =
                record.originalSize > 0
                  ? Math.max(0, Math.round((1 - record.archiveSize / record.originalSize) * 100))
                  : 0
              return (
                <div key={record.sessionId} className="flex items-start gap-3 px-3.5 py-2.5">
                  <Archive size={14} strokeWidth={1.8} className="mt-0.5 shrink-0 text-faint" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[13px] font-medium text-ink">{record.title}</span>
                      <span className="shrink-0 text-[11px] text-faint">
                        归档于 {formatTime(record.archivedAt)}
                      </span>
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
                        {saved > 0 ? `（压缩 ${saved}%）` : ''}
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 self-center">
                    <button
                      className={SMALL_BTN}
                      onClick={() => void handleRestore(record.sessionId)}
                      title="解压归档并恢复到 Claude Code 会话目录"
                    >
                      <RotateCcw size={12} />
                      恢复
                    </button>
                    <button
                      className={`${SMALL_BTN} hover:border-bad/40 hover:text-bad`}
                      onClick={() => void handleDeleteArchived(record.sessionId, record.title)}
                      title="永久删除归档压缩包"
                    >
                      <Trash2 size={12} />
                      删除
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )
      ) : groups.length === 0 ? (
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
                    onClick={() => setView('tasks', group.project!.id)}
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
