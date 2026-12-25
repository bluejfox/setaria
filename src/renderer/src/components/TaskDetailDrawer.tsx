import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  CircleDot,
  MessageSquare,
  Pencil,
  Plus,
  SquareTerminal,
  Trash2,
  X
} from 'lucide-react'
import type { TaskPriority } from '@shared/types'
import { useAppStore } from '@/store'
import { HARNESS_STATUS_LABEL, formatDateTime, formatTime } from '@/lib/format'
import { PRIORITY_OPTIONS, columnStyle, isClosedStatus, priorityMeta } from '@/lib/task'
import { Select } from '@/components/Select'

const INPUT =
  'w-full rounded-md border border-line bg-frame px-2.5 py-1.5 text-[12.5px] text-ink outline-none transition-colors placeholder:text-faint focus:border-line-strong focus:ring-2 focus:ring-ink/10'
const FIELD_LABEL = 'mb-1 block text-[11px] font-semibold uppercase tracking-wider text-faint'
const ACTION_BTN =
  'inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[12px] transition-colors'

export function TaskDetailDrawer() {
  const selectedTaskId = useAppStore((s) => s.selectedTaskId)
  const state = useAppStore((s) => s.state)
  const updateTask = useAppStore((s) => s.updateTask)
  const addTaskComment = useAppStore((s) => s.addTaskComment)
  const updateTaskComment = useAppStore((s) => s.updateTaskComment)
  const deleteTaskComment = useAppStore((s) => s.deleteTaskComment)
  const deleteTask = useAppStore((s) => s.deleteTask)
  const startTaskSession = useAppStore((s) => s.startTaskSession)
  const closeTask = useAppStore((s) => s.closeTask)
  const openSession = useAppStore((s) => s.openSession)

  const task = state?.tasks.find((item) => item.id === selectedTaskId)
  const columns = state?.taskColumns ?? []
  const projects = state?.projects ?? []

  const [titleDraft, setTitleDraft] = useState('')
  const [editingTitle, setEditingTitle] = useState(false)
  const skipTitleBlurRef = useRef(false)
  const [descriptionDraft, setDescriptionDraft] = useState('')
  const [tagInput, setTagInput] = useState('')
  const [comment, setComment] = useState('')
  const [detailTab, setDetailTab] = useState<'comments' | 'activity'>('comments')
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null)
  const [editCommentText, setEditCommentText] = useState('')

  useEffect(() => {
    if (!task) return
    setTitleDraft(task.title)
    setEditingTitle(false)
    setDescriptionDraft(task.description)
    setTagInput('')
    setComment('')
    setDetailTab('comments')
    setEditingCommentId(null)
    setEditCommentText('')
  }, [task?.id])

  if (!task || !state) return null

  const project = projects.find((item) => item.id === task.projectId)
  const archivedSession = state.archivedSessions.find((record) => record.sessionId === task.sessionId)
  const linkedSession = task.sessionId ? state.sessions.find((item) => item.id === task.sessionId) : undefined
  const statusStyle = columnStyle(columns, task.statusId)
  const priority = priorityMeta(task.priority)
  const cwd = task.sessionCwd || project?.repoPaths[0] || ''
  const activity = [...task.activity].sort((a, b) => b.at.localeCompare(a.at))
  const comments = [...(task.comments ?? [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const linkableSessions = [...state.sessions].sort((a, b) => {
    const aSame = a.projectId === task.projectId ? 0 : 1
    const bSame = b.projectId === task.projectId ? 0 : 1
    return aSame - bSame || (b.updatedAt || '').localeCompare(a.updatedAt || '')
  })

  const commitTitle = () => {
    if (skipTitleBlurRef.current) {
      skipTitleBlurRef.current = false
      setTitleDraft(task.title)
      setEditingTitle(false)
      return
    }
    setEditingTitle(false)
    const value = titleDraft.trim()
    if (!value) {
      setTitleDraft(task.title)
      return
    }
    if (value !== task.title) void updateTask(task.id, { title: value })
  }

  const commitDescription = () => {
    if (descriptionDraft !== task.description) void updateTask(task.id, { description: descriptionDraft })
  }

  const commitTags = (raw: string) => {
    const parts = raw
      .split(/[,，]/)
      .map((part) => part.trim())
      .filter(Boolean)
    if (parts.length === 0) return
    const next = [...new Set([...task.tags, ...parts])]
    void updateTask(task.id, { tags: next })
    setTagInput('')
  }

  const removeTag = (tag: string) => {
    void updateTask(task.id, { tags: task.tags.filter((item) => item !== tag) })
  }

  const submitComment = async () => {
    const value = comment.trim()
    if (!value) return
    const ok = await addTaskComment(task.id, value)
    if (ok) setComment('')
  }

  const startEditComment = (commentId: string, text: string) => {
    setEditingCommentId(commentId)
    setEditCommentText(text)
  }

  const saveEditComment = async () => {
    if (!editingCommentId) return
    const value = editCommentText.trim()
    if (!value) return
    const ok = await updateTaskComment(task.id, editingCommentId, value)
    if (ok) {
      setEditingCommentId(null)
      setEditCommentText('')
    }
  }

  const removeComment = async (commentId: string) => {
    if (!window.confirm('删除这条评论？')) return
    const ok = await deleteTaskComment(task.id, commentId)
    if (ok && editingCommentId === commentId) {
      setEditingCommentId(null)
      setEditCommentText('')
    }
  }

  const removeTask = async () => {
    if (!window.confirm(`删除任务 #${task.number}「${task.title}」？`)) return
    await deleteTask(task.id)
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50" onClick={closeTask}>
      <aside
        className="flex h-full w-[540px] max-w-[94vw] flex-col border-l border-line bg-panel shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <span className="font-mono text-[12px] text-faint">#{task.number}</span>
          <span className={`inline-flex items-center gap-1.5 text-[11.5px] ${statusStyle.text}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${statusStyle.dot}`} />
            {statusStyle.column?.name ?? task.statusId}
          </span>
          {priority && (
            <span className={`rounded border px-1.5 py-px text-[10px] font-semibold ${priority.cls}`}>
              {priority.label}
            </span>
          )}
          <div className="ml-auto flex items-center gap-0.5">
            <button
              className="rounded-md p-1 text-faint transition-colors hover:bg-hover hover:text-bad"
              onClick={() => void removeTask()}
              title="删除任务"
            >
              <Trash2 size={14} />
            </button>
            <button
              className="rounded-md p-1 text-faint transition-colors hover:bg-hover hover:text-ink"
              onClick={closeTask}
              title="关闭"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4">
          {editingTitle ? (
            <input
              autoFocus
              className="w-full rounded-md border border-line-strong bg-frame px-2 py-1 text-[16px] font-semibold leading-6 text-ink outline-none placeholder:text-faint"
              value={titleDraft}
              onChange={(event) => setTitleDraft(event.target.value)}
              onBlur={() => commitTitle()}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  event.currentTarget.blur()
                } else if (event.key === 'Escape') {
                  event.preventDefault()
                  skipTitleBlurRef.current = true
                  event.currentTarget.blur()
                }
              }}
              placeholder="任务名称"
            />
          ) : (
            <div className="group/title flex items-start gap-1.5">
              <h2 className="min-w-0 flex-1 text-[16px] font-semibold leading-6 text-ink">{task.title}</h2>
              <button
                className="mt-0.5 shrink-0 rounded p-1 text-faint opacity-0 transition-opacity hover:bg-hover hover:text-ink group-hover/title:opacity-100 focus:opacity-100"
                title="修改名称"
                onClick={() => {
                  setTitleDraft(task.title)
                  setEditingTitle(true)
                }}
              >
                <Pencil size={13} />
              </button>
            </div>
          )}

          <textarea
            className="mt-2 min-h-[88px] w-full resize-y rounded-lg border border-line bg-frame/60 px-3 py-2 text-[12.5px] leading-5 text-ink outline-none placeholder:text-faint focus:border-line-strong"
            value={descriptionDraft}
            onChange={(event) => setDescriptionDraft(event.target.value)}
            onBlur={commitDescription}
            placeholder="添加描述…（失焦保存）"
          />

          <div className="mt-4 rounded-lg border border-line bg-frame/40 p-3">
            <div className="grid grid-cols-2 gap-x-3 gap-y-3">
              <div>
                <label className={FIELD_LABEL}>状态</label>
                <Select
                  className={INPUT}
                  value={task.statusId}
                  onChange={(value) => void updateTask(task.id, { statusId: value })}
                  options={columns.map((column) => ({ value: column.id, label: column.name }))}
                />
              </div>
              <div>
                <label className={FIELD_LABEL}>优先级</label>
                <Select
                  className={INPUT}
                  value={task.priority ?? ''}
                  onChange={(value) =>
                    void updateTask(task.id, {
                      priority: (value || null) as TaskPriority
                    })
                  }
                  options={PRIORITY_OPTIONS.map((option) => ({
                    value: option.value ?? '',
                    label: option.label
                  }))}
                />
              </div>
              <div>
                <label className={FIELD_LABEL}>截止日期</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="date"
                    className={`${INPUT} [color-scheme:dark]`}
                    value={task.dueDate ?? ''}
                    onChange={(event) =>
                      void updateTask(task.id, { dueDate: event.target.value || null })
                    }
                  />
                  {task.dueDate && (
                    <button
                      className="rounded p-1 text-faint transition-colors hover:bg-hover hover:text-ink"
                      title="清除截止日期"
                      onClick={() => void updateTask(task.id, { dueDate: null })}
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              </div>
              <div>
                <label className={FIELD_LABEL}>项目</label>
                <Select
                  className={INPUT}
                  value={task.projectId ?? ''}
                  onChange={(value) => void updateTask(task.id, { projectId: value || null })}
                  options={[
                    { value: '', label: '未归类' },
                    ...projects.map((item) => ({ value: item.id, label: item.name }))
                  ]}
                />
              </div>
              <div className="col-span-2">
                <label className={FIELD_LABEL}>标签</label>
                <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-line bg-frame px-2 py-1.5 focus-within:border-line-strong">
                  {task.tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 rounded bg-panel2 px-1.5 py-0.5 text-[11.5px] text-muted"
                    >
                      {tag}
                      <button
                        className="text-faint transition-colors hover:text-ink"
                        onClick={() => removeTag(tag)}
                        title="移除标签"
                      >
                        <X size={10} />
                      </button>
                    </span>
                  ))}
                  <input
                    className="min-w-[100px] flex-1 bg-transparent py-0.5 text-[12px] text-ink outline-none placeholder:text-faint"
                    value={tagInput}
                    onChange={(event) => setTagInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ',' || event.key === '，') {
                        event.preventDefault()
                        commitTags(tagInput)
                      }
                    }}
                    onBlur={() => commitTags(tagInput)}
                    placeholder="输入标签后回车"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 rounded-lg border border-line bg-frame/40 p-3">
            {task.origin === 'session' ? (
              <>
                <div className={FIELD_LABEL}>来源会话</div>
                <div className="text-[12.5px] text-ink">{task.sessionTitle || '（无标题会话）'}</div>
                <div className="mt-0.5 truncate font-mono text-[11px] text-faint" title={task.sessionCwd}>
                  {task.sessionCwd || '—'}
                </div>
                <div className="mt-1 text-[11px] text-faint">
                  Claude Code 自报：{HARNESS_STATUS_LABEL[task.harnessStatus]} · 提取于 {formatDateTime(task.createdAt)}
                </div>
                {archivedSession ? (
                  <div className="mt-2 text-[11.5px] text-faint">
                    来源会话已归档（归档于 {formatTime(archivedSession.archivedAt)}，可在「会话 → 已归档」中恢复）
                  </div>
                ) : (
                  <button
                    className={`${ACTION_BTN} mt-2 border border-line text-muted hover:bg-hover hover:text-ink`}
                    onClick={() => {
                      closeTask()
                      openSession(task.sessionId)
                    }}
                  >
                    查看来源会话
                  </button>
                )}
              </>
            ) : (
              <>
                <div className={FIELD_LABEL}>来源</div>
                <div className="text-[12.5px] text-muted">手动创建 · {formatDateTime(task.createdAt)}</div>
                <div className="mt-3">
                  <label className={FIELD_LABEL}>关联会话</label>
                  <Select
                    className={INPUT}
                    value={task.sessionId || ''}
                    placeholder="选择已有会话…"
                    onChange={(value) => {
                      if (value) void updateTask(task.id, { sessionId: value })
                    }}
                    options={linkableSessions.map((session) => {
                      const projectName = projects.find((project) => project.id === session.projectId)?.name
                      const titleText =
                        session.title.length > 32
                          ? `${session.title.slice(0, 32)}…`
                          : session.title || session.id.slice(0, 8)
                      return {
                        value: session.id,
                        label: projectName ? `${titleText} · ${projectName}` : titleText
                      }
                    })}
                    title="关联已有会话"
                  />
                  {task.sessionId &&
                    (linkedSession ? (
                      <div className="mt-2 flex items-center gap-2">
                        <span
                          className="min-w-0 flex-1 truncate font-mono text-[11px] text-faint"
                          title={linkedSession.cwd}
                        >
                          {linkedSession.cwd || '—'}
                        </span>
                        <button
                          className={`${ACTION_BTN} h-6 shrink-0 border border-line px-2 text-muted hover:bg-hover hover:text-ink`}
                          onClick={() => {
                            closeTask()
                            openSession(task.sessionId)
                          }}
                        >
                          查看会话
                        </button>
                      </div>
                    ) : archivedSession ? (
                      <div className="mt-2 text-[11.5px] text-faint">
                        关联会话已归档（归档于 {formatTime(archivedSession.archivedAt)}，可在「会话 → 已归档」中恢复）
                      </div>
                    ) : (
                      <div className="mt-2 text-[11.5px] text-faint">关联会话不存在</div>
                    ))}
                  <p className="mt-1.5 text-[11.5px] leading-4 text-faint">
                    可随时选择或更换关联会话；点击开始处理会续跑所关联的会话。
                  </p>
                </div>
              </>
            )}
          </div>

          {(!task.sessionId || linkedSession) && (
            <div className="mt-4 rounded-lg border border-line bg-frame/40 p-3">
              <div className={FIELD_LABEL}>{linkedSession ? '继续处理' : '从任务开始处理'}</div>
              <div className="truncate font-mono text-[11px] text-faint" title={linkedSession ? linkedSession.cwd : cwd}>
                {(linkedSession ? linkedSession.cwd : cwd) || '未关联项目/会话目录，无法启动'}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <button
                  className={`${ACTION_BTN} bg-primary font-medium text-primary-fg hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40`}
                  disabled={!(linkedSession ? linkedSession.cwd : cwd)}
                  onClick={() => void startTaskSession(task.id, 'chat')}
                >
                  <MessageSquare size={13} />
                  {linkedSession ? 'Chat 续跑' : 'Chat 开始处理'}
                </button>
                <button
                  className={`${ACTION_BTN} border border-line text-muted hover:bg-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-40`}
                  disabled={!(linkedSession ? linkedSession.cwd : cwd)}
                  onClick={() => void startTaskSession(task.id, 'terminal')}
                >
                  <SquareTerminal size={13} />
                  {linkedSession ? '终端续跑' : '终端开始处理'}
                </button>
              </div>
            </div>
          )}

          <div className="mt-5">
            <div className="mb-3 flex items-center gap-1">
              <button
                className={`flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[12px] transition-colors ${
                  detailTab === 'comments' ? 'bg-hover text-ink' : 'text-muted hover:bg-hover/50 hover:text-ink'
                }`}
                onClick={() => setDetailTab('comments')}
              >
                评论
                <span className="text-[11px] tabular-nums text-faint">{comments.length}</span>
              </button>
              <button
                className={`flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[12px] transition-colors ${
                  detailTab === 'activity' ? 'bg-hover text-ink' : 'text-muted hover:bg-hover/50 hover:text-ink'
                }`}
                onClick={() => setDetailTab('activity')}
              >
                活动
                <span className="text-[11px] tabular-nums text-faint">{activity.length}</span>
              </button>
            </div>

            {detailTab === 'comments' ? (
              <div>
                {comments.length === 0 ? (
                  <div className="rounded-lg border border-line px-3 py-5 text-center text-[12px] text-faint">
                    暂无评论，可在下方记录任务目前情况
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {comments.map((item) => (
                      <div key={item.id} className="group rounded-lg border border-line bg-panel px-3 py-2">
                        {editingCommentId === item.id ? (
                          <div>
                            <textarea
                              rows={3}
                              className="w-full resize-none rounded-md border border-line bg-frame px-2 py-1.5 text-[12.5px] leading-5 text-ink outline-none focus:border-line-strong"
                              value={editCommentText}
                              onChange={(event) => setEditCommentText(event.target.value)}
                              autoFocus
                            />
                            <div className="mt-1.5 flex justify-end gap-1.5">
                              <button
                                className={`${ACTION_BTN} h-6 px-2 text-muted hover:bg-hover hover:text-ink`}
                                onClick={() => {
                                  setEditingCommentId(null)
                                  setEditCommentText('')
                                }}
                              >
                                取消
                              </button>
                              <button
                                className={`${ACTION_BTN} h-6 bg-primary px-2 font-medium text-primary-fg hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40`}
                                disabled={!editCommentText.trim()}
                                onClick={() => void saveEditComment()}
                              >
                                <Check size={11} />
                                保存
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="selectable whitespace-pre-wrap break-words text-[12.5px] leading-5 text-ink">
                              {item.text}
                            </div>
                            <div className="mt-1 flex items-center gap-2 text-[10.5px] text-faint">
                              <span>我</span>
                              <span>·</span>
                              <span>{formatTime(item.createdAt)}</span>
                              {item.edited && (
                                <>
                                  <span>·</span>
                                  <span>已编辑</span>
                                </>
                              )}
                              <span className="ml-auto flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                                <button
                                  className="rounded p-1 transition-colors hover:bg-hover hover:text-ink"
                                  title="编辑评论"
                                  onClick={() => startEditComment(item.id, item.text)}
                                >
                                  <Pencil size={11} />
                                </button>
                                <button
                                  className="rounded p-1 transition-colors hover:bg-hover hover:text-bad"
                                  title="删除评论"
                                  onClick={() => void removeComment(item.id)}
                                >
                                  <Trash2 size={11} />
                                </button>
                              </span>
                            </div>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                <div className="mt-2 rounded-lg border border-line bg-frame px-2 py-1.5 focus-within:border-line-strong">
                  <textarea
                    rows={2}
                    className="w-full resize-none bg-transparent px-1 py-1 text-[12.5px] leading-5 text-ink outline-none placeholder:text-faint"
                    value={comment}
                    onChange={(event) => setComment(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                        event.preventDefault()
                        void submitComment()
                      }
                    }}
                    placeholder="记录当前任务情况…（⌘/Ctrl+Enter 发送）"
                  />
                  <div className="flex justify-end px-1">
                    <button
                      className={`${ACTION_BTN} h-6 bg-primary px-2 font-medium text-primary-fg hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40`}
                      disabled={!comment.trim()}
                      onClick={() => void submitComment()}
                    >
                      <Plus size={11} />
                      添加评论
                    </button>
                  </div>
                </div>
              </div>
            ) : activity.length === 0 ? (
              <div className="rounded-lg border border-line px-3 py-5 text-center text-[12px] text-faint">
                暂无活动记录
              </div>
            ) : (
              <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-panel">
                {activity.map((item) => {
                  const Icon =
                    item.type === 'status'
                      ? ArrowRight
                      : item.type === 'session'
                        ? SquareTerminal
                        : item.type === 'edited'
                          ? Pencil
                          : CircleDot
                  return (
                    <div key={item.id} className="flex items-start gap-2 px-3 py-2">
                      <Icon size={12} strokeWidth={1.8} className="mt-0.5 shrink-0 text-faint" />
                      <div className="min-w-0 flex-1">
                        <div className="selectable whitespace-pre-wrap break-words text-[12px] leading-5 text-muted">
                          {item.text}
                        </div>
                        <div className="mt-0.5 text-[10.5px] text-faint">
                          {item.author === 'me' ? '我' : '系统'} · {formatTime(item.at)}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <div className="mt-6 flex items-center justify-between border-t border-line pt-3">
            <span className="text-[11px] text-faint">
              {task.origin === 'manual' ? '本地任务' : '来自 Claude Code 会话'} · 更新于 {formatDateTime(task.updatedAt)}
              {task.completedAt ? ` · 完成于 ${formatDateTime(task.completedAt)}` : ''}
            </span>
            <button
              className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] text-faint transition-colors hover:bg-hover hover:text-bad"
              onClick={() => void removeTask()}
            >
              <Trash2 size={13} />
              删除任务
            </button>
          </div>
        </div>
      </aside>
    </div>
  )
}
