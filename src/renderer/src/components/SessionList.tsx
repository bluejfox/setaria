import { MessagesSquare } from 'lucide-react'
import type { SessionInfo } from '@shared/types'
import { projectById, useAppStore } from '@/store'
import { formatTime } from '@/lib/format'

export function SessionList({
  sessions,
  hideProject = false
}: {
  sessions: SessionInfo[]
  hideProject?: boolean
}) {
  const projects = useAppStore((s) => s.state?.projects ?? [])
  const openSession = useAppStore((s) => s.openSession)

  return (
    <div className="overflow-hidden rounded-lg border border-line bg-panel">
      {sessions.map((session, index) => {
        const project = projectById(projects, session.projectId)
        return (
          <button
            key={session.id}
            onClick={() => openSession(session.id)}
            className={`flex w-full items-start gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-hover/40 ${
              index > 0 ? 'border-t border-line' : ''
            }`}
          >
            <MessagesSquare size={14} strokeWidth={1.8} className="mt-0.5 shrink-0 text-faint" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-[13px] font-medium text-ink">{session.title}</span>
                {!hideProject && (
                  <span className="shrink-0 text-[11px] text-faint">{project?.name ?? '未归类'}</span>
                )}
              </div>
              <p className="mt-0.5 truncate text-[12px] text-muted">
                {session.firstPrompt || '（无首条文本请求）'}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 text-[11px] text-faint">
                <span>{formatTime(session.updatedAt)}</span>
                <span>·</span>
                <span>{session.messageCount} 条消息</span>
                {session.taskTotal > 0 && (
                  <>
                    <span>·</span>
                    <span>
                      任务 {session.taskCompleted}/{session.taskTotal}
                    </span>
                  </>
                )}
                {(session.changedFiles?.length ?? 0) > 0 && (
                  <>
                    <span>·</span>
                    <span>改动 {session.changedFiles.length} 文件</span>
                  </>
                )}
                {(session.branches?.length ?? 0) > 0 && (
                  <>
                    <span>·</span>
                    <span className="max-w-[180px] truncate font-mono">{session.branches[session.branches.length - 1]}</span>
                  </>
                )}
                {(session.commits?.length ?? 0) > 0 && (
                  <>
                    <span>·</span>
                    <span>{session.commits.length} 个提交</span>
                  </>
                )}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2.5 self-center text-[11px]">
              {session.taskUnconfirmed > 0 && <span className="text-warn">{session.taskUnconfirmed} 待确认</span>}
              {session.taskOpen > 0 && <span className="text-info">{session.taskOpen} 未完成</span>}
            </div>
          </button>
        )
      })}
    </div>
  )
}
