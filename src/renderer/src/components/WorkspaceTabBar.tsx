import { useRef, useState } from 'react'
import {
  Copy,
  CopyX,
  ExternalLink,
  FileDiff,
  FileText,
  ListX,
  MessageSquare,
  Pencil,
  Pin,
  PinOff,
  Plus,
  SquareTerminal,
  X
} from 'lucide-react'
import { useAppStore, type WorkspaceTab } from '@/store'
import { relativeTo } from '@/lib/format'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from './ContextMenu'

function statusDot(tab: WorkspaceTab): string {
  if (tab.kind === 'changes' || tab.kind === 'file') return ''
  if (tab.kind === 'terminal') return tab.status === 'running' ? 'bg-ok' : 'bg-faint'
  switch (tab.status) {
    case 'loading':
      return 'bg-warn animate-pulse'
    case 'running':
      return 'bg-info'
    case 'error':
      return 'bg-bad'
    default:
      return 'bg-faint'
  }
}

function TabIcon({ tab }: { tab: WorkspaceTab }) {
  if (tab.kind === 'terminal') return <SquareTerminal size={12} strokeWidth={1.8} />
  if (tab.kind === 'acp') return <MessageSquare size={12} strokeWidth={1.8} />
  if (tab.kind === 'file') return <FileText size={12} strokeWidth={1.8} />
  return <FileDiff size={12} strokeWidth={1.8} />
}

export function WorkspaceTabBar({ onNewChat }: { onNewChat: () => void }) {
  const tabs = useAppStore((s) => s.tabs)
  const activeTabId = useAppStore((s) => s.activeTabId)
  const setActiveTab = useAppStore((s) => s.setActiveTab)
  const closeTab = useAppStore((s) => s.closeTab)
  const closeOtherTabs = useAppStore((s) => s.closeOtherTabs)
  const closeAllTabs = useAppStore((s) => s.closeAllTabs)
  const renameTab = useAppStore((s) => s.renameTab)
  const togglePinTab = useAppStore((s) => s.togglePinTab)
  const [editing, setEditing] = useState<{ id: string; value: string } | null>(null)
  const skipFocusRestoreRef = useRef(false)
  const inputRef = useRef<HTMLInputElement>(null)

  if (tabs.length === 0) return null

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      useAppStore.getState().notify(`已复制${label}`)
    } catch {
      useAppStore.getState().notify('复制失败', 'error')
    }
  }

  const commitRename = () => {
    if (!editing) return
    renameTab(editing.id, editing.value)
    setEditing(null)
  }

  const hasUnpinned = tabs.some((tab) => !tab.pinned)

  return (
    <div className="flex h-9 shrink-0 items-center gap-1 border-b border-line bg-frame px-2">
      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
        {tabs.map((tab) => {
          const active = tab.id === activeTabId
          const dot = statusDot(tab)
          const isEditing = editing?.id === tab.id
          return (
            <ContextMenu key={tab.id}>
              <ContextMenuTrigger asChild>
                <div
                  className={`flex h-7 shrink-0 items-center gap-1.5 rounded-md pl-2 pr-1 text-[12px] transition-colors ${
                    active ? 'bg-hover text-ink' : 'text-muted hover:bg-hover/50 hover:text-ink'
                  }`}
                >
                  {isEditing ? (
                    <>
                      <TabIcon tab={tab} />
                      <input
                        ref={inputRef}
                        value={editing.value}
                        className="h-5 w-[130px] rounded border border-line bg-panel2 px-1.5 text-[12px] text-ink outline-none focus:border-line-strong"
                        onChange={(event) => setEditing({ id: tab.id, value: event.target.value })}
                        onClick={(event) => event.stopPropagation()}
                        onFocus={(event) => event.currentTarget.select()}
                        onBlur={commitRename}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault()
                            commitRename()
                          } else if (event.key === 'Escape') {
                            event.preventDefault()
                            setEditing(null)
                          }
                        }}
                      />
                    </>
                  ) : (
                    <button
                      className="flex min-w-0 items-center gap-1.5"
                      title={tab.title}
                      onClick={() => setActiveTab(tab.id)}
                    >
                      <TabIcon tab={tab} />
                      <span className="max-w-[180px] truncate">{tab.title}</span>
                    </button>
                  )}
                  {tab.pinned && !isEditing && (
                    <Pin size={10} className="shrink-0 text-faint" aria-label="已固定" />
                  )}
                  {dot && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dot}`} />}
                  <button
                    className="rounded p-0.5 text-faint transition-colors hover:bg-panel2 hover:text-ink"
                    title="关闭"
                    onClick={() => void closeTab(tab.id)}
                  >
                    <X size={11} />
                  </button>
                </div>
              </ContextMenuTrigger>
              <ContextMenuContent
                onCloseAutoFocus={(event) => {
                  if (!skipFocusRestoreRef.current) return
                  skipFocusRestoreRef.current = false
                  event.preventDefault()
                  requestAnimationFrame(() => {
                    inputRef.current?.focus()
                    inputRef.current?.select()
                  })
                }}
              >
                <ContextMenuItem
                  onSelect={() => {
                    skipFocusRestoreRef.current = true
                    setEditing({ id: tab.id, value: tab.title })
                  }}
                >
                  <Pencil size={13} />
                  重命名标签
                </ContextMenuItem>
                <ContextMenuItem onSelect={() => togglePinTab(tab.id)}>
                  {tab.pinned ? <PinOff size={13} /> : <Pin size={13} />}
                  {tab.pinned ? '取消固定' : '固定标签'}
                </ContextMenuItem>
                <ContextMenuSeparator />
                <ContextMenuItem onSelect={() => void closeTab(tab.id)}>
                  <X size={13} />
                  关闭
                </ContextMenuItem>
                <ContextMenuItem
                  disabled={!tabs.some((item) => item.id !== tab.id && !item.pinned)}
                  onSelect={() => void closeOtherTabs(tab.id)}
                >
                  <CopyX size={13} />
                  关闭其他标签
                </ContextMenuItem>
                <ContextMenuItem disabled={!hasUnpinned} onSelect={() => void closeAllTabs()}>
                  <ListX size={13} />
                  关闭全部标签
                </ContextMenuItem>
                {tab.kind === 'file' && (
                  <>
                    <ContextMenuSeparator />
                    <ContextMenuItem onSelect={() => void copyText(tab.path, '路径')}>
                      <Copy size={13} />
                      复制路径
                    </ContextMenuItem>
                    <ContextMenuItem onSelect={() => void copyText(relativeTo(tab.path, tab.cwd), '相对路径')}>
                      <Copy size={13} />
                      复制相对路径
                    </ContextMenuItem>
                    <ContextMenuSeparator />
                    <ContextMenuItem onSelect={() => void window.api.showItemInFolder(tab.path)}>
                      <ExternalLink size={13} />
                      在访达中显示
                    </ContextMenuItem>
                  </>
                )}
              </ContextMenuContent>
            </ContextMenu>
          )
        })}
      </div>
      <button
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-faint transition-colors hover:bg-hover hover:text-ink"
        title="在当前项目新建对话"
        onClick={onNewChat}
      >
        <Plus size={14} />
      </button>
    </div>
  )
}
