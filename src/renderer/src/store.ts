import { create } from 'zustand'
import { buildTaskStartPrompt } from '@/lib/taskPrompt'
import type {
  AcpEvent,
  AcpModeInfo,
  AcpPermissionOption,
  AcpPlanEntry,
  AcpStartInput,
  AppState,
  Project,
  ProjectInput,
  TaskColumn,
  TaskCreateInput,
  TaskUpdateInput,
  TerminalStartInput,
  TerminalTabInfo
} from '@shared/types'

export type View = 'dashboard' | 'tasks' | 'sessions' | 'project' | 'unassigned'
export type TaskViewMode = 'list' | 'board'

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
  pinned?: boolean
}

export interface ChangesTabState {
  kind: 'changes'
  id: string
  title: string
  cwd: string
  projectId: string | null
  pinned?: boolean
}

export interface FileTabState {
  kind: 'file'
  id: string
  title: string
  cwd: string
  path: string
  projectId: string | null
  sessionId?: string
  pinned?: boolean
}

export type WorkspaceTab = TerminalTabState | AcpTabState | ChangesTabState | FileTabState

interface AppStore {
  state: AppState | null
  loading: boolean
  scanning: boolean
  view: View
  viewNonce: number
  sidebarCollapsed: boolean
  sidebarWidth: number
  projectId: string | null
  sessionId: string | null
  selectedTaskId: string | null
  taskView: TaskViewMode
  taskStatusFilter: string
  toast: { text: string; kind: 'info' | 'error' } | null
  tabs: WorkspaceTab[]
  activeTabId: string | null
  init: () => Promise<void>
  setView: (view: View, projectId?: string | null) => void
  setSidebarCollapsed: (collapsed: boolean) => void
  setSidebarWidth: (width: number) => void
  openTaskFilter: (statusId: string) => void
  setTaskStatusFilter: (statusId: string) => void
  setTaskView: (view: TaskViewMode) => void
  openTask: (taskId: string) => void
  closeTask: () => void
  setActiveTab: (tabId: string | null) => void
  openSession: (sessionId: string) => void
  closeSession: () => void
  rescan: () => Promise<void>
  rescanSilent: () => Promise<void>
  saveProject: (input: ProjectInput) => Promise<boolean>
  removeProject: (id: string) => Promise<boolean>
  createTask: (input: TaskCreateInput) => Promise<boolean>
  updateTask: (id: string, patch: TaskUpdateInput) => Promise<boolean>
  addTaskComment: (id: string, text: string) => Promise<boolean>
  updateTaskComment: (taskId: string, commentId: string, text: string) => Promise<boolean>
  deleteTaskComment: (taskId: string, commentId: string) => Promise<boolean>
  deleteTask: (id: string) => Promise<boolean>
  saveTaskColumns: (columns: TaskColumn[]) => Promise<boolean>
  startTaskSession: (taskId: string, mode: 'chat' | 'terminal') => Promise<void>
  archiveSession: (sessionId: string) => Promise<boolean>
  deleteSession: (sessionId: string) => Promise<boolean>
  restoreSession: (sessionId: string) => Promise<boolean>
  notify: (text: string, kind?: 'info' | 'error') => void

  openTerminalTab: (input: TerminalStartInput) => Promise<void>
  openAcpTab: (input: Omit<AcpStartInput, 'tabId'> & { initialPrompt?: string }) => Promise<void>
  openChangesTab: (input: { cwd: string; title?: string; projectId?: string | null }) => void
  openFileTab: (input: { cwd: string; path: string; title?: string; projectId?: string | null; sessionId?: string }) => void
  closeTab: (tabId: string) => Promise<void>
  closeOtherTabs: (tabId: string) => Promise<void>
  closeAllTabs: () => Promise<void>
  renameTab: (tabId: string, title: string) => void
  togglePinTab: (tabId: string) => void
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

function orderTabs(tabs: WorkspaceTab[]): WorkspaceTab[] {
  return [...tabs.filter((tab) => tab.pinned), ...tabs.filter((tab) => !tab.pinned)]
}

async function disposeTabs(tabs: WorkspaceTab[]): Promise<void> {
  let hasTerminal = false
  await Promise.all(
    tabs.map(async (tab) => {
      if (tab.kind === 'terminal') {
        hasTerminal = true
        await window.api.terminalClose(tab.id).catch(() => undefined)
      } else if (tab.kind === 'acp') {
        await window.api.acpClose(tab.id).catch(() => undefined)
      }
    })
  )
  if (hasTerminal) setTimeout(() => void useAppStore.getState().rescanSilent(), 300)
}

export const useAppStore = create<AppStore>((set, get) => ({
  state: null,
  loading: true,
  scanning: false,
  view: 'dashboard',
  viewNonce: 0,
  sidebarCollapsed: typeof localStorage !== 'undefined' && localStorage.getItem('setaria.sidebarCollapsed') === '1',
  sidebarWidth: (() => {
    const saved = typeof localStorage !== 'undefined' ? Number(localStorage.getItem('setaria.sidebarWidth')) : NaN
    return Number.isFinite(saved) && saved >= 160 && saved <= 420 ? saved : 212
  })(),
  projectId: null,
  sessionId: null,
  selectedTaskId: null,
  taskView: 'list',
  taskStatusFilter: 'all',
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
      const terminalTabs: WorkspaceTab[] = orderTabs(terminals.map((info) => ({ kind: 'terminal', ...info })))
      set({
        state,
        loading: false,
        tabs: terminalTabs,
        view: state.settings.defaultView,
        taskView: state.settings.defaultTaskView
      })
    } catch (error) {
      set({ loading: false })
      get().notify(`加载失败：${errorText(error)}`, 'error')
    }
  },

  setView: (view, projectId) => {
    const projects = get().state?.projects ?? []
    const candidate = projectId ?? get().projectId
    const nextProjectId =
      projects.find((project) => project.id === candidate)?.id ?? projects[0]?.id ?? null
    set({ view, projectId: nextProjectId, activeTabId: null, viewNonce: get().viewNonce + 1 })
  },
  openTaskFilter: (statusId) => {
    get().setView('tasks')
    set({ taskStatusFilter: statusId })
  },
  setTaskStatusFilter: (statusId) => set({ taskStatusFilter: statusId }),
  setSidebarCollapsed: (collapsed) => {
    localStorage.setItem('setaria.sidebarCollapsed', collapsed ? '1' : '0')
    set({ sidebarCollapsed: collapsed })
  },
  setSidebarWidth: (width) => {
    const next = Math.min(420, Math.max(160, width))
    localStorage.setItem('setaria.sidebarWidth', String(next))
    set({ sidebarWidth: next })
  },
  setTaskView: (taskView) => set({ taskView }),
  openTask: (taskId) => set({ selectedTaskId: taskId }),
  closeTask: () => set({ selectedTaskId: null }),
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

  createTask: async (input) => {
    try {
      const state = await window.api.createTask(input)
      set({ state })
      get().notify('任务已创建')
      return true
    } catch (error) {
      get().notify(`创建失败：${errorText(error)}`, 'error')
      return false
    }
  },

  updateTask: async (id, patch) => {
    try {
      const state = await window.api.updateTask(id, patch)
      set({ state })
      return true
    } catch (error) {
      get().notify(`更新失败：${errorText(error)}`, 'error')
      return false
    }
  },

  addTaskComment: async (id, text) => {
    try {
      const state = await window.api.addTaskComment(id, text)
      set({ state })
      return true
    } catch (error) {
      get().notify(`添加评论失败：${errorText(error)}`, 'error')
      return false
    }
  },

  updateTaskComment: async (taskId, commentId, text) => {
    try {
      const state = await window.api.updateTaskComment(taskId, commentId, text)
      set({ state })
      return true
    } catch (error) {
      get().notify(`更新评论失败：${errorText(error)}`, 'error')
      return false
    }
  },

  deleteTaskComment: async (taskId, commentId) => {
    try {
      const state = await window.api.deleteTaskComment(taskId, commentId)
      set({ state })
      return true
    } catch (error) {
      get().notify(`删除评论失败：${errorText(error)}`, 'error')
      return false
    }
  },

  deleteTask: async (id) => {
    try {
      const state = await window.api.deleteTask(id)
      set((prev) => ({
        state,
        selectedTaskId: prev.selectedTaskId === id ? null : prev.selectedTaskId
      }))
      get().notify('任务已删除')
      return true
    } catch (error) {
      get().notify(`删除失败：${errorText(error)}`, 'error')
      return false
    }
  },

  saveTaskColumns: async (columns) => {
    try {
      const state = await window.api.saveTaskColumns(columns)
      set({ state })
      get().notify('列配置已保存')
      return true
    } catch (error) {
      get().notify(`保存列配置失败：${errorText(error)}`, 'error')
      return false
    }
  },

  startTaskSession: async (taskId, mode) => {
    const state = get().state
    const task = state?.tasks.find((item) => item.id === taskId)
    if (!task || !state) return
    const project = state.projects.find((item) => item.id === task.projectId)
    const linkedSession = task.sessionId ? state.sessions.find((item) => item.id === task.sessionId) : undefined
    if (task.sessionId) {
      if (!linkedSession) {
        get().notify('关联会话已归档或不存在，恢复会话后才能继续', 'error')
        return
      }
      const cwd = linkedSession.cwd || task.sessionCwd || project?.repoPaths[0] || ''
      if (!cwd) {
        get().notify('该会话没有工作目录，无法继续', 'error')
        return
      }
      get().closeTask()
      if (mode === 'chat') {
        await get().openAcpTab({
          cwd,
          sessionId: linkedSession.id,
          title: `续跑 · ${linkedSession.title}`,
          projectId: linkedSession.projectId
        })
      } else {
        await get().openTerminalTab({
          cwd,
          resumeSessionId: linkedSession.id,
          title: `续跑 · ${linkedSession.title}`,
          projectId: linkedSession.projectId
        })
      }
      return
    }
    const cwd = task.sessionCwd || project?.repoPaths[0] || ''
    if (!cwd) {
      get().notify('该任务没有关联项目或会话目录，无法启动会话', 'error')
      return
    }
    const initialPrompt = buildTaskStartPrompt(task, project?.name ?? '', cwd)
    get().closeTask()
    if (mode === 'chat') {
      await get().openAcpTab({
        cwd,
        title: `任务 #${task.number} · ${task.title.slice(0, 24)}`,
        projectId: task.projectId,
        initialPrompt
      })
    } else {
      await get().openTerminalTab({
        cwd,
        title: `任务 #${task.number} · ${task.title.slice(0, 24)}`,
        projectId: task.projectId,
        initialPrompt,
        taskId: task.id
      })
    }
  },

  archiveSession: async (sessionId) => {
    try {
      const state = await window.api.sessionArchive(sessionId)
      set((prev) => ({ state, sessionId: prev.sessionId === sessionId ? null : prev.sessionId }))
      get().notify('会话已归档并压缩')
      return true
    } catch (error) {
      get().notify(`归档失败：${errorText(error)}`, 'error')
      return false
    }
  },

  deleteSession: async (sessionId) => {
    try {
      const state = await window.api.sessionDelete(sessionId)
      set((prev) => ({
        state,
        sessionId: prev.sessionId === sessionId ? null : prev.sessionId,
        selectedTaskId:
          prev.selectedTaskId && state.tasks.some((task) => task.id === prev.selectedTaskId)
            ? prev.selectedTaskId
            : null
      }))
      get().notify('会话已从磁盘删除')
      return true
    } catch (error) {
      get().notify(`删除失败：${errorText(error)}`, 'error')
      return false
    }
  },

  restoreSession: async (sessionId) => {
    try {
      const state = await window.api.sessionRestore(sessionId)
      set({ state })
      get().notify('会话已恢复')
      return true
    } catch (error) {
      get().notify(`恢复失败：${errorText(error)}`, 'error')
      return false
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
    const { initialPrompt, ...startInput } = input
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
      const result = await window.api.acpStart({ ...startInput, tabId })
      set((prev) => ({
        tabs: updateTab<AcpTabState>(prev.tabs, tabId, (current) => ({
          ...current,
          title: result.title || current.title,
          sessionId: result.sessionId,
          modes: result.modes ?? current.modes,
          status: current.status === 'loading' ? 'idle' : current.status
        }))
      }))
      if (initialPrompt?.trim()) {
        void get().sendAcpPrompt(tabId, initialPrompt)
      }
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

  openFileTab: (input) => {
    const existing = get().tabs.find((tab) => tab.kind === 'file' && tab.path === input.path)
    if (existing) {
      set({ activeTabId: existing.id })
      return
    }
    const tab: FileTabState = {
      kind: 'file',
      id: newId('file'),
      title: input.title || input.path.split('/').pop() || input.path,
      cwd: input.cwd,
      path: input.path,
      projectId: input.projectId ?? null,
      sessionId: input.sessionId
    }
    set((prev) => ({ tabs: [...prev.tabs, tab], activeTabId: tab.id }))
  },

  closeTab: async (tabId) => {
    const tab = get().tabs.find((item) => item.id === tabId)
    if (!tab) return
    await disposeTabs([tab])
    set((prev) => ({
      tabs: prev.tabs.filter((item) => item.id !== tabId),
      activeTabId: prev.activeTabId === tabId ? null : prev.activeTabId
    }))
  },

  closeOtherTabs: async (tabId) => {
    const tabs = get().tabs
    if (!tabs.some((item) => item.id === tabId)) return
    const closeIds = new Set(tabs.filter((item) => item.id !== tabId && !item.pinned).map((item) => item.id))
    await disposeTabs(tabs.filter((item) => closeIds.has(item.id)))
    set((prev) => ({
      tabs: prev.tabs.filter((item) => !closeIds.has(item.id)),
      activeTabId: tabId
    }))
  },

  closeAllTabs: async () => {
    const closeIds = new Set(get().tabs.filter((item) => !item.pinned).map((item) => item.id))
    if (closeIds.size === 0) return
    await disposeTabs(get().tabs.filter((item) => closeIds.has(item.id)))
    set((prev) => {
      const tabs = prev.tabs.filter((item) => !closeIds.has(item.id))
      return {
        tabs,
        activeTabId: tabs.some((item) => item.id === prev.activeTabId) ? prev.activeTabId : (tabs[0]?.id ?? null)
      }
    })
  },

  renameTab: (tabId, title) => {
    const next = title.trim()
    const tab = get().tabs.find((item) => item.id === tabId)
    if (!next || !tab) return
    set((prev) => ({
      tabs: updateTab<WorkspaceTab>(prev.tabs, tabId, (current) => ({ ...current, title: next }) as WorkspaceTab)
    }))
    if (tab.kind === 'terminal') void window.api.terminalUpdate(tabId, { title: next }).catch(() => undefined)
  },

  togglePinTab: (tabId) => {
    const tab = get().tabs.find((item) => item.id === tabId)
    if (!tab) return
    const pinned = !tab.pinned
    set((prev) => ({
      tabs: orderTabs(
        updateTab<WorkspaceTab>(prev.tabs, tabId, (current) => ({ ...current, pinned }) as WorkspaceTab)
      )
    }))
    if (tab.kind === 'terminal') void window.api.terminalUpdate(tabId, { pinned }).catch(() => undefined)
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

  window.api.onStateUpdated((state) => {
    set({ state })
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
