import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Database,
  FolderOpen,
  Info,
  ListTodo,
  Monitor,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  Sparkles,
  Trash2
} from 'lucide-react'
import type { AnalysisFeedbackEvent, AppSettings, TaskConvergencePreview, TaskConvergenceResult } from '@shared/types'
import { useAppStore } from '@/store'
import { formatDateTime } from '@/lib/format'
import { Select } from './Select'
import { Switch } from './Switch'

type PaneId = 'general' | 'tasks' | 'analysis' | 'data' | 'about'

const PANES: Array<{
  id: PaneId
  label: string
  icon: typeof Settings2
  keywords: string
  description: string
}> = [
  { id: 'general', label: '通用', icon: Settings2, keywords: '通用 启动 默认 页面 打开', description: '启动与默认行为' },
  { id: 'tasks', label: '任务', icon: ListTodo, keywords: '任务 列表 看板 视图 默认', description: '任务视图默认设置' },
  {
    id: 'analysis',
    label: '会话与分析',
    icon: Sparkles,
    keywords: '会话 分析 规则 反馈 提示词 删除 修改 偏好 自动分析',
    description: '会话分析偏好与反馈规则'
  },
  { id: 'data', label: '数据与存储', icon: Database, keywords: '数据 存储 目录 路径 归档 文件', description: '本地数据文件与归档目录' },
  { id: 'about', label: '关于', icon: Info, keywords: '关于 版本 setaria', description: '应用版本信息' }
]

const NAV_GROUPS: Array<{ label: string; ids: PaneId[] }> = [
  { label: '应用', ids: ['general', 'tasks'] },
  { label: '会话与数据', ids: ['analysis', 'data'] },
  { label: '其他', ids: ['about'] }
]

const INPUT =
  'h-7 rounded-md border border-line bg-frame px-2.5 text-[12px] text-ink outline-none transition-colors focus:border-line-strong'

function SettingsSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-7">
      <h2 className="mb-2.5 text-[14px] font-semibold text-ink">{title}</h2>
      <div className="overflow-hidden rounded-xl border border-line bg-panel">{children}</div>
    </section>
  )
}

function SettingRow({
  icon: Icon,
  title,
  description,
  children
}: {
  icon?: typeof Settings2
  title: string
  description?: string
  children: React.ReactNode
}) {
  return (
    <div className="flex items-center justify-between gap-6 border-b border-line/70 px-4 py-3.5 last:border-b-0">
      <div className="flex min-w-0 items-center gap-3">
        {Icon && (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-frame/60 text-muted">
            <Icon size={15} strokeWidth={1.8} />
          </div>
        )}
        <div className="min-w-0">
          <div className="text-[13px] font-medium text-ink">{title}</div>
          {description && <div className="mt-0.5 text-[11.5px] leading-4 text-faint">{description}</div>}
        </div>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

function eventSummary(event: AnalysisFeedbackEvent): string {
  if (event.type === 'delete') return `删除任务「${event.taskTitle}」`
  return `修改 ${event.field ?? ''}：${event.before || '（空）'} → ${event.after || '（空）'}`
}

function RuleRow({ rule }: { rule: { id: string; text: string; enabled: boolean; sourceCount: number; updatedAt: string } }) {
  const notify = useAppStore((s) => s.notify)
  const [text, setText] = useState(rule.text)
  const [saving, setSaving] = useState(false)
  useEffect(() => setText(rule.text), [rule.text])

  const save = async () => {
    const value = text.trim()
    if (!value || value === rule.text) {
      setText(rule.text)
      return
    }
    setSaving(true)
    try {
      const next = await window.api.updateAnalysisRule(rule.id, { text: value })
      useAppStore.setState({ state: next })
    } catch (error) {
      notify(`保存规则失败：${error instanceof Error ? error.message : String(error)}`, 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex items-start gap-2.5 border-b border-line/70 px-4 py-3 last:border-b-0">
      <button
        role="checkbox"
        aria-checked={rule.enabled}
        title={rule.enabled ? '停用规则' : '启用规则'}
        onClick={async () => {
          const next = await window.api.updateAnalysisRule(rule.id, { enabled: !rule.enabled }).catch(() => null)
          if (next) useAppStore.setState({ state: next })
        }}
        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] transition-colors ${
          rule.enabled ? 'border-ink bg-ink text-primary-fg' : 'border-line bg-transparent text-transparent hover:border-line-strong'
        }`}
      >
        ✓
      </button>
      <div className="min-w-0 flex-1">
        <textarea
          className="w-full resize-none bg-transparent text-[12.5px] leading-5 text-ink outline-none placeholder:text-faint disabled:opacity-60"
          rows={Math.max(1, Math.ceil(text.length / 52))}
          value={text}
          disabled={saving}
          onChange={(event) => setText(event.target.value)}
          onBlur={() => void save()}
        />
        <div className="mt-1 text-[10.5px] text-faint">
          来源 {rule.sourceCount} 条反馈 · 更新于 {formatDateTime(rule.updatedAt)}
        </div>
      </div>
      <button
        className="mt-0.5 rounded p-1 text-faint transition-colors hover:bg-hover hover:text-bad"
        title="删除规则"
        onClick={async () => {
          if (!window.confirm('删除这条分析规则？')) return
          const next = await window.api.deleteAnalysisRule(rule.id).catch(() => null)
          if (next) useAppStore.setState({ state: next })
        }}
      >
        <Trash2 size={12} />
      </button>
    </div>
  )
}

export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const state = useAppStore((s) => s.state)
  const notify = useAppStore((s) => s.notify)
  const [pane, setPane] = useState<PaneId>('general')
  const [query, setQuery] = useState('')
  const [convergencePreview, setConvergencePreview] = useState<TaskConvergencePreview | null>(null)
  const [convergenceResult, setConvergenceResult] = useState<TaskConvergenceResult | null>(null)
  const [convergenceBusy, setConvergenceBusy] = useState(false)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const needle = query.trim().toLowerCase()
  const matchedPanes = useMemo(
    () =>
      PANES.filter((item) => {
        if (!needle) return true
        return `${item.label} ${item.description} ${item.keywords}`.toLowerCase().includes(needle)
      }),
    [needle]
  )

  useEffect(() => {
    if (matchedPanes.length > 0 && !matchedPanes.some((item) => item.id === pane)) {
      setPane(matchedPanes[0].id)
    }
  }, [matchedPanes, pane])

  if (!state) return null
  const currentPane = PANES.find((item) => item.id === pane) ?? PANES[0]
  const feedback = state.analysisFeedback
  const settings = state.settings
  const projectName = (id?: string | null) =>
    id ? (state.projects.find((project) => project.id === id)?.name ?? '未知项目') : '未归类'

  const loadConvergencePreview = async () => {
    setConvergenceBusy(true)
    try {
      setConvergencePreview(await window.api.convergeTasksPreview())
    } catch (error) {
      notify(`预览整理失败：${error instanceof Error ? error.message : String(error)}`, 'error')
    } finally {
      setConvergenceBusy(false)
    }
  }

  const runTaskConvergence = async () => {
    if (!convergencePreview || convergencePreview.tasksRemoved === 0) return
    const ok = window.confirm(
      `将整理 ${convergencePreview.affectedSessions} 个会话：任务 ${convergencePreview.tasksBefore} → ${convergencePreview.tasksAfter}，删除 ${convergencePreview.tasksRemoved} 个自动任务。执行前会自动备份数据文件，继续？`
    )
    if (!ok) return
    setConvergenceBusy(true)
    try {
      const result = await window.api.convergeTasks()
      setConvergenceResult(result)
      setConvergencePreview(await window.api.convergeTasksPreview())
      const next = await window.api.getState()
      useAppStore.setState({ state: next })
      notify(`已整理会话任务，合并删除 ${convergencePreview.tasksRemoved} 个自动任务`)
    } catch (error) {
      notify(`整理失败：${error instanceof Error ? error.message : String(error)}`, 'error')
    } finally {
      setConvergenceBusy(false)
    }
  }

  const updateSettings = async (patch: Partial<AppSettings>) => {
    try {
      const next = await window.api.updateSettings(patch)
      useAppStore.setState({ state: next })
    } catch (error) {
      notify(`保存设置失败：${error instanceof Error ? error.message : String(error)}`, 'error')
    }
  }

  return (
    <div className="fixed inset-y-0 left-11 right-0 z-[70] flex bg-bg text-ink">
      <aside className="flex w-[248px] shrink-0 flex-col border-r border-line bg-panel">
        <div className="h-11 shrink-0" />
        <div className="px-3">
          <button
            className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-[12.5px] text-muted transition-colors hover:bg-hover/60 hover:text-ink"
            onClick={onClose}
          >
            <ArrowLeft size={14} strokeWidth={1.8} />
            Back to app
          </button>
          <div className="relative mt-3">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
            <input
              autoFocus
              className="h-9 w-full rounded-lg border border-line bg-frame pl-8 pr-2.5 text-[12px] text-ink outline-none placeholder:text-faint transition-colors focus:border-line-strong"
              placeholder="Search settings"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
        </div>
        <nav className="flex flex-1 flex-col overflow-y-auto px-2 pb-3 pt-4">
          {NAV_GROUPS.map((group) => {
            const items = matchedPanes.filter((item) => group.ids.includes(item.id))
            if (items.length === 0) return null
            return (
              <div key={group.label} className="mb-4">
                <div className="px-2.5 pb-1.5 text-[11px] font-medium text-faint">{group.label}</div>
                <div className="flex flex-col gap-0.5">
                  {items.map((item) => {
                    const Icon = item.icon
                    const active = pane === item.id
                    return (
                      <button
                        key={item.id}
                        onClick={() => setPane(item.id)}
                        className={`flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] transition-colors ${
                          active ? 'bg-hover text-ink' : 'text-muted hover:bg-hover/50 hover:text-ink'
                        }`}
                      >
                        <Icon size={15} strokeWidth={1.8} className={active ? 'text-ink' : 'text-faint'} />
                        {item.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
          {matchedPanes.length === 0 && (
            <div className="px-2.5 py-2 text-[12px] text-faint">没有匹配的设置</div>
          )}
        </nav>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col bg-bg">
        <div className="flex h-11 shrink-0 items-center gap-1.5 border-b border-line px-6 text-[12px]">
          <span className="text-muted">Settings</span>
          <ChevronRight size={12} className="text-faint" />
          <span className="font-medium text-ink">{currentPane.label}</span>
        </div>
        <div className="flex-1 overflow-y-auto px-8 py-6">
          <div className="mx-auto max-w-[720px] pb-12">
            <h1 className="text-[24px] font-semibold tracking-tight text-ink">{currentPane.label}</h1>
            <p className="mt-1 text-[12px] text-faint">{currentPane.description}</p>

            {matchedPanes.length === 0 ? (
              <div className="mt-10 rounded-xl border border-dashed border-line px-4 py-10 text-center text-[12.5px] text-faint">
                没有匹配「{query}」的设置
              </div>
            ) : (
              <>
                {pane === 'general' && (
                  <SettingsSection title="启动">
                    <SettingRow icon={Monitor} title="默认打开页面" description="应用启动时默认进入的页面，下次启动生效。">
                      <Select
                        className={`${INPUT} w-[140px]`}
                        value={settings.defaultView}
                        onChange={(value) =>
                          void updateSettings({ defaultView: value as AppSettings['defaultView'] })
                        }
                        options={[
                          { value: 'dashboard', label: '总览' },
                          { value: 'tasks', label: '任务' },
                          { value: 'sessions', label: '会话' }
                        ]}
                      />
                    </SettingRow>
                  </SettingsSection>
                )}

                {pane === 'tasks' && (
                  <SettingsSection title="任务视图">
                    <SettingRow icon={ListTodo} title="默认视图" description="项目任务页默认使用列表或看板视图，下次启动生效。">
                      <Select
                        className={`${INPUT} w-[140px]`}
                        value={settings.defaultTaskView}
                        onChange={(value) =>
                          void updateSettings({ defaultTaskView: value as AppSettings['defaultTaskView'] })
                        }
                        options={[
                          { value: 'list', label: '列表' },
                          { value: 'board', label: '看板' }
                        ]}
                      />
                    </SettingRow>
                  </SettingsSection>
                )}

                {pane === 'analysis' && (
                  <>
                    <SettingsSection title="会话分析">
                      <SettingRow
                        icon={Sparkles}
                        title="自动分析会话"
                        description="扫描后自动用 Claude 分析本月会话并提取任务；关闭后不再自动分析。"
                      >
                        <Switch
                          checked={settings.autoAnalyze}
                          onChange={(value) => void updateSettings({ autoAnalyze: value })}
                        />
                      </SettingRow>
                    </SettingsSection>

                    <section className="mt-7">
                      <div className="mb-2.5 flex items-center justify-between">
                        <h2 className="text-[14px] font-semibold text-ink">分析规则</h2>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2.5 text-[12px] text-muted transition-colors hover:bg-hover hover:text-ink disabled:opacity-40"
                            disabled={feedback.merging || (feedback.events.length === 0 && feedback.rules.length === 0)}
                            onClick={async () => {
                              const next = await window.api.regenerateAnalysisRules().catch(() => null)
                              if (next) useAppStore.setState({ state: next })
                            }}
                          >
                            <RefreshCw size={12} className={feedback.merging ? 'animate-spin' : ''} />
                            {feedback.merging ? '生成中…' : '重新生成规则'}
                          </button>
                          <button
                            className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] text-faint transition-colors hover:bg-hover hover:text-bad disabled:opacity-40"
                            disabled={feedback.merging || (feedback.events.length === 0 && feedback.rules.length === 0)}
                            onClick={async () => {
                              if (!window.confirm('清空全部反馈事件和规则？此操作不可撤销。')) return
                              const next = await window.api.clearAnalysisFeedback().catch(() => null)
                              if (next) useAppStore.setState({ state: next })
                            }}
                          >
                            <RotateCcw size={12} />
                            重置
                          </button>
                        </div>
                      </div>
                      <div className="overflow-hidden rounded-xl border border-line bg-panel">
                        <div className="border-b border-line/70 px-4 py-3 text-[11.5px] leading-5 text-faint">
                          根据你删除或修改自动提取任务的历史反馈生成；仅影响后续新分析，不会自动重跑历史会话。
                        </div>
                        {feedback.lastMergeError && (
                          <div className="mx-4 mt-3 rounded-md border border-bad/30 bg-bad/10 px-2.5 py-2 text-[11.5px] text-bad">
                            规则生成失败：{feedback.lastMergeError}
                          </div>
                        )}
                        {feedback.rules.length === 0 ? (
                          <div className="px-4 py-7 text-center text-[12px] text-faint">
                            {feedback.merging
                              ? '正在根据反馈生成规则…'
                              : '暂无分析规则。删除或修改自动提取的任务后会自动生成。'}
                          </div>
                        ) : (
                          feedback.rules.map((rule) => <RuleRow key={rule.id} rule={rule} />)
                        )}
                        {feedback.lastMergeAt && (
                          <div className="border-t border-line/70 px-4 py-2.5 text-[10.5px] text-faint">
                            最近生成：{formatDateTime(feedback.lastMergeAt)} · 反馈版本 {feedback.revision}
                          </div>
                        )}
                      </div>
                    </section>

                    <section className="mt-7">
                      <h2 className="mb-2.5 text-[14px] font-semibold text-ink">
                        反馈记录 <span className="ml-1 text-[12px] font-normal tabular-nums text-faint">{feedback.events.length}</span>
                      </h2>
                      <div className="overflow-hidden rounded-xl border border-line bg-panel">
                        {feedback.events.length === 0 ? (
                          <div className="px-4 py-7 text-center text-[12px] text-faint">暂无反馈记录</div>
                        ) : (
                          <div className="max-h-[320px] divide-y divide-line/70 overflow-y-auto">
                            {[...feedback.events].reverse().map((event) => (
                              <div key={event.id} className="flex items-start gap-2.5 px-4 py-2.5">
                                {event.type === 'delete' ? (
                                  <Trash2 size={12} className="mt-0.5 shrink-0 text-bad/70" />
                                ) : (
                                  <ArrowRight size={12} className="mt-0.5 shrink-0 text-faint" />
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="truncate text-[12.5px] text-muted">{eventSummary(event)}</div>
                                  <div className="mt-0.5 text-[10.5px] text-faint">
                                    {projectName(event.projectId)} · {event.type === 'delete' ? '删除' : '修改'} ·{' '}
                                    {formatDateTime(event.at)}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </section>
                  </>
                )}

                {pane === 'data' && (
                  <>
                  <SettingsSection title="本地数据">
                    <SettingRow icon={Database} title="数据文件" description={state.dataFilePath}>
                      <button
                        className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2.5 text-[12px] text-muted transition-colors hover:bg-hover hover:text-ink"
                        onClick={() => void window.api.showItemInFolder(state.dataFilePath)}
                        title="在访达中显示数据文件"
                      >
                        <FolderOpen size={12} />
                        打开位置
                      </button>
                    </SettingRow>
                    <SettingRow icon={FolderOpen} title="会话归档目录" description={state.archiveDir}>
                      <button
                        className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2.5 text-[12px] text-muted transition-colors hover:bg-hover hover:text-ink"
                        onClick={() => void window.api.openPath(state.archiveDir)}
                        title="打开归档目录"
                      >
                        <FolderOpen size={12} />
                        打开目录
                      </button>
                    </SettingRow>
                    <SettingRow icon={ListTodo} title="已归档会话" description="归档包保存在会话归档目录中">
                      <span className="text-[12px] tabular-nums text-muted">{state.archivedSessions.length} 个</span>
                    </SettingRow>
                  </SettingsSection>
                  <SettingsSection title="会话任务整理">
                    <div className="px-4 py-3.5">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <div className="text-[13px] font-medium text-ink">整理重复的自动会话任务</div>
                          <div className="mt-0.5 text-[11.5px] leading-4 text-faint">
                            将自动分析生成且未修改的重复任务收敛到已有任务；手动创建或修改过的任务保留。
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2.5 text-[12px] text-muted transition-colors hover:bg-hover hover:text-ink disabled:opacity-50"
                            disabled={convergenceBusy}
                            onClick={() => void loadConvergencePreview()}
                          >
                            <RefreshCw size={12} className={convergenceBusy ? 'animate-spin' : ''} />
                            预览整理
                          </button>
                          {convergencePreview && convergencePreview.tasksRemoved > 0 && (
                            <button
                              className="inline-flex h-7 items-center rounded-md bg-primary px-2.5 text-[12px] font-medium text-primary-fg transition-opacity hover:opacity-90 disabled:opacity-50"
                              disabled={convergenceBusy}
                              onClick={() => void runTaskConvergence()}
                            >
                              {convergenceBusy ? '处理中…' : '执行整理'}
                            </button>
                          )}
                        </div>
                      </div>
                      {convergenceResult && (
                        <div className="mt-3 rounded-lg border border-ok/30 bg-ok/10 px-3 py-2 text-[11.5px] leading-5 text-ok">
                          已完成整理：删除 {convergenceResult.preview.tasksRemoved} 个自动任务，任务总数{' '}
                          {convergenceResult.preview.tasksBefore} → {convergenceResult.preview.tasksAfter}。
                          {convergenceResult.backupPath && (
                            <div className="mt-0.5 break-all font-mono text-[10.5px] text-faint">
                              备份：{convergenceResult.backupPath}
                            </div>
                          )}
                        </div>
                      )}
                      {convergencePreview && (
                        <div className="mt-3 rounded-lg border border-line bg-frame/50 px-3 py-2.5 text-[12px]">
                          {convergencePreview.tasksRemoved === 0 ? (
                            <div className="text-muted">当前没有需要整理的任务。</div>
                          ) : (
                            <>
                              <div className="text-muted">
                                预计处理 {convergencePreview.affectedSessions} 个会话，任务{' '}
                                {convergencePreview.tasksBefore} → {convergencePreview.tasksAfter}，删除{' '}
                                {convergencePreview.tasksRemoved} 个自动任务。
                              </div>
                              <div className="mt-2 max-h-[220px] divide-y divide-line/60 overflow-y-auto rounded-md border border-line bg-panel">
                                {convergencePreview.sessions.map((session) => (
                                  <div key={session.sessionId} className="px-2.5 py-2 text-[11.5px]">
                                    <div className="truncate text-ink" title={session.sessionTitle}>
                                      {session.sessionTitle}
                                    </div>
                                    <div className="mt-0.5 text-faint">
                                      保留 #{session.targetTaskNumber}「{session.targetTaskTitle}」
                                      {session.preservedTaskNumbers.length > 0 &&
                                        `，另保留 ${session.preservedTaskNumbers.map((n) => `#${n}`).join('、')}`}
                                      ；合并删除 {session.mergedTaskNumbers.map((n) => `#${n}`).join('、')}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </SettingsSection>
                  </>
                )}

                {pane === 'about' && (
                  <SettingsSection title="应用信息">
                    <SettingRow icon={Info} title="应用" description="Setaria Harness">
                      <span className="text-[12px] text-muted">Setaria</span>
                    </SettingRow>
                    <SettingRow icon={Settings2} title="版本">
                      <span className="font-mono text-[12px] text-muted">{state.appVersion}</span>
                    </SettingRow>
                    <SettingRow icon={Database} title="数据文件位置" description={state.dataFilePath}>
                      <span />
                    </SettingRow>
                  </SettingsSection>
                )}
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  )
}
