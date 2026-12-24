import { FileDiff, MessageSquare, Plus, SquareTerminal, X } from 'lucide-react'
import { useAppStore, type WorkspaceTab } from '@/store'

function statusDot(tab: WorkspaceTab): string {
  if (tab.kind === 'changes') return ''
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
  return <FileDiff size={12} strokeWidth={1.8} />
}

export function WorkspaceTabBar({ onNewChat }: { onNewChat: () => void }) {
  const tabs = useAppStore((s) => s.tabs)
  const activeTabId = useAppStore((s) => s.activeTabId)
  const setActiveTab = useAppStore((s) => s.setActiveTab)
  const closeTab = useAppStore((s) => s.closeTab)

  if (tabs.length === 0) return null

  return (
    <div className="flex h-9 shrink-0 items-center gap-1 border-b border-line bg-frame px-2">
      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
        {tabs.map((tab) => {
          const active = tab.id === activeTabId
          const dot = statusDot(tab)
          return (
            <div
              key={tab.id}
              className={`flex h-7 shrink-0 items-center gap-1.5 rounded-md pl-2 pr-1 text-[12px] transition-colors ${
                active ? 'bg-hover text-ink' : 'text-muted hover:bg-hover/50 hover:text-ink'
              }`}
            >
              <button
                className="flex min-w-0 items-center gap-1.5"
                title={tab.title}
                onClick={() => setActiveTab(tab.id)}
              >
                <TabIcon tab={tab} />
                <span className="max-w-[180px] truncate">{tab.title}</span>
              </button>
              {dot && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dot}`} />}
              <button
                className="rounded p-0.5 text-faint transition-colors hover:bg-panel2 hover:text-ink"
                title="关闭"
                onClick={() => void closeTab(tab.id)}
              >
                <X size={11} />
              </button>
            </div>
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
