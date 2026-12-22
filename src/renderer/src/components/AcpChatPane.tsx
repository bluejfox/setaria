import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Check, Circle, Loader2, ShieldAlert, Square, X } from 'lucide-react'
import { useAppStore, type AcpTabState } from '@/store'

const PLAN_STATUS: Record<string, string> = {
  pending: '未开始',
  in_progress: '进行中',
  completed: '已完成'
}

export function AcpChatPane({ tabId }: { tabId: string }) {
  const tab = useAppStore((s) => s.tabs.find((item) => item.id === tabId)) as AcpTabState | undefined
  const sendAcpPrompt = useAppStore((s) => s.sendAcpPrompt)
  const cancelAcp = useAppStore((s) => s.cancelAcp)
  const respondAcpPermission = useAppStore((s) => s.respondAcpPermission)
  const setAcpMode = useAppStore((s) => s.setAcpMode)
  const [draft, setDraft] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const lastMessageText = tab?.messages[tab.messages.length - 1]?.text ?? ''
  const messageCount = tab?.messages.length ?? 0
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [tabId, messageCount, lastMessageText, tab?.plan.length, tab?.permission?.requestId])

  if (!tab) return null

  const busy = tab.status === 'loading' || tab.status === 'running'
  const disabled = tab.status === 'loading' || tab.status === 'running' || tab.status === 'closed'
  const activeTools = tab.tools.filter((tool) => tool.status === 'in_progress' || tool.status === 'pending')

  const submit = () => {
    const text = draft.trim()
    if (!text || disabled) return
    setDraft('')
    void sendAcpPrompt(tab.id, text)
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line px-3 text-[11px] text-faint">
        <span className="font-medium text-muted">ACP</span>
        <span>·</span>
        <span className="truncate font-mono">{tab.cwd}</span>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {tab.modes && (
            <select
              value={tab.modes.currentModeId}
              onChange={(event) => void setAcpMode(tab.id, event.target.value)}
              className="h-6 rounded-md border border-line bg-panel px-1.5 text-[11.5px] text-muted outline-none hover:text-ink focus:border-line-strong"
              title="权限模式"
            >
              {tab.modes.availableModes.map((mode) => (
                <option key={mode.id} value={mode.id} className="bg-panel2 text-ink">
                  {mode.name}
                </option>
              ))}
            </select>
          )}
          {tab.sessionId && <span className="font-mono">{tab.sessionId.slice(0, 8)}</span>}
        </div>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-4">
        {tab.plan.length > 0 && (
          <div className="mb-4 rounded-lg border border-line bg-panel px-3 py-2.5">
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-faint">计划</div>
            <div className="flex flex-col gap-1">
              {tab.plan.map((entry, index) => (
                <div key={`${entry.content}-${index}`} className="flex items-start gap-2 text-[12px] leading-5">
                  <PlanIcon status={entry.status} />
                  <span className={entry.status === 'completed' ? 'text-muted' : 'text-ink'}>{entry.content}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab.status === 'loading' && tab.messages.length === 0 ? (
          <div className="flex items-center gap-2 py-6 text-[12.5px] text-muted">
            <Loader2 size={13} className="animate-spin" />
            正在连接 Claude Code…
          </div>
        ) : tab.messages.length === 0 ? (
          <div className="py-8 text-center text-[12.5px] text-faint">
            发送一条消息开始会话；Claude 的回复、工具调用和计划会显示在这里
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {tab.messages.map((message) =>
              message.role === 'user' ? (
                <div key={message.id} className="flex justify-end">
                  <div className="max-w-[80%] whitespace-pre-wrap break-words rounded-lg bg-panel2 px-3 py-2 text-[13px] leading-5 text-ink">
                    {message.text}
                  </div>
                </div>
              ) : (
                <div
                  key={message.id}
                  className="selectable whitespace-pre-wrap break-words text-[13px] leading-[22px] text-ink"
                >
                  {message.text}
                </div>
              )
            )}
            {tab.status === 'running' && (
              <div className="flex items-center gap-1.5 text-[11.5px] text-faint">
                <Loader2 size={12} className="animate-spin" />
                {activeTools.length > 0 ? `正在执行：${activeTools[activeTools.length - 1].title}` : '思考中…'}
              </div>
            )}
          </div>
        )}

        {tab.tools.length > 0 && (
          <details className="mt-4">
            <summary className="cursor-pointer select-none text-[11px] text-faint hover:text-muted">
              工具调用（{tab.tools.length}）
              {activeTools.length > 0 && ` · 进行中 ${activeTools.length}`}
            </summary>
            <div className="mt-2 flex max-h-48 flex-col gap-1 overflow-y-auto rounded-md border border-line bg-panel px-2.5 py-2">
              {tab.tools.map((tool) => (
                <div key={tool.toolCallId} className="flex items-center gap-2 text-[11.5px] text-muted">
                  <ToolDot status={tool.status} />
                  <span className="truncate">{tool.title}</span>
                  <span className="ml-auto shrink-0 text-faint">{tool.status}</span>
                </div>
              ))}
            </div>
          </details>
        )}
      </div>

      {tab.error && (
        <div className="mx-4 mb-2 flex items-start gap-2 rounded-md border border-bad/30 bg-bad/10 px-3 py-2 text-[12px] leading-5 text-bad">
          <ShieldAlert size={13} className="mt-0.5 shrink-0" />
          <span className="selectable break-words">{tab.error}</span>
        </div>
      )}
      {tab.status === 'closed' && !tab.error && (
        <div className="mx-4 mb-2 rounded-md border border-line bg-panel px-3 py-2 text-[12px] text-faint">
          会话已关闭
        </div>
      )}

      {tab.permission && (
        <div className="mx-4 mb-2 rounded-lg border border-warn/30 bg-warn/[0.06] p-3">
          <div className="text-[12px] font-medium text-warn">需要确认</div>
          <div className="mt-0.5 text-[12.5px] text-ink">{tab.permission.title}</div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {tab.permission.options.map((option) => {
              const isAllowOnce = option.kind === 'allow_once'
              const isReject = option.kind?.startsWith('reject')
              return (
                <button
                  key={option.optionId}
                  className={`inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-[12px] transition-colors ${
                    isAllowOnce
                      ? 'bg-primary font-medium text-primary-fg hover:opacity-90'
                      : isReject
                        ? 'text-muted hover:bg-hover hover:text-ink'
                        : 'border border-line text-muted hover:bg-hover hover:text-ink'
                  }`}
                  onClick={() => void respondAcpPermission(tab.id, option.optionId)}
                >
                  {isAllowOnce && <Check size={12} />}
                  {isReject && <X size={12} />}
                  {option.name}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <div className="shrink-0 border-t border-line p-3">
        <div className="rounded-lg border border-line bg-panel px-2 py-1.5 focus-within:border-line-strong">
          <textarea
            ref={inputRef}
            rows={2}
            value={draft}
            disabled={disabled}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault()
                submit()
              }
            }}
            placeholder={tab.status === 'closed' ? '会话已关闭' : '给 Claude Code 发消息…（Enter 发送，Shift+Enter 换行）'}
            className="max-h-40 w-full resize-none bg-transparent px-1 py-1 text-[13px] leading-5 text-ink outline-none placeholder:text-faint disabled:opacity-50"
          />
          <div className="mt-1 flex items-center justify-between px-1">
            <span className="text-[11px] text-faint">
              {busy ? 'Claude Code 正在处理' : 'ACP · Claude Agent'}
            </span>
            {tab.status === 'running' ? (
              <button
                className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2.5 text-[12px] text-muted transition-colors hover:bg-hover hover:text-ink"
                onClick={() => void cancelAcp(tab.id)}
              >
                <Square size={11} />
                停止
              </button>
            ) : (
              <button
                className="inline-flex h-7 items-center gap-1.5 rounded-md bg-primary px-2.5 text-[12px] font-medium text-primary-fg transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                disabled={disabled || !draft.trim()}
                onClick={submit}
              >
                <ArrowUp size={12} />
                发送
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function PlanIcon({ status }: { status: string }) {
  if (status === 'completed') return <Check size={13} className="mt-1 shrink-0 text-ok" />
  if (status === 'in_progress') return <Loader2 size={13} className="mt-1 shrink-0 animate-spin text-info" />
  return <Circle size={11} className="mt-1.5 shrink-0 text-faint" />
}

function ToolDot({ status }: { status: string }) {
  const color =
    status === 'completed'
      ? 'bg-ok'
      : status === 'failed' || status === 'error'
        ? 'bg-bad'
        : status === 'in_progress'
          ? 'bg-info'
          : 'bg-faint'
  return <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${color}`} />
}
