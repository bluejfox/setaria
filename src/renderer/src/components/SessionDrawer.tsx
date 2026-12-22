import { useEffect, useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  FileText,
  FolderOpen,
  GitCommitHorizontal,
  Loader2,
  MessageSquare,
  SquareTerminal,
  X
} from 'lucide-react'
import type { SessionCommit, SessionFileChangeEvent } from '@shared/types'
import { useAppStore, projectById } from '@/store'
import { TaskRow } from '@/components/TaskRow'
import { DiffLines } from '@/components/DiffView'
import { formatDateTime, formatTime, relativeTo, shortModel } from '@/lib/format'

const BTN =
  'inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2.5 text-[12px] text-muted transition-colors hover:bg-hover hover:text-ink'

interface FileEventsState {
  loading: boolean
  events?: SessionFileChangeEvent[]
  error?: string
}

export function SessionDrawer() {
  const sessionId = useAppStore((s) => s.sessionId)
  const closeSession = useAppStore((s) => s.closeSession)
  const state = useAppStore((s) => s.state)
  const openTerminalTab = useAppStore((s) => s.openTerminalTab)
  const openAcpTab = useAppStore((s) => s.openAcpTab)
  const notify = useAppStore((s) => s.notify)
  const [expandedFile, setExpandedFile] = useState<string | null>(null)
  const [fileEvents, setFileEvents] = useState<Record<string, FileEventsState>>({})

  useEffect(() => {
    setExpandedFile(null)
    setFileEvents({})
  }, [sessionId])

  if (!sessionId || !state) return null
  const session = state.sessions.find((item) => item.id === sessionId)
  if (!session) return null
  const project = projectById(state.projects, session.projectId)
  const tasks = state.tasks
    .filter((task) => task.sessionId === session.id)
    .sort((a, b) => a.order - b.order)
  const changedFiles = session.changedFiles ?? []
  const commits = session.commits ?? []
  const branches = session.branches ?? []
  const branchLabel = branches.length > 0 ? branches.join(' → ') : session.gitBranch || '未记录'

  const toggleFile = async (filePath: string) => {
    if (expandedFile === filePath) {
      setExpandedFile(null)
      return
    }
    setExpandedFile(filePath)
    const cached = fileEvents[filePath]
    if (cached && !cached.error) return
    setFileEvents((prev) => ({ ...prev, [filePath]: { loading: true } }))
    try {
      const res = await window.api.sessionFileHistory(session.id, filePath)
      setFileEvents((prev) => ({
        ...prev,
        [filePath]: res.ok
          ? { loading: false, events: res.events }
          : { loading: false, events: [], error: res.error || '读取文件改动失败' }
      }))
    } catch (error) {
      setFileEvents((prev) => ({
        ...prev,
        [filePath]: { loading: false, events: [], error: error instanceof Error ? error.message : String(error) }
      }))
    }
  }

  const resumeTerminal = () => {
    if (!session.cwd) {
      notify('该会话没有工作目录，无法续跑', 'error')
      return
    }
    void openTerminalTab({
      cwd: session.cwd,
      resumeSessionId: session.id,
      title: `续跑 · ${session.title}`,
      projectId: session.projectId
    })
    closeSession()
  }

  const resumeChat = () => {
    if (!session.cwd) {
      notify('该会话没有工作目录，无法续跑', 'error')
      return
    }
    void openAcpTab({
      cwd: session.cwd,
      sessionId: session.id,
      title: `续跑 · ${session.title}`,
      projectId: session.projectId
    })
    closeSession()
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/50" onClick={closeSession}>
      <aside
        className="flex h-full w-[520px] max-w-[92vw] flex-col border-l border-line bg-panel shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start gap-3 border-b border-line px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="truncate text-[14px] font-medium leading-6 text-ink">{session.title}</div>
            <div className="mt-0.5 text-[11.5px] text-faint">
              {project?.name ?? '未归类'} · {session.messageCount} 条消息 · 更新于 {formatDateTime(session.updatedAt)}
            </div>
          </div>
          <button
            className="rounded-md p-1 text-faint transition-colors hover:bg-hover hover:text-ink"
            onClick={closeSession}
            title="关闭"
          >
            <X size={15} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4">
          <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-lg border border-line bg-frame/60 p-3 text-[12px]">
            <Meta label="仓库路径" value={session.cwd || '—'} mono full />
            <Meta label="Git 分支" value={branchLabel} mono full />
            <Meta label="模型" value={shortModel(session.model)} mono />
            <Meta label="开始时间" value={formatDateTime(session.startedAt)} />
            <Meta label="会话 ID" value={session.id} mono full />
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {session.cwd && (
              <button className={BTN} onClick={() => void window.api.openPath(session.cwd)}>
                <FolderOpen size={13} />
                打开仓库文件夹
              </button>
            )}
            <button className={BTN} onClick={resumeTerminal} disabled={!session.cwd}>
              <SquareTerminal size={13} />
              终端续跑
            </button>
            <button className={BTN} onClick={resumeChat} disabled={!session.cwd}>
              <MessageSquare size={13} />
              Chat 续跑
            </button>
          </div>

          <div className="mt-5">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-faint">首条请求</div>
            <pre className="selectable max-h-52 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-line bg-frame/70 p-3 text-[12.5px] leading-5 text-muted">
              {session.firstPrompt || '（无文本形式的用户请求）'}
            </pre>
          </div>

          <div className="mt-5">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-faint">
                Git 提交（{commits.length}）
              </span>
              {commits.length > 0 && (
                <span className="truncate font-mono text-[11px] text-faint">{branchLabel}</span>
              )}
            </div>
            {commits.length === 0 ? (
              <div className="rounded-lg border border-line px-3 py-4 text-center text-[12px] text-faint">
                该会话未记录 git 提交
              </div>
            ) : (
              <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-panel">
                {commits.map((commit) => (
                  <CommitRow
                    key={`${commit.hash}-${commit.committedAt}`}
                    commit={commit}
                    sessionCwd={session.cwd}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="mt-5">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-faint">
                改动文件（{changedFiles.length}）
              </span>
              {changedFiles.length > 0 && (
                <span className="text-[11px] text-faint">点击文件查看该文件的改动</span>
              )}
            </div>
            {changedFiles.length === 0 ? (
              <div className="rounded-lg border border-line px-3 py-4 text-center text-[12px] text-faint">
                该会话没有记录文件改动
              </div>
            ) : (
              <div className="max-h-96 divide-y divide-line overflow-y-auto rounded-lg border border-line bg-panel">
                {changedFiles.map((file) => {
                  const open = expandedFile === file.path
                  const eventsState = fileEvents[file.path]
                  const toolNames = file.tools.filter((tool) => tool !== 'history')
                  const summary =
                    file.edits > 0
                      ? `${toolNames.join(' / ') || '编辑'} ×${file.edits}${file.tools.includes('history') ? ' · 快照' : ''}`
                      : '文件快照记录'
                  return (
                    <div key={file.path}>
                      <div
                        className={`flex items-start gap-2 px-3 py-2 transition-colors ${
                          open ? 'bg-hover/40' : 'hover:bg-hover/40'
                        }`}
                      >
                        <button
                          className="flex min-w-0 flex-1 items-start gap-2 text-left"
                          onClick={() => void toggleFile(file.path)}
                        >
                          {open ? (
                            <ChevronDown size={12} className="mt-1 shrink-0 text-faint" />
                          ) : (
                            <ChevronRight size={12} className="mt-1 shrink-0 text-faint" />
                          )}
                          <FileText size={13} strokeWidth={1.8} className="mt-0.5 shrink-0 text-faint" />
                          <div className="min-w-0 flex-1">
                            <div
                              className="selectable truncate font-mono text-[11.5px] text-ink"
                              title={file.path}
                            >
                              {relativeTo(file.path, session.cwd)}
                            </div>
                            <div className="mt-0.5 flex items-center gap-2 text-[11px] text-faint">
                              <span>{summary}</span>
                              <span className="ml-auto tabular-nums">{formatTime(file.lastAt)}</span>
                            </div>
                          </div>
                        </button>
                        <button
                          className="rounded p-1 text-faint transition-colors hover:bg-hover hover:text-ink"
                          title="在访达中显示"
                          onClick={() => void window.api.showItemInFolder(file.path)}
                        >
                          <FolderOpen size={12} />
                        </button>
                      </div>
                      {open && (
                        <div className="border-t border-line/70 bg-frame/40 px-3 py-2">
                          {eventsState?.loading && (
                            <div className="flex items-center gap-1.5 text-[11.5px] text-faint">
                              <Loader2 size={12} className="animate-spin" />
                              正在读取文件改动…
                            </div>
                          )}
                          {eventsState?.error && (
                            <div className="text-[11.5px] text-bad">{eventsState.error}</div>
                          )}
                          {eventsState?.events && eventsState.events.length === 0 && (
                            <div className="text-[11.5px] text-faint">
                              该文件在会话中没有记录编辑差异（可能由命令直接修改）
                            </div>
                          )}
                          {eventsState?.events?.map((event, index) => (
                            <div key={index} className="mb-2 last:mb-0">
                              <div className="mb-1 flex items-center gap-2 text-[11px] text-faint">
                                <span className="text-muted">{event.tool}</span>
                                <span>·</span>
                                <span>{formatTime(event.ts)}</span>
                                <span className="ml-auto flex items-center gap-1.5">
                                  {event.additions > 0 && <span className="text-ok">+{event.additions}</span>}
                                  {event.deletions > 0 && <span className="text-bad">-{event.deletions}</span>}
                                </span>
                              </div>
                              <div className="max-h-60 overflow-auto rounded-md border border-line bg-[#0d0d0f]">
                                <DiffLines diff={event.diff} maxLines={800} />
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <div className="mt-5">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-faint">
                任务（{tasks.length}）
              </span>
              {tasks.length > 0 && (
                <span className="text-[11px] text-faint">
                  Claude 自报完成 {session.taskCompleted}/{tasks.length}
                </span>
              )}
            </div>
            {tasks.length === 0 ? (
              <div className="rounded-lg border border-line px-3 py-4 text-center text-[12px] text-faint">
                该会话没有记录任务清单（TaskCreate / TodoWrite）
              </div>
            ) : (
              <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-panel">
                {tasks.map((task) => (
                  <TaskRow key={task.id} task={task} showProject={false} />
                ))}
              </div>
            )}
          </div>

          <div className="mt-5 text-[11px] text-faint">
            <span className="selectable break-all font-mono">{session.filePath}</span>
          </div>
        </div>
      </aside>
    </div>
  )
}

function Meta({
  label,
  value,
  mono,
  full
}: {
  label: string
  value: string
  mono?: boolean
  full?: boolean
}) {
  return (
    <div className={full ? 'col-span-2' : ''}>
      <div className="text-[10.5px] uppercase tracking-wider text-faint">{label}</div>
      <div className={`selectable mt-0.5 break-words text-[12px] text-ink ${mono ? 'font-mono' : ''}`}>
        {value}
      </div>
    </div>
  )
}

function CommitRow({ commit, sessionCwd }: { commit: SessionCommit; sessionCwd: string }) {
  const [open, setOpen] = useState(false)
  const [detail, setDetail] = useState<{
    loading: boolean
    files?: { path: string; additions: number; deletions: number }[]
    error?: string
  } | null>(null)
  const [expandedFile, setExpandedFile] = useState<string | null>(null)
  const [fileDiffs, setFileDiffs] = useState<Record<string, { loading: boolean; diff?: string; error?: string }>>({})

  const toggle = async () => {
    const next = !open
    setOpen(next)
    if (next && !detail) {
      setDetail({ loading: true })
      try {
        const result = await window.api.gitCommitDetail(commit.repoPath, commit.hash, sessionCwd)
        setDetail(
          result.ok
            ? { loading: false, files: result.files }
            : { loading: false, error: result.error || '无法读取提交信息' }
        )
      } catch (error) {
        setDetail({ loading: false, error: error instanceof Error ? error.message : String(error) })
      }
    }
  }

  const toggleFile = async (filePath: string) => {
    if (expandedFile === filePath) {
      setExpandedFile(null)
      return
    }
    setExpandedFile(filePath)
    if (fileDiffs[filePath]) return
    setFileDiffs((prev) => ({ ...prev, [filePath]: { loading: true } }))
    try {
      const res = await window.api.gitFileCommitDiff(commit.repoPath, commit.hash, filePath, sessionCwd)
      setFileDiffs((prev) => ({
        ...prev,
        [filePath]: res.ok
          ? { loading: false, diff: res.diff }
          : { loading: false, error: res.error || '无法读取文件差异' }
      }))
    } catch (error) {
      setFileDiffs((prev) => ({
        ...prev,
        [filePath]: { loading: false, error: error instanceof Error ? error.message : String(error) }
      }))
    }
  }

  const files = detail?.files ?? commit.files ?? []

  return (
    <div>
      <button
        className="flex w-full items-start gap-2 px-3 py-2 text-left transition-colors hover:bg-hover/40"
        onClick={() => void toggle()}
      >
        {open ? (
          <ChevronDown size={12} className="mt-1 shrink-0 text-faint" />
        ) : (
          <ChevronRight size={12} className="mt-1 shrink-0 text-faint" />
        )}
        <GitCommitHorizontal size={13} strokeWidth={1.8} className="mt-0.5 shrink-0 text-faint" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="shrink-0 font-mono text-[11.5px] text-info">{commit.hash}</span>
            <span className="truncate text-[12.5px] text-ink">{commit.subject || '（无提交信息）'}</span>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-faint">
            <span className="font-mono text-muted">{commit.branch}</span>
            {(commit.filesChanged ?? 0) > 0 && (
              <>
                <span>·</span>
                <span>{commit.filesChanged} 文件</span>
              </>
            )}
            {(commit.insertions ?? 0) > 0 && <span className="text-ok">+{commit.insertions}</span>}
            {(commit.deletions ?? 0) > 0 && <span className="text-bad">-{commit.deletions}</span>}
            <span className="ml-auto tabular-nums">{formatTime(commit.committedAt)}</span>
          </div>
        </div>
      </button>

      {open && (
        <div className="border-t border-line bg-frame/40 px-3 py-2">
          {detail?.loading && (
            <div className="flex items-center gap-1.5 text-[11.5px] text-faint">
              <Loader2 size={12} className="animate-spin" />
              正在读取提交…
            </div>
          )}
          {detail?.error && <div className="text-[11.5px] text-bad">{detail.error}</div>}
          {!detail?.loading && !detail?.error && files.length === 0 && (
            <div className="text-[11.5px] text-faint">该提交没有文件记录</div>
          )}
          {files.length > 0 && (
            <div className="flex flex-col">
              {files.slice(0, 80).map((file) => {
                const openFile = expandedFile === file.path
                const diffState = fileDiffs[file.path]
                return (
                  <div key={file.path} className="border-b border-line/40 last:border-b-0">
                    <button
                      className="flex w-full items-center gap-1.5 py-1 text-left font-mono text-[11px] transition-colors hover:bg-hover/40"
                      onClick={() => void toggleFile(file.path)}
                      title={file.path}
                    >
                      {openFile ? (
                        <ChevronDown size={10} className="shrink-0 text-faint" />
                      ) : (
                        <ChevronRight size={10} className="shrink-0 text-faint" />
                      )}
                      <span className="min-w-0 flex-1 truncate text-muted">{file.path}</span>
                      {file.additions > 0 && <span className="text-ok">+{file.additions}</span>}
                      {file.deletions > 0 && <span className="text-bad">-{file.deletions}</span>}
                    </button>
                    {openFile && (
                      <div className="mb-1 border-t border-line/40">
                        {diffState?.loading && (
                          <div className="flex items-center gap-1.5 py-1.5 text-[11px] text-faint">
                            <Loader2 size={11} className="animate-spin" />
                            正在读取文件差异…
                          </div>
                        )}
                        {diffState?.error && <div className="py-1.5 text-[11px] text-bad">{diffState.error}</div>}
                        {diffState?.diff && (
                          <div className="max-h-64 overflow-auto rounded-md border border-line bg-[#0d0d0f]">
                            <DiffLines diff={diffState.diff} maxLines={1200} />
                          </div>
                        )}
                        {diffState && !diffState.loading && !diffState.error && !diffState.diff && (
                          <div className="py-1.5 text-[11px] text-faint">该提交对此文件没有文本差异</div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
              {files.length > 80 && (
                <div className="pt-1 text-[11px] text-faint">…共 {files.length} 个文件</div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
