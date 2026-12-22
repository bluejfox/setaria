import { SquareTerminal, XCircle } from 'lucide-react'
import { useAppStore } from '@/store'
import { TerminalPane } from '@/components/TerminalPane'
import { AcpChatPane } from '@/components/AcpChatPane'
import { ChangesPane } from '@/components/ChangesPane'

export function SessionPane() {
  const tabs = useAppStore((s) => s.tabs)
  const activeTabId = useAppStore((s) => s.activeTabId)
  const closeTab = useAppStore((s) => s.closeTab)
  const tab = tabs.find((item) => item.id === activeTabId)
  if (!tab) return null

  return (
    <div className="flex h-full min-h-0 flex-col px-4 py-3">
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-line bg-panel">
        {tab.kind === 'terminal' ? (
          <>
            <div className="flex h-8 shrink-0 items-center gap-2 border-b border-line px-3 text-[11px] text-faint">
              <SquareTerminal size={12} strokeWidth={1.8} />
              <span className="font-medium text-muted">{tab.title}</span>
              <span className="truncate font-mono">{tab.cwd}</span>
              <div className="ml-auto flex shrink-0 items-center gap-2">
                <span className={tab.status === 'running' ? 'text-ok' : ''}>
                  {tab.status === 'running'
                    ? '运行中'
                    : `已退出${tab.exitCode !== undefined ? ` (${tab.exitCode})` : ''}`}
                </span>
                {tab.status === 'running' && (
                  <button
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-faint transition-colors hover:bg-hover hover:text-bad"
                    onClick={() => void closeTab(tab.id)}
                    title="关闭终端"
                  >
                    <XCircle size={12} />
                    关闭
                  </button>
                )}
              </div>
            </div>
            <div className="min-h-0 flex-1">
              <TerminalPane tabId={tab.id} active />
            </div>
          </>
        ) : tab.kind === 'acp' ? (
          <AcpChatPane tabId={tab.id} />
        ) : (
          <ChangesPane cwd={tab.cwd} />
        )}
      </div>
    </div>
  )
}
