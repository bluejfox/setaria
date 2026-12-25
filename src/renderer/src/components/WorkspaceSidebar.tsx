import { useCallback, useEffect, useState } from 'react'
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  ExternalLink,
  EyeOff,
  File,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  History,
  ListTodo,
  Loader2,
  Files,
  PanelRightClose,
  Pencil,
  RefreshCw,
  SquareTerminal,
  Trash2
} from 'lucide-react'
import type { DirectoryEntry, SessionFileChangeEvent } from '@shared/types'
import type { TaskPriority } from '@shared/types'
import { useAppStore } from '@/store'
import { PRIORITY_OPTIONS, columnStyle, dueMeta, priorityMeta } from '@/lib/task'
import { formatTime } from '@/lib/format'
import { DiffLines } from '@/components/DiffView'
import { CommitRow } from '@/components/SessionDrawer'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger
} from '@/components/ContextMenu'

type SidebarTab = 'tasks' | 'files' | 'history'

export function WorkspaceSidebar({ cwd, sessionId, projectId }: { cwd: string; sessionId?: string; projectId?: string | null }) {
  const state = useAppStore((s) => s.state)
  const openTask = useAppStore((s) => s.openTask)
  const updateTask = useAppStore((s) => s.updateTask)
  const deleteTask = useAppStore((s) => s.deleteTask)
  const openTerminalTab = useAppStore((s) => s.openTerminalTab)
  const openFileTab = useAppStore((s) => s.openFileTab)
  const notify = useAppStore((s) => s.notify)
  const [tab, setTab] = useState<SidebarTab>(() => {
    const saved = localStorage.getItem('setaria.workspaceSidebarTab')
    return saved === 'files' || saved === 'history' ? saved : 'tasks'
  })
  const [open, setOpen] = useState(() => localStorage.getItem('setaria.workspaceSidebarOpen') !== '0')
  const [width, setWidth] = useState(() => {
    const saved = Number(localStorage.getItem('setaria.workspaceSidebarWidth'))
    return Number.isFinite(saved) && saved >= 240 && saved <= 460 ? saved : 300
  })
  const [cache, setCache] = useState<Record<string, DirectoryEntry[]>>({})
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [selectedPath, setSelectedPath] = useState<string | null>(null)
  const [loading, setLoading] = useState<Set<string>>(new Set())
  const [fileError, setFileError] = useState('')
  const [showHidden, setShowHidden] = useState(false)
  const [historyData, setHistoryData] = useState<{
    loading: boolean
    files: Array<{ path: string; events: SessionFileChangeEvent[] }>
    error?: string
  } | null>(null)
  const [expandedHistory, setExpandedHistory] = useState<Set<string>>(new Set())
  const [historyMode, setHistoryMode] = useState<'files' | 'git'>('files')
  const [collapsedHistoryRepos, setCollapsedHistoryRepos] = useState<Record<string, boolean>>({})

  useEffect(() => {
    localStorage.setItem('setaria.workspaceSidebarTab', tab)
  }, [tab])
  useEffect(() => {
    localStorage.setItem('setaria.workspaceSidebarOpen', open ? '1' : '0')
  }, [open])
  useEffect(() => {
    localStorage.setItem('setaria.workspaceSidebarWidth', String(width))
  }, [width])

  const loadDir = useCallback(async (dir: string) => {
    setLoading((prev) => new Set(prev).add(dir))
    try {
      const entries = await window.api.listDirectory(dir)
      setCache((prev) => ({ ...prev, [dir]: entries }))
      setFileError('')
    } catch (error) {
      setFileError(error instanceof Error ? error.message : String(error))
    } finally {
      setLoading((prev) => {
        const next = new Set(prev)
        next.delete(dir)
        return next
      })
    }
  }, [])

  useEffect(() => {
    setCache({})
    setExpanded(new Set())
    setSelectedPath(null)
    setFileError('')
    setHistoryData(null)
    setExpandedHistory(new Set())
    setHistoryMode('files')
    setCollapsedHistoryRepos({})
    if (cwd) void loadDir(cwd)
  }, [cwd, loadDir, sessionId])

  const toggleDir = async (path: string) => {
    if (expanded.has(path)) {
      setExpanded((prev) => {
        const next = new Set(prev)
        next.delete(path)
        return next
      })
      return
    }
    setExpanded((prev) => new Set(prev).add(path))
    if (!cache[path]) await loadDir(path)
  }

  const refreshFiles = async () => {
    if (!cwd) return
    const dirs = [cwd, ...expanded]
    await Promise.all(dirs.map((dir) => loadDir(dir)))
  }

  const parentDir = (path: string) => {
    const index = path.lastIndexOf('/')
    return index > 0 ? path.slice(0, index) : '/'
  }
  const relativePath = (path: string) =>
    path === cwd ? '' : path.startsWith(`${cwd}/`) ? path.slice(cwd.length + 1) : path
  const baseName = (path: string) => path.replace(/\/+$/, '').split('/').filter(Boolean).pop() ?? path
  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      notify(`已复制${label}`)
    } catch {
      notify('复制失败', 'error')
    }
  }
  const dropExpandedSubtree = (path: string) => {
    setExpanded((prev) => new Set([...prev].filter((item) => item !== path && !item.startsWith(`${path}/`))))
  }
  const handleNewEntry = async (dir: string, kind: 'file' | 'folder') => {
    const name = window.prompt(kind === 'file' ? '新建文件名' : '新建文件夹名')
    if (!name?.trim()) return
    try {
      await window.api.createEntry(dir, name.trim(), kind)
      await loadDir(dir)
      if (dir !== cwd) setExpanded((prev) => new Set(prev).add(dir))
    } catch (error) {
      notify(`创建失败：${error instanceof Error ? error.message : String(error)}`, 'error')
    }
  }
  const handleRenameEntry = async (entry: DirectoryEntry) => {
    const next = window.prompt('重命名', entry.name)
    if (!next?.trim() || next.trim() === entry.name) return
    try {
      await window.api.renameEntry(entry.path, next.trim())
      if (entry.isDir) dropExpandedSubtree(entry.path)
      await loadDir(parentDir(entry.path))
    } catch (error) {
      notify(`重命名失败：${error instanceof Error ? error.message : String(error)}`, 'error')
    }
  }
  const handleDeleteEntry = async (entry: DirectoryEntry) => {
    if (!window.confirm(`删除${entry.isDir ? '文件夹' : '文件'}「${entry.name}」？此操作不可撤销。`)) return
    try {
      await window.api.deleteEntry(entry.path)
      if (entry.isDir) dropExpandedSubtree(entry.path)
      await loadDir(parentDir(entry.path))
    } catch (error) {
      notify(`删除失败：${error instanceof Error ? error.message : String(error)}`, 'error')
    }
  }
  const handleDuplicateEntry = async (entry: DirectoryEntry) => {
    try {
      await window.api.duplicateEntry(entry.path)
      await loadDir(parentDir(entry.path))
    } catch (error) {
      notify(`创建副本失败：${error instanceof Error ? error.message : String(error)}`, 'error')
    }
  }
  const openEntryInFinder = (entry: DirectoryEntry) => {
    if (entry.isDir) void window.api.openPath(entry.path)
    else void window.api.showItemInFolder(entry.path)
  }
  const loadHistory = async () => {
    if (!sessionId) {
      setHistoryData({ loading: false, files: [] })
      return
    }
    setHistoryData((prev) => ({ loading: true, files: prev?.files ?? [] }))
    try {
      const res = await window.api.sessionFileHistories(sessionId)
      setHistoryData({
        loading: false,
        files: res.ok ? res.files : [],
        error: res.ok ? undefined : res.error || '读取文件修改历史失败'
      })
    } catch (error) {
      setHistoryData({
        loading: false,
        files: [],
        error: error instanceof Error ? error.message : String(error)
      })
    }
  }
  const openFileHistory = (entry: DirectoryEntry) => {
    if (!sessionId) return
    setSelectedPath(entry.path)
    setTab('history')
    setHistoryMode('files')
    setExpandedHistory((prev) => new Set(prev).add(entry.path))
  }
  useEffect(() => {
    if (tab === 'history') void loadHistory()
  }, [tab, sessionId])


  const tasks = sessionId
    ? (state?.tasks ?? []).filter((task) => task.sessionId === sessionId)
    : []
  const activeSession = sessionId ? state?.sessions.find((session) => session.id === sessionId) : undefined
  const sessionCommits = activeSession?.commits ?? []
  const commitGroups: Array<{ name: string; commits: typeof sessionCommits; roots: string[] }> = []
  const groupByRepo = new Map<string, { name: string; commits: typeof sessionCommits; roots: string[] }>()
  for (const commit of sessionCommits) {
    const name = commit.repoName || '未知仓库'
    let group = groupByRepo.get(name)
    if (!group) {
      group = { name, commits: [], roots: [] }
      groupByRepo.set(name, group)
      commitGroups.push(group)
    }
    group.commits.push(commit)
    const root = commit.repoRoot || commit.repoPath
    if (root && !group.roots.includes(root)) group.roots.push(root)
  }

  if (!state) return null

  if (!open) {
    return (
      <div className="flex w-8 shrink-0 flex-col items-center gap-1 border-l border-line bg-panel py-2">
        <button
          className="flex h-7 w-7 items-center justify-center rounded-md text-faint transition-colors hover:bg-hover hover:text-ink"
          title="展开任务侧栏"
          onClick={() => {
            setTab('tasks')
            setOpen(true)
          }}
        >
          <ListTodo size={14} strokeWidth={1.8} />
        </button>
        <button
          className="flex h-7 w-7 items-center justify-center rounded-md text-faint transition-colors hover:bg-hover hover:text-ink"
          title="展开文件侧栏"
          onClick={() => {
            setTab('files')
            setOpen(true)
          }}
        >
          <Files size={14} strokeWidth={1.8} />
        </button>
      </div>
    )
  }

  const visibleEntries = (dir: string) =>
    (cache[dir] ?? []).filter((entry) => showHidden || !entry.name.startsWith('.'))

  const renderEntries = (dir: string, depth: number): React.ReactNode =>
    visibleEntries(dir).map((entry) => {
      const isExpanded = expanded.has(entry.path)
      const targetDir = entry.isDir ? entry.path : parentDir(entry.path)
      return (
        <ContextMenu key={entry.path}>
          <ContextMenuTrigger asChild>
            <div>
              <div
                className={`group flex h-7 items-center gap-1 rounded pr-1 text-[12px] transition-colors ${
                  selectedPath === entry.path
                    ? 'bg-hover text-ink'
                    : 'text-muted hover:bg-hover/50 hover:text-ink'
                }`}
                style={{ paddingLeft: 8 + depth * 12 }}
                onContextMenu={() => setSelectedPath(entry.path)}
              >
                {entry.isDir ? (
                  <button
                    className="flex min-w-0 flex-1 items-center gap-1 text-left"
                    title={entry.path}
                    onClick={() => {
                      setSelectedPath(entry.path)
                      void toggleDir(entry.path)
                    }}
                  >
                    {isExpanded ? (
                      <ChevronDown size={12} className="shrink-0 text-faint" />
                    ) : (
                      <ChevronRight size={12} className="shrink-0 text-faint" />
                    )}
                    {isExpanded ? (
                      <FolderOpen size={13} strokeWidth={1.7} className="shrink-0 text-faint" />
                    ) : (
                      <Folder size={13} strokeWidth={1.7} className="shrink-0 text-faint" />
                    )}
                    <span className="truncate">{entry.name}</span>
                    {loading.has(entry.path) && <span className="ml-1 text-[10px] text-faint">…</span>}
                  </button>
                ) : (
                  <>
                    <button
                      className="flex min-w-0 flex-1 items-center gap-1 pl-[13px] text-left"
                      title={`打开 ${entry.path}`}
                      onClick={() => {
                        setSelectedPath(entry.path)
                        openFileTab({
                          cwd,
                          path: entry.path,
                          title: entry.name,
                          projectId,
                          sessionId
                        })
                      }}
                    >
                      <File size={13} strokeWidth={1.7} className="shrink-0 text-faint" />
                      <span className="truncate">{entry.name}</span>
                    </button>
                    <button
                      className="hidden shrink-0 rounded p-1 text-faint hover:bg-hover hover:text-ink group-hover:block"
                      title="在访达中显示"
                      onClick={() => void window.api.showItemInFolder(entry.path)}
                    >
                      <FolderOpen size={11} />
                    </button>
                  </>
                )}
              </div>
              {entry.isDir && isExpanded && renderEntries(entry.path, depth + 1)}
            </div>
          </ContextMenuTrigger>
          <ContextMenuContent className="min-w-[200px]">
            <ContextMenuItem onSelect={() => void handleNewEntry(targetDir, 'file')}>
              <FilePlus size={13} />
              新建文件
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => void handleNewEntry(targetDir, 'folder')}>
              <FolderPlus size={13} />
              新建文件夹
            </ContextMenuItem>
            <ContextMenuSeparator />
            {!entry.isDir && (
              <ContextMenuItem
                onSelect={() =>
                  openFileTab({
                    cwd,
                    path: entry.path,
                    title: entry.name,
                    projectId,
                    sessionId
                  })
                }
              >
                <File size={13} />
                打开文件
              </ContextMenuItem>
            )}
            {!entry.isDir && (
              <ContextMenuItem onSelect={() => void window.api.openPath(entry.path)}>
                <ExternalLink size={13} />
                用系统默认应用打开
              </ContextMenuItem>
            )}
            {!entry.isDir && sessionId && (
              <ContextMenuItem onSelect={() => openFileHistory(entry)}>
                <History size={13} />
                修改历史
              </ContextMenuItem>
            )}
            {!entry.isDir && (
              <ContextMenuItem onSelect={() => void handleDuplicateEntry(entry)}>
                <Files size={13} />
                创建副本
              </ContextMenuItem>
            )}
            <ContextMenuItem onSelect={() => openEntryInFinder(entry)}>
              <FolderOpen size={13} />
              在访达中显示
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => void copyText(entry.path, '路径')}>
              <Copy size={13} />
              复制路径
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => void copyText(relativePath(entry.path), '相对路径')}>
              <Copy size={13} />
              复制相对路径
            </ContextMenuItem>
            <ContextMenuItem
              onSelect={() =>
                void openTerminalTab({
                  cwd: targetDir,
                  title: `终端 · ${baseName(targetDir)}`,
                  projectId: projectId ?? null
                })
              }
            >
              <SquareTerminal size={13} />
              在终端中打开
            </ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem onSelect={() => void handleRenameEntry(entry)}>
              <Pencil size={13} />
              重命名
            </ContextMenuItem>
            <ContextMenuItem destructive onSelect={() => void handleDeleteEntry(entry)}>
              <Trash2 size={13} />
              删除
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>
      )
    })

  return (
    <>
      <div
        role="separator"
        aria-orientation="vertical"
        title="拖动调整侧栏宽度"
        className="w-1 shrink-0 cursor-col-resize bg-frame transition-colors hover:bg-line-strong"
        onMouseDown={(event) => {
          event.preventDefault()
          const startX = event.clientX
          const startWidth = width
          document.body.style.userSelect = 'none'
          const onMove = (moveEvent: MouseEvent) => {
            setWidth(Math.min(460, Math.max(240, startWidth + startX - moveEvent.clientX)))
          }
          const onUp = () => {
            document.body.style.userSelect = ''
            window.removeEventListener('mousemove', onMove)
          }
          window.addEventListener('mousemove', onMove)
          window.addEventListener('mouseup', onUp, { once: true })
        }}
      />
      <aside className="flex shrink-0 flex-col border-l border-line bg-panel" style={{ width }}>
        <div className="flex h-9 shrink-0 items-center gap-0.5 border-b border-line px-1.5">
          <button
            className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] transition-colors ${
              tab === 'tasks' ? 'bg-hover font-medium text-ink' : 'text-muted hover:bg-hover/50 hover:text-ink'
            }`}
            onClick={() => setTab('tasks')}
          >
            <ListTodo size={13} strokeWidth={1.8} />
            任务
            <span className="text-[10.5px] tabular-nums text-faint">{tasks.length}</span>
          </button>
          <button
            className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] transition-colors ${
              tab === 'files' ? 'bg-hover font-medium text-ink' : 'text-muted hover:bg-hover/50 hover:text-ink'
            }`}
            onClick={() => setTab('files')}
          >
            <Files size={13} strokeWidth={1.8} />
            文件
          </button>
          <button
            className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] transition-colors ${
              tab === 'history' ? 'bg-hover font-medium text-ink' : 'text-muted hover:bg-hover/50 hover:text-ink'
            }`}
            onClick={() => setTab('history')}
          >
            <History size={13} strokeWidth={1.8} />
            修改历史
          </button>
          <button
            className="ml-auto flex h-7 w-7 items-center justify-center rounded-md text-faint transition-colors hover:bg-hover hover:text-ink"
            title="收起侧栏"
            onClick={() => setOpen(false)}
          >
            <PanelRightClose size={14} strokeWidth={1.8} />
          </button>
        </div>

        {tab === 'tasks' ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            {tasks.length === 0 ? (
              <div className="px-3 py-6 text-center text-[11.5px] text-faint">该会话暂无关联任务</div>
            ) : (
              tasks.map((task) => {
                const style = columnStyle(state.taskColumns, task.statusId)
                const priority = priorityMeta(task.priority)
                const due = dueMeta(task.dueDate, false)
                const copyText = async (text: string, label: string) => {
                  try {
                    await navigator.clipboard.writeText(text)
                    notify(`已复制${label}`)
                  } catch {
                    notify('复制失败', 'error')
                  }
                }
                const taskText = [
                  `#${task.number} ${task.title}`,
                  task.description ? `描述：${task.description}` : '',
                  task.priority ? `优先级：${task.priority}` : '',
                  task.tags.length > 0 ? `标签：${task.tags.join('、')}` : '',
                  task.dueDate ? `截止日期：${task.dueDate}` : ''
                ]
                  .filter(Boolean)
                  .join('\n')
                return (
                  <ContextMenu key={task.id}>
                    <ContextMenuTrigger asChild>
                      <button
                        className="flex w-full flex-col gap-1 border-b border-line/60 px-3 py-2 text-left transition-colors hover:bg-hover/50"
                        onClick={() => openTask(task.id)}
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${style.dot}`} />
                          <span className="shrink-0 font-mono text-[10.5px] text-faint">#{task.number}</span>
                          <span className="min-w-0 flex-1 truncate text-[12px] text-ink">{task.title}</span>
                        </div>
                        <div className="flex items-center gap-2 pl-3 text-[10.5px] text-faint">
                          <span className={style.text}>{style.column?.name ?? task.statusId}</span>
                          {priority && <span className={priority.cls}>{priority.label}</span>}
                          {due && <span className={due.cls}>{due.label}</span>}
                        </div>
                      </button>
                    </ContextMenuTrigger>
                    <ContextMenuContent>
                      <ContextMenuItem onSelect={() => openTask(task.id)}>打开任务详情</ContextMenuItem>
                      <ContextMenuSeparator />
                      <ContextMenuSub>
                        <ContextMenuSubTrigger>状态</ContextMenuSubTrigger>
                        <ContextMenuSubContent>
                          <ContextMenuRadioGroup
                            value={task.statusId}
                            onValueChange={(value) => void updateTask(task.id, { statusId: value })}
                          >
                            {state.taskColumns.map((column) => (
                              <ContextMenuRadioItem key={column.id} value={column.id}>
                                {column.name}
                              </ContextMenuRadioItem>
                            ))}
                          </ContextMenuRadioGroup>
                        </ContextMenuSubContent>
                      </ContextMenuSub>
                      <ContextMenuSub>
                        <ContextMenuSubTrigger>优先级</ContextMenuSubTrigger>
                        <ContextMenuSubContent>
                          <ContextMenuRadioGroup
                            value={task.priority ?? '__none__'}
                            onValueChange={(value) =>
                              void updateTask(task.id, {
                                priority: (value === '__none__' ? null : value) as TaskPriority
                              })
                            }
                          >
                            {PRIORITY_OPTIONS.map((option) => (
                              <ContextMenuRadioItem
                                key={option.label}
                                value={option.value ?? '__none__'}
                              >
                                {option.label}
                              </ContextMenuRadioItem>
                            ))}
                          </ContextMenuRadioGroup>
                        </ContextMenuSubContent>
                      </ContextMenuSub>
                      <ContextMenuSeparator />
                      <ContextMenuItem onSelect={() => void copyText(task.title, '标题')}>
                        复制标题
                      </ContextMenuItem>
                      <ContextMenuItem onSelect={() => void copyText(taskText, '任务内容')}>
                        复制任务内容
                      </ContextMenuItem>
                      <ContextMenuSeparator />
                      <ContextMenuItem
                        destructive
                        onSelect={() => {
                          if (window.confirm(`删除任务 #${task.number}「${task.title}」？`)) {
                            void deleteTask(task.id)
                          }
                        }}
                      >
                        删除任务
                      </ContextMenuItem>
                    </ContextMenuContent>
                  </ContextMenu>
                )
              })
            )}
          </div>
        ) : tab === 'history' ? (
          <>
            <div className="flex shrink-0 items-center gap-0.5 border-b border-line/70 px-1.5 py-1">
              <button
                className={`inline-flex h-6 items-center gap-1 rounded px-2 text-[11.5px] transition-colors ${
                  historyMode === 'files' ? 'bg-hover font-medium text-ink' : 'text-muted hover:bg-hover/50 hover:text-ink'
                }`}
                onClick={() => setHistoryMode('files')}
              >
                <FileText size={12} />
                文件
                {historyData && <span className="text-[10px] tabular-nums text-faint">{historyData.files.length}</span>}
              </button>
              <button
                className={`inline-flex h-6 items-center gap-1 rounded px-2 text-[11.5px] transition-colors ${
                  historyMode === 'git' ? 'bg-hover font-medium text-ink' : 'text-muted hover:bg-hover/50 hover:text-ink'
                }`}
                onClick={() => setHistoryMode('git')}
              >
                <History size={12} />
                Git
                <span className="text-[10px] tabular-nums text-faint">{sessionCommits.length}</span>
              </button>
              {historyMode === 'files' && (
                <button
                  className="ml-auto rounded p-1 text-faint transition-colors hover:bg-hover hover:text-ink"
                  title="刷新修改历史"
                  onClick={() => void loadHistory()}
                >
                  <RefreshCw size={12} className={historyData?.loading ? 'animate-spin' : ''} />
                </button>
              )}
            </div>
            {historyMode === 'files' ? (
              <div className="min-h-0 flex-1 overflow-y-auto">
                {!sessionId ? (
                  <div className="px-3 py-6 text-center text-[11.5px] text-faint">
                    该工作区没有关联会话，无法查看文件修改历史
                  </div>
                ) : historyData?.loading && historyData.files.length === 0 ? (
                  <div className="flex items-center justify-center gap-1.5 py-6 text-[11.5px] text-faint">
                    <Loader2 size={12} className="animate-spin" />
                    正在读取修改历史…
                  </div>
                ) : historyData?.error ? (
                  <div className="px-3 py-3 text-[11.5px] text-bad">{historyData.error}</div>
                ) : !historyData || historyData.files.length === 0 ? (
                  <div className="px-3 py-6 text-center text-[11.5px] text-faint">
                    该会话没有记录文件编辑差异
                  </div>
                ) : (
                  historyData.files.map((file) => {
                    const open = expandedHistory.has(file.path)
                    const latest = file.events[0]?.ts
                    return (
                      <div key={file.path} className="border-b border-line/60 last:border-b-0">
                        <button
                          className="flex w-full items-center gap-1.5 px-2 py-2 text-left transition-colors hover:bg-hover/50"
                          onClick={() =>
                            setExpandedHistory((prev) => {
                              const next = new Set(prev)
                              if (next.has(file.path)) next.delete(file.path)
                              else next.add(file.path)
                              return next
                            })
                          }
                        >
                          {open ? (
                            <ChevronDown size={12} className="shrink-0 text-faint" />
                          ) : (
                            <ChevronRight size={12} className="shrink-0 text-faint" />
                          )}
                          <FileText size={12} className="shrink-0 text-faint" />
                          <span
                            className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-ink"
                            title={file.path}
                          >
                            {relativePath(file.path)}
                          </span>
                          <span className="shrink-0 text-[10.5px] text-faint">{file.events.length} 次</span>
                        </button>
                        <div className="flex items-center gap-2 px-7 pb-1.5 text-[10.5px] text-faint">
                          <span>最近修改 {latest ? formatTime(latest) : '—'}</span>
                        </div>
                        {open && (
                          <div className="border-t border-line/70 bg-frame/40 px-2 py-2">
                            {file.events.map((event, index) => (
                              <div key={index} className="mb-3 last:mb-0">
                                <div className="mb-1 flex items-center gap-2 text-[10.5px] text-faint">
                                  <span className="text-muted">{event.tool}</span>
                                  <span>·</span>
                                  <span>{formatTime(event.ts)}</span>
                                  <span className="ml-auto flex items-center gap-1.5">
                                    {event.additions > 0 && <span className="text-ok">+{event.additions}</span>}
                                    {event.deletions > 0 && <span className="text-bad">-{event.deletions}</span>}
                                  </span>
                                </div>
                                <div className="max-h-[260px] overflow-auto rounded-md border border-line bg-[#0d0d0f]">
                                  <DiffLines diff={event.diff} maxLines={400} />
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })
                )}
              </div>
            ) : (
              <div className="min-h-0 flex-1 overflow-y-auto">
                {!sessionId ? (
                  <div className="px-3 py-6 text-center text-[11.5px] text-faint">
                    该工作区没有关联会话，无法查看 Git 提交
                  </div>
                ) : sessionCommits.length === 0 ? (
                  <div className="px-3 py-6 text-center text-[11.5px] text-faint">
                    该会话没有记录 Git 提交
                  </div>
                ) : (
                  commitGroups.map((group) => {
                    const collapsed = !!collapsedHistoryRepos[group.name]
                    return (
                      <div key={group.name} className="border-b border-line/60 last:border-b-0">
                        <button
                          className="flex h-8 w-full items-center gap-1.5 bg-frame/50 px-2 text-left transition-colors hover:bg-hover/40"
                          title={group.roots.join('\n')}
                          onClick={() =>
                            setCollapsedHistoryRepos((prev) => ({ ...prev, [group.name]: !prev[group.name] }))
                          }
                        >
                          {collapsed ? (
                            <ChevronRight size={11} className="shrink-0 text-faint" />
                          ) : (
                            <ChevronDown size={11} className="shrink-0 text-faint" />
                          )}
                          <Folder size={12} strokeWidth={1.8} className="shrink-0 text-faint" />
                          <span className="min-w-0 flex-1 truncate font-mono text-[11px] font-semibold text-muted">
                            {group.name}
                          </span>
                          <span className="shrink-0 text-[10px] tabular-nums text-faint">
                            {group.commits.length} 个提交
                          </span>
                        </button>
                        {!collapsed && (
                          <div className="divide-y divide-line/60">
                            {group.commits.map((commit) => (
                              <CommitRow
                                key={`${commit.repoPath}-${commit.hash}-${commit.committedAt}`}
                                commit={commit}
                                sessionCwd={activeSession?.cwd ?? cwd}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })
                )}
              </div>
            )}
          </>
        ) : (
          <>
            <div className="flex shrink-0 items-center gap-1 border-b border-line/70 px-2 py-1.5">
              <span className="min-w-0 flex-1 truncate font-mono text-[10.5px] text-faint" title={cwd}>
                {cwd}
              </span>
              <button
                className="rounded p-1 text-faint transition-colors hover:bg-hover hover:text-ink"
                title={showHidden ? '隐藏隐藏文件' : '显示隐藏文件'}
                onClick={() => setShowHidden((value) => !value)}
              >
                {showHidden ? <Eye size={12} /> : <EyeOff size={12} />}
              </button>
              <button
                className="rounded p-1 text-faint transition-colors hover:bg-hover hover:text-ink"
                title="刷新文件"
                onClick={() => void refreshFiles()}
              >
                <RefreshCw size={12} className={loading.size > 0 ? 'animate-spin' : ''} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto py-1">
              {fileError ? (
                <div className="px-3 py-3 text-[11.5px] text-bad">{fileError}</div>
              ) : cache[cwd] ? (
                <div>{renderEntries(cwd, 0)}</div>
              ) : (
                <div className="px-3 py-4 text-center text-[11.5px] text-faint">正在加载目录…</div>
              )}
            </div>
          </>
        )}
      </aside>
    </>
  )
}
