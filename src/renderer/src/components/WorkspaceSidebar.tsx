import { useCallback, useEffect, useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  File,
  FilePlus,
  Folder,
  FolderOpen,
  FolderPlus,
  ListTodo,
  Files,
  PanelRightClose,
  Pencil,
  RefreshCw,
  SquareTerminal,
  Trash2
} from 'lucide-react'
import type { DirectoryEntry } from '@shared/types'
import type { TaskPriority } from '@shared/types'
import { useAppStore } from '@/store'
import { PRIORITY_OPTIONS, columnStyle, dueMeta, priorityMeta } from '@/lib/task'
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

type SidebarTab = 'tasks' | 'files'

export function WorkspaceSidebar({ cwd, sessionId, projectId }: { cwd: string; sessionId?: string; projectId?: string | null }) {
  const state = useAppStore((s) => s.state)
  const openTask = useAppStore((s) => s.openTask)
  const updateTask = useAppStore((s) => s.updateTask)
  const deleteTask = useAppStore((s) => s.deleteTask)
  const openTerminalTab = useAppStore((s) => s.openTerminalTab)
  const notify = useAppStore((s) => s.notify)
  const [tab, setTab] = useState<SidebarTab>(() =>
    localStorage.getItem('setaria.workspaceSidebarTab') === 'files' ? 'files' : 'tasks'
  )
  const [open, setOpen] = useState(() => localStorage.getItem('setaria.workspaceSidebarOpen') !== '0')
  const [width, setWidth] = useState(() => {
    const saved = Number(localStorage.getItem('setaria.workspaceSidebarWidth'))
    return Number.isFinite(saved) && saved >= 240 && saved <= 460 ? saved : 300
  })
  const [cache, setCache] = useState<Record<string, DirectoryEntry[]>>({})
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState<Set<string>>(new Set())
  const [fileError, setFileError] = useState('')
  const [showHidden, setShowHidden] = useState(false)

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
    setFileError('')
    if (cwd) void loadDir(cwd)
  }, [cwd, loadDir])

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

  const tasks = sessionId
    ? (state?.tasks ?? []).filter((task) => task.sessionId === sessionId)
    : []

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
                className="group flex h-7 items-center gap-1 pr-1 text-[12px] text-muted transition-colors hover:bg-hover/50"
                style={{ paddingLeft: 8 + depth * 12 }}
              >
                {entry.isDir ? (
                  <button
                    className="flex min-w-0 flex-1 items-center gap-1 text-left"
                    title={entry.path}
                    onClick={() => void toggleDir(entry.path)}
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
                      className="flex min-w-0 flex-1 items-center gap-1 pl-[13px] text-left hover:text-ink"
                      title={`打开 ${entry.path}`}
                      onClick={() => void window.api.openPath(entry.path)}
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
              <ContextMenuItem onSelect={() => void window.api.openPath(entry.path)}>
                <File size={13} />
                打开文件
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
