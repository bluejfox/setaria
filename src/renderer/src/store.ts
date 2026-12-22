import { create } from 'zustand'
import type {
  AcpEvent,
  AcpModeInfo,
  AcpPermissionOption,
  AcpPlanEntry,
  AcpStartInput,
  AppState,
  ManualTaskInput,
  Project,
  ProjectInput,
  ReviewStatus,
  TerminalStartInput,
  TerminalTabInfo
} from '@shared/types'

export type View = 'dashboard' | 'tasks' | 'sessions' | 'project'
export type TaskTab = 'all' | ReviewStatus

export interface TerminalTabState extends TerminalTabInfo {
  kind: 'terminal'
}

export interface AcpChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
}

export interface AcpToolCallState {
  toolCallId: string
  title: string
  kind?: string
  status: string
}

export interface AcpPermissionState {
  requestId: string
  title: string
  options: AcpPermissionOption[]
}

export interface AcpTabState {
  kind: 'acp'
  id: string
  title: string
  cwd: string
  projectId: string | null
  sessionId: string
  status: 'loading' | 'idle' | 'running' | 'error' | 'closed'
  error?: string
  messages: AcpChatMessage[]
  plan: AcpPlanEntry[]
  tools: AcpToolCallState[]
  permission: AcpPermissionState | null
  modes?: { currentModeId: string; availableModes: AcpModeInfo[] }
}

export interface ChangesTabState {
  kind: 'changes'
  id: string
  title: string
  cwd: string
  projectId: string | null
}

export type WorkspaceTab = TerminalTabState | AcpTabState | ChangesTabState

interface AppStore {
  state: AppState | null
  loading: boolean
  scanning: boolean
  view: View
  tasksTab: TaskTab
  projectId: string | null
  sessionId: string | null
  toast: { text: string; kind: 'info' | 'error' } | null
  tabs: WorkspaceTab[]
  activeTabId: string | null
  init: () => Promise<void>
  setView: (view: View, projectId?: string | null) => void
  openTaskTab: (tab: TaskTab) => void
  setTasksTab: (tab: TaskTab) => void
  setActiveTab: (tabId: string | null) => void
  openSession: (sessionId: string) => void
  closeSession: () => void
  rescan: () => Promise<void>
  rescanSilent: () => Promise<void>
  saveProject: (input: ProjectInput) => Promise<boolean>
  removeProject: (id: string) => Promise<boolean>
  setTaskReview: (id: string, status: ReviewStatus) => Promise<void>
  addManualTask: (input: ManualTaskInput) => Promise<boolean>
  deleteTask: (id: string) => Promise<void>
  notify: (text: string, kind?: 'info' | 'error') => void

  openTerminalTab: (input: TerminalStartInput) => Promise<void>
  openAcpTab: (input: Omit<AcpStartInput, 'tabId'>) => Promise<void>
  openChangesTab: (input: { cwd: string; title?: string; projectId?: string | null }) => void
  closeTab: (tabId: string) => Promise<void>
  sendAcpPrompt: (tabId: string, text: string) => Promise<void>
  cancelAcp: (tabId: string) => Promise<void>
  respondAcpPermission: (tabId: string, optionId: string | null) => Promise<void>
  setAcpMode: (tabId: string, modeId: string) => Promise<void>
}

let toastTimer: ReturnType<typeof setTimeout> | null = null
let listenersBound = false

function errorText(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

function updateTab<T extends WorkspaceTab>(
  tabs: WorkspaceTab[],
  tabId: string,
  updater: (tab: T) => T
): WorkspaceTab[] {
  return tabs.map((tab) => (tab.id === tabId ? updater(tab as T) : tab))
}

export const useAppStore = create<AppStore>((set, get) => ({
  state: null,
  loading: true,
  scanning: false,
  view: 'dashboard',
  tasksTab: 'all',
  projectId: null,
  sessionId: null,
  toast: null,
  tabs: [],
  activeTabId: null,

  init: async () => {
    bindGlobalListeners(set, get)
    try {
      const [state, terminals] = await Promise.all([window.api.getState(), window.api.terminalList()])
      // 渲染层刷新/重载后，主进程里残留的 ACP 会话已无法在界面找回，直接回收。
      const orphanAcpTabs = await window.api.acpList().catch(() => [] as string[])
      for (const tabId of orphanAcpTabs) void window.api.acpClose(tabId).catch(() => undefined)
      const terminalTabs: WorkspaceTab[] = terminals.map((info) => ({ kind: 'terminal', ...info }))
      set({ state, loading: false, tabs: terminalTabs })
    } catch (error) {
      set({ loading: false })
      get().notify(`加载失败：${errorText(error)}`, 'error')
    }
  },

  setView: (view, projectId) =>
    set({
      view,
      projectId: projectId ?? (view === 'project' ? get().projectId : null),
      activeTabId: null
    }),
  openTaskTab: (tab) => set({ view: 'tasks', tasksTab: tab, projectId: null, activeTabId: null }),
  setTasksTab: (tab) => set({ tasksTab: tab }),
  setActiveTab: (tabId) => set({ activeTabId: tabId }),
  openSession: (sessionId) => set({ sessionId }),
  closeSession: () => set({ sessionId: null }),

  notify: (text, kind = 'info') => {
    if (toastTimer) clearTimeout(toastTimer)
    set({ toast: { text, kind } })
    toastTimer = setTimeout(() => set({ toast: null }), 2800)
  },

  rescan: async () => {
    set({ scanning: true })
    try {
      const state = await window.api.rescan()
      set({ state, scanning: false })
      get().notify(`已重新扫描：${state.sessions.length} 个会话，${state.tasks.length} 个任务`)
    } catch (error) {
      set({ scanning: false })
      get().notify(`扫描失败：${errorText(error)}`, 'error')
    }
  },

  rescanSilent: async () => {
    try {
      const state = await window.api.rescan()
      set({ state })
    } catch {
      // 静默刷新失败不打扰用户
    }
  },

  saveProject: async (input) => {
    try {
      const state = await window.api.saveProject(input)
      set({ state })
      get().notify(input.id ? '项目已更新' : '项目已创建')
      return true
    } catch (error) {
      get().notify(`保存失败：${errorText(error)}`, 'error')
      return false
    }
  },

  removeProject: async (id) => {
    try {
      const state = await window.api.removeProject(id)
      set({ state, view: get().view === 'project' && get().projectId === id ? 'dashboard' : get().view })
      get().notify('项目已删除')
      return true
    } catch (error) {
      get().notify(`删除失败：${errorText(error)}`, 'error')
      return false
    }
  },

  setTaskReview: async (id, reviewStatus) => {
    try {
      const state = await window.api.setTaskReview(id, reviewStatus)
      set({ state })
    } catch (error) {
      get().notify(`更新失败：${errorText(error)}`, 'error')
    }
  },

  addManualTask: async (input) => {
    try {
      const state = await window.api.addManualTask(input)
      set({ state })
      get().notify('任务已添加')
      return true
    } catch (error) {
      get().notify(`添加失败：${errorText(error)}`, 'error')
      return false
    }
  },

  deleteTask: async (id) => {
    try {
      const state = await window.api.deleteTask(id)
      set({ state })
    } catch (error) {
      get().notify(`删除失败：${errorText(error)}`, 'error')
    }
  },

  openTerminalTab: async (input) => {
    try {
      const info = await window.api.terminalStart(input)
      set((prev) => ({
        tabs: [...prev.tabs.filter((tab) => tab.id !== info.id), { kind: 'terminal', ...info } as TerminalTabState],
        activeTabId: info.id
      }))
    } catch (error) {
      get().notify(`启动终端失败：${errorText(error)}`, 'error')
    }
  },

  openAcpTab: async (input) => {
    const tabId = newId('acp')
    const title = input.title || 'Claude Code · 新会话'
    const tab: AcpTabState = {
      kind: 'acp',
      id: tabId,
      title,
      cwd: input.cwd,
      projectId: input.projectId ?? null,
      sessionId: input.sessionId ?? '',
      status: 'loading',
      messages: [],
      plan: [],
      tools: [],
      permission: null
    }
    set((prev) => ({ tabs: [...prev.tabs, tab], activeTabId: tabId }))
    try {
      const result = await window.api.acpStart({ ...input, tabId })
      set((prev) => ({
        tabs: updateTab<AcpTabState>(prev.tabs, tabId, (current) => ({
          ...current,
          title: result.title || current.title,
          sessionId: result.sessionId,
          modes: result.modes ?? current.modes,
          status: current.status === 'loading' ? 'idle' : current.status
        }))
      }))
    } catch (error) {
      set((prev) => ({
        tabs: updateTab<AcpTabState>(prev.tabs, tabId, (current) => ({
          ...current,
          status: 'error',
          error: errorText(error)
        }))
      }))
      get().notify(`启动会话失败：${errorText(error)}`, 'error')
    }
  },

  openChangesTab: (input) => {
    const existing = get().tabs.find((tab) => tab.kind === 'changes' && tab.cwd === input.cwd)
    if (existing) {
      set({ activeTabId: existing.id })
      return
    }
    const title = input.title || `改动 · ${input.cwd.split('/').pop() || input.cwd}`
    const tab: ChangesTabState = {
      kind: 'changes',
      id: newId('changes'),
      title,
      cwd: input.cwd,
      projectId: input.projectId ?? null
    }
    set((prev) => ({ tabs: [...prev.tabs, tab], activeTabId: tab.id }))
  },

  closeTab: async (tabId) => {
    const tab = get().tabs.find((item) => item.id === tabId)
    if (!tab) return
    if (tab.kind === 'terminal') await window.api.terminalClose(tabId).catch(() => undefined)
    else if (tab.kind === 'acp') await window.api.acpClose(tabId).catch(() => undefined)
    set((prev) => ({
      tabs: prev.tabs.filter((item) => item.id !== tabId),
      activeTabId: prev.activeTabId === tabId ? null : prev.activeTabId
    }))
  },

  sendAcpPrompt: async (tabId, text) => {
    const trimmed = text.trim()
    if (!trimmed) return
    const tab = get().tabs.find((item) => item.id === tabId)
    if (!tab || tab.kind !== 'acp') return
    if (tab.status === 'loading' || tab.status === 'running' || tab.status === 'closed') return
    set((prev) => ({
      tabs: updateTab<AcpTabState>(prev.tabs, tabId, (current) => ({
        ...current,
        status: 'running',
        error: undefined,
        messages: [...current.messages, { id: newId('user'), role: 'user', text: trimmed }]
      }))
    }))
    try {
      await window.api.acpPrompt(tabId, trimmed)
    } catch {
      // 错误通过 ACP error 事件回传
    }
  },

  cancelAcp: async (tabId) => {
    await window.api.acpCancel(tabId).catch(() => undefined)
  },

  respondAcpPermission: async (tabId, optionId) => {
    const tab = get().tabs.find((item) => item.id === tabId)
    if (!tab || tab.kind !== 'acp' || !tab.permission) return
    const requestId = tab.permission.requestId
    set((prev) => ({
      tabs: updateTab<AcpTabState>(prev.tabs, tabId, (current) => ({ ...current, permission: null }))
    }))
    await window.api.acpRespondPermission(tabId, requestId, optionId).catch(() => undefined)
  },

  setAcpMode: async (tabId, modeId) => {
    try {
      await window.api.acpSetMode(tabId, modeId)
      set((prev) => ({
        tabs: updateTab<AcpTabState>(prev.tabs, tabId, (current) =>
          current.modes
            ? { ...current, modes: { ...current.modes, currentModeId: modeId } }
            : current
        )
      }))
    } catch (error) {
      get().notify(`切换模式失败：${errorText(error)}`, 'error')
    }
  }
}))

function bindGlobalListeners(
  set: (partial: Partial<AppStore> | ((state: AppStore) => Partial<AppStore>)) => void,
  get: () => AppStore
): void {
  if (listenersBound) return
  listenersBound = true

  window.api.onTerminalExit(({ id, exitCode }) => {
    set((prev) => ({
      tabs: updateTab<TerminalTabState>(prev.tabs, id, (tab) => ({ ...tab, status: 'exited', exitCode }))
    }))
    setTimeout(() => void get().rescanSilent(), 900)
  })

  window.api.onAcpEvent((event: AcpEvent) => {
    const tab = get().tabs.find((item) => item.id === event.tabId)
    if (!tab || tab.kind !== 'acp') return
    applyAcpEvent(set, get, event)
  })
}

function applyAcpEvent(
  set: (partial: Partial<AppStore> | ((state: AppStore) => Partial<AppStore>)) => void,
  get: () => AppStore,
  event: AcpEvent
): void {
  const tabId = event.tabId
  switch (event.type) {
    case 'user_chunk': {
      set((prev) => ({
        tabs: updateTab<AcpTabState>(prev.tabs, tabId, (current) => {
          if (current.status !== 'loading') return current
          const last = current.messages[current.messages.length - 1]
          if (last && last.role === 'user' && (!event.messageId || last.id === event.messageId)) {
            const messages = [...current.messages]
            messages[messages.length - 1] = { ...last, text: last.text + event.text }
            return { ...current, messages }
          }
          return {
            ...current,
            messages: [...current.messages, { id: event.messageId ?? newId('user'), role: 'user', text: event.text }]
          }
        })
      }))
      break
    }
    case 'message_chunk': {
      set((prev) => ({
        tabs: updateTab<AcpTabState>(prev.tabs, tabId, (current) => {
          const last = current.messages[current.messages.length - 1]
          if (last && last.role === 'assistant' && (!event.messageId || last.id === event.messageId)) {
            const messages = [...current.messages]
            messages[messages.length - 1] = { ...last, text: last.text + event.text }
            return { ...current, messages }
          }
          return {
            ...current,
            messages: [
              ...current.messages,
              { id: event.messageId ?? newId('assistant'), role: 'assistant', text: event.text }
            ]
          }
        })
      }))
      break
    }
    case 'plan': {
      set((prev) => ({
        tabs: updateTab<AcpTabState>(prev.tabs, tabId, (current) => ({ ...current, plan: event.entries }))
      }))
      break
    }
    case 'tool_call':
    case 'tool_call_update': {
      const incoming = event.toolCall
      if (!incoming.toolCallId) break
      set((prev) => ({
        tabs: updateTab<AcpTabState>(prev.tabs, tabId, (current) => {
          const index = current.tools.findIndex((tool) => tool.toolCallId === incoming.toolCallId)
          if (index >= 0) {
            const tools = [...current.tools]
            const existing = tools[index]
            tools[index] = {
              toolCallId: incoming.toolCallId,
              title: incoming.title ?? existing.title,
              kind: incoming.kind ?? existing.kind,
              status: incoming.status ?? existing.status
            }
            return { ...current, tools }
          }
          const tool: AcpToolCallState = {
            toolCallId: incoming.toolCallId,
            title: incoming.title || incoming.kind || '工具调用',
            kind: incoming.kind,
            status: incoming.status || 'pending'
          }
          return { ...current, tools: [...current.tools, tool] }
        })
      }))
      break
    }
    case 'permission_request': {
      set((prev) => ({
        tabs: updateTab<AcpTabState>(prev.tabs, tabId, (current) => ({
          ...current,
          permission: {
            requestId: event.requestId,
            title: event.toolCall?.title || '工具调用需要确认',
            options: event.options
          }
        }))
      }))
      break
    }
    case 'permission_resolved': {
      set((prev) => ({
        tabs: updateTab<AcpTabState>(prev.tabs, tabId, (current) =>
          current.permission?.requestId === event.requestId ? { ...current, permission: null } : current
        )
      }))
      break
    }
    case 'mode_changed': {
      set((prev) => ({
        tabs: updateTab<AcpTabState>(prev.tabs, tabId, (current) =>
          current.modes ? { ...current, modes: { ...current.modes, currentModeId: event.modeId } } : current
        )
      }))
      break
    }
    case 'prompt_done': {
      set((prev) => ({
        tabs: updateTab<AcpTabState>(prev.tabs, tabId, (current) => ({ ...current, status: 'idle' }))
      }))
      setTimeout(() => void get().rescanSilent(), 900)
      break
    }
    case 'error': {
      set((prev) => ({
        tabs: updateTab<AcpTabState>(prev.tabs, tabId, (current) => ({
          ...current,
          status: 'error',
          error: event.message,
          permission: null
        }))
      }))
      break
    }
    case 'closed': {
      set((prev) => ({
        tabs: updateTab<AcpTabState>(prev.tabs, tabId, (current) =>
          current.status === 'error' ? current : { ...current, status: 'closed' }
        )
      }))
      break
    }
  }
}

export function projectById(projects: Project[], id: string | null): Project | null {
  if (!id) return null
  return projects.find((project) => project.id === id) ?? null
}
