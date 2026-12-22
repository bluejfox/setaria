import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, FileDiff, Loader2, RefreshCw } from 'lucide-react'
import type { GitChangedFile, GitChangesResult, GitFileHistoryCommit } from '@shared/types'
import { DiffLines } from '@/components/DiffView'
import { formatTime } from '@/lib/format'

const STATUS_META: Record<string, { label: string; cls: string }> = {
  M: { label: 'M', cls: 'text-warn' },
  A: { label: 'A', cls: 'text-ok' },
  D: { label: 'D', cls: 'text-bad' },
  R: { label: 'R', cls: 'text-info' },
  U: { label: 'U', cls: 'text-ok' }
}

interface HistoryState {
  loading: boolean
  commits: GitFileHistoryCommit[]
  error?: string
}

interface CommitDiffState {
  loading: boolean
  diff?: string
  error?: string
}

export function ChangesPane({ cwd }: { cwd: string }) {
  const [result, setResult] = useState<GitChangesResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const [rightTab, setRightTab] = useState<'diff' | 'history'>('diff')
  const [history, setHistory] = useState<HistoryState | null>(null)
  const [expandedHash, setExpandedHash] = useState<string | null>(null)
  const [commitDiffs, setCommitDiffs] = useState<Record<string, CommitDiffState>>({})
  const selectedRef = useRef<string | null>(null)
  const historyKeyRef = useRef<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const next = await window.api.gitChanges(cwd)
      setResult(next)
      setSelected((current) => {
        if (current && next.files.some((file) => file.path === current)) return current
        return next.files[0]?.path ?? null
      })
    } catch (error) {
      setResult({
        isRepo: false,
        files: [],
        error: error instanceof Error ? error.message : String(error)
      })
    } finally {
      setLoading(false)
    }
  }, [cwd])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    selectedRef.current = selected
    historyKeyRef.current = null
    setRightTab('diff')
    setHistory(null)
    setExpandedHash(null)
    setCommitDiffs({})
  }, [selected])

  const files = result?.files ?? []
  const activeFile: GitChangedFile | undefined = files.find((file) => file.path === selected)
  const repoRoot = result?.repoRoot ?? cwd
  const totalAdd = files.reduce((sum, file) => sum + file.additions, 0)
  const totalDel = files.reduce((sum, file) => sum + file.deletions, 0)

  useEffect(() => {
    if (rightTab !== 'history' || !selected || !activeFile) return
    const path = selected
    const key = `${repoRoot}::${path}`
    if (historyKeyRef.current === key) return
    historyKeyRef.current = key
    let cancelled = false
    setHistory({ loading: true, commits: [] })
    void window.api
      .gitFileHistory(repoRoot, path)
      .then((res) => {
        if (cancelled || selectedRef.current !== path) return
        setHistory(
          res.ok
            ? { loading: false, commits: res.commits }
            : { loading: false, commits: [], error: res.error || '读取文件历史失败' }
        )
      })
      .catch((error) => {
        if (cancelled) return
        setHistory({
          loading: false,
          commits: [],
          error: error instanceof Error ? error.message : String(error)
        })
      })
    return () => {
      cancelled = true
    }
  }, [rightTab, selected, activeFile, repoRoot])

  const toggleCommit = async (commit: GitFileHistoryCommit) => {
    const next = expandedHash === commit.hash ? null : commit.hash
    setExpandedHash(next)
    if (!next || !selected || commitDiffs[commit.hash]) return
    const path = selected
    setCommitDiffs((prev) => ({ ...prev, [commit.hash]: { loading: true } }))
    try {
      const res = await window.api.gitFileCommitDiff(repoRoot, commit.hash, path)
      if (selectedRef.current !== path) return
      setCommitDiffs((prev) => ({
        ...prev,
        [commit.hash]: res.ok
          ? { loading: false, diff: res.diff }
          : { loading: false, error: res.error || '无法读取提交差异' }
      }))
    } catch (error) {
      setCommitDiffs((prev) => ({
        ...prev,
        [commit.hash]: { loading: false, error: error instanceof Error ? error.message : String(error) }
      }))
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line px-3 text-[11px] text-faint">
        <FileDiff size={12} strokeWidth={1.8} />
        <span className="font-medium text-muted">工作区改动</span>
        {result?.branch && (
          <>
            <span>·</span>
            <span className="font-mono text-muted">{result.branch}</span>
          </>
        )}
        {result?.isRepo && (
          <>
            <span>·</span>
            <span>
              {files.length} 个文件
              {totalAdd > 0 && <span className="ml-1.5 text-ok">+{totalAdd}</span>}
              {totalDel > 0 && <span className="ml-1 text-bad">-{totalDel}</span>}
            </span>
          </>
        )}
        <span className="ml-auto text-faint">对比 HEAD（含暂存 / 未暂存 / 未跟踪）</span>
        <button
          className="flex h-6 items-center gap-1 rounded-md px-1.5 text-faint transition-colors hover:bg-hover hover:text-ink disabled:opacity-50"
          disabled={loading}
          onClick={() => void load()}
        >
          <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
          刷新
        </button>
      </div>

      {result && !result.isRepo ? (
        <div className="flex flex-1 items-center justify-center px-6 text-center text-[12.5px] text-faint">
          {result.error || '该目录不是 git 仓库'}
        </div>
      ) : files.length === 0 ? (
        <div className="flex flex-1 items-center justify-center text-[12.5px] text-faint">
          {loading ? '正在读取 git 状态…' : '工作区干净，没有未提交的改动'}
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto bg-panel">
          {files.map((file) => {
            const meta = STATUS_META[file.status] ?? STATUS_META.M
            const active = file.path === selected
            return (
              <div key={file.path} className="border-b border-line/80">
                <button
                  onClick={() => setSelected(file.path)}
                  className={`flex w-full items-center gap-2 px-3 py-2 text-left text-[12px] transition-colors ${
                    active ? 'bg-hover/70 text-ink' : 'text-muted hover:bg-hover/40 hover:text-ink'
                  }`}
                  title={file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}
                >
                  {active ? (
                    <ChevronDown size={12} className="shrink-0 text-faint" />
                  ) : (
                    <ChevronRight size={12} className="shrink-0 text-faint" />
                  )}
                  <span className={`w-3 shrink-0 font-mono text-[11px] font-semibold ${meta.cls}`}>{meta.label}</span>
                  <span className="min-w-0 flex-1 truncate font-mono text-[11.5px]">{file.path}</span>
                  <span className="flex shrink-0 items-center gap-1.5 text-[10.5px] tabular-nums text-faint">
                    {file.additions > 0 && <span className="text-ok">+{file.additions}</span>}
                    {file.deletions > 0 && <span className="text-bad">-{file.deletions}</span>}
                  </span>
                </button>

                {active && (
                  <div className="border-t border-line/70 bg-[#0d0d0f]">
                    <div className="flex items-center gap-2 border-b border-line bg-bg px-3 py-1.5 font-sans text-[11px] text-faint">
                      {file.staged && <span>已暂存</span>}
                      {file.unstaged && <span>未暂存</span>}
                      {file.untracked && <span>未跟踪</span>}
                      <div className="ml-auto flex items-center gap-0.5">
                        <button
                          onClick={() => setRightTab('diff')}
                          className={`h-6 rounded-md px-2 text-[11.5px] transition-colors ${
                            rightTab === 'diff' ? 'bg-hover text-ink' : 'text-faint hover:text-ink'
                          }`}
                        >
                          当前改动
                        </button>
                        <button
                          onClick={() => setRightTab('history')}
                          className={`h-6 rounded-md px-2 text-[11.5px] transition-colors ${
                            rightTab === 'history' ? 'bg-hover text-ink' : 'text-faint hover:text-ink'
                          }`}
                        >
                          文件历史
                        </button>
                      </div>
                    </div>

                    {rightTab === 'diff' ? (
                      file.binary ? (
                        <div className="px-3 py-4 text-[12px] text-faint">二进制文件或文件过大，无法显示差异</div>
                      ) : !file.diff ? (
                        <div className="px-3 py-4 text-[12px] text-faint">没有可显示的差异（可能只是文件模式变化）</div>
                      ) : (
                        <DiffLines diff={file.diff} />
                      )
                    ) : (
                      <div className="bg-bg">
                        {history?.loading && (
                          <div className="flex items-center gap-1.5 px-3 py-3 text-[12px] text-faint">
                            <Loader2 size={12} className="animate-spin" />
                            正在读取文件历史…
                          </div>
                        )}
                        {history?.error && <div className="px-3 py-3 text-[12px] text-bad">{history.error}</div>}
                        {history && !history.loading && !history.error && history.commits.length === 0 && (
                          <div className="px-3 py-6 text-center text-[12px] text-faint">
                            该文件没有提交历史（未跟踪文件或尚无提交）
                          </div>
                        )}
                        {history?.commits.map((commit) => {
                          const open = expandedHash === commit.hash
                          const diffState = commitDiffs[commit.hash]
                          return (
                            <div key={commit.hash} className="border-b border-line/70 last:border-b-0">
                              <button
                                className="flex w-full items-start gap-2 px-3 py-2 text-left font-sans transition-colors hover:bg-hover/40"
                                onClick={() => void toggleCommit(commit)}
                              >
                                {open ? (
                                  <ChevronDown size={12} className="mt-1 shrink-0 text-faint" />
                                ) : (
                                  <ChevronRight size={12} className="mt-1 shrink-0 text-faint" />
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className="shrink-0 font-mono text-[11.5px] text-info">
                                      {commit.shortHash}
                                    </span>
                                    <span className="truncate text-[12.5px] text-ink">{commit.subject}</span>
                                  </div>
                                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-faint">
                                    <span>{commit.author}</span>
                                    <span>·</span>
                                    <span>{formatTime(commit.date)}</span>
                                    <span className="ml-auto flex items-center gap-1.5">
                                      {commit.additions > 0 && (
                                        <span className="text-ok">+{commit.additions}</span>
                                      )}
                                      {commit.deletions > 0 && (
                                        <span className="text-bad">-{commit.deletions}</span>
                                      )}
                                    </span>
                                  </div>
                                </div>
                              </button>
                              {open && (
                                <div className="border-t border-line/70">
                                  {diffState?.loading && (
                                    <div className="flex items-center gap-1.5 px-3 py-2 text-[11.5px] text-faint">
                                      <Loader2 size={12} className="animate-spin" />
                                      正在读取提交差异…
                                    </div>
                                  )}
                                  {diffState?.error && (
                                    <div className="px-3 py-2 text-[11.5px] text-bad">{diffState.error}</div>
                                  )}
                                  {diffState?.diff && <DiffLines diff={diffState.diff} maxLines={1500} />}
                                  {diffState && !diffState.loading && !diffState.error && !diffState.diff && (
                                    <div className="px-3 py-2 text-[11.5px] text-faint">该提交对此文件没有文本差异</div>
                                  )}
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
