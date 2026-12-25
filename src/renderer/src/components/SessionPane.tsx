import { useAppStore } from '@/store'
import { TerminalPane } from '@/components/TerminalPane'
import { AcpChatPane } from '@/components/AcpChatPane'
import { ChangesPane } from '@/components/ChangesPane'
import { WorkspaceSidebar } from '@/components/WorkspaceSidebar'
import { FilePane } from '@/components/FilePane'

export function SessionPane() {
  const tabs = useAppStore((s) => s.tabs)
  const activeTabId = useAppStore((s) => s.activeTabId)
  const tab = tabs.find((item) => item.id === activeTabId)
  if (!tab) return null

  const terminal = tab.kind === 'terminal'

  return (
    <div className={`flex h-full min-h-0 flex-col ${terminal ? '' : 'px-4 py-3'}`}>
      <div
        className={`flex min-h-0 flex-1 flex-col overflow-hidden ${
          terminal ? 'bg-[#0d0d0f]' : 'rounded-lg border border-line bg-panel'
        }`}
      >
        {tab.kind === 'changes' ? (
          <ChangesPane cwd={tab.cwd} />
        ) : (
          <div className="flex min-h-0 flex-1">
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              {tab.kind === 'terminal' ? (
                <TerminalPane tabId={tab.id} active />
              ) : tab.kind === 'file' ? (
                <FilePane tab={tab} />
              ) : (
                <AcpChatPane tabId={tab.id} />
              )}
            </div>
            <WorkspaceSidebar
              cwd={tab.cwd}
              projectId={tab.projectId ?? null}
              sessionId={
                tab.kind === 'terminal'
                  ? tab.sessionId ?? tab.resumeSessionId
                  : tab.kind === 'file'
                    ? tab.sessionId
                    : tab.sessionId
              }
            />
          </div>
        )}
      </div>
    </div>
  )
}
