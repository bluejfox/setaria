import { contextBridge, ipcRenderer } from 'electron'
import type { AcpEvent, HarnessConsoleApi, TerminalDataPayload, TerminalExitPayload } from '../shared/types'

function subscribe<T>(channel: string) {
  return (callback: (payload: T) => void): (() => void) => {
    const listener = (_event: unknown, payload: T) => callback(payload)
    ipcRenderer.on(channel, listener)
    return () => ipcRenderer.removeListener(channel, listener)
  }
}

const api: HarnessConsoleApi = {
  getState: () => ipcRenderer.invoke('state:get'),
  rescan: () => ipcRenderer.invoke('state:rescan'),
  saveProject: (input) => ipcRenderer.invoke('project:save', input),
  removeProject: (id) => ipcRenderer.invoke('project:remove', id),
  setTaskReview: (id, reviewStatus) => ipcRenderer.invoke('task:set-review', id, reviewStatus),
  addManualTask: (input) => ipcRenderer.invoke('task:add', input),
  deleteTask: (id) => ipcRenderer.invoke('task:delete', id),
  openPath: (path) => ipcRenderer.invoke('shell:open-path', path),
  showItemInFolder: (path) => ipcRenderer.invoke('shell:show-item', path),
  gitChanges: (repoPath) => ipcRenderer.invoke('git:changes', repoPath),
  gitCommitDetail: (repoPath, hash, fallbackCwd) =>
    ipcRenderer.invoke('git:commit-detail', repoPath, hash, fallbackCwd),
  gitFileHistory: (repoPath, filePath) => ipcRenderer.invoke('git:file-history', repoPath, filePath),
  gitFileCommitDiff: (repoPath, hash, filePath, fallbackCwd) =>
    ipcRenderer.invoke('git:file-commit-diff', repoPath, hash, filePath, fallbackCwd),
  sessionFileHistory: (sessionId, filePath) =>
    ipcRenderer.invoke('session:file-history', sessionId, filePath),

  terminalStart: (input) => ipcRenderer.invoke('terminal:start', input),
  terminalList: () => ipcRenderer.invoke('terminal:list'),
  terminalWrite: (id, data) => ipcRenderer.invoke('terminal:write', id, data),
  terminalResize: (id, cols, rows) => ipcRenderer.invoke('terminal:resize', id, cols, rows),
  terminalKill: (id) => ipcRenderer.invoke('terminal:kill', id),
  terminalClose: (id) => ipcRenderer.invoke('terminal:close', id),
  terminalBuffer: (id) => ipcRenderer.invoke('terminal:buffer', id),
  onTerminalData: subscribe<TerminalDataPayload>('terminal:data'),
  onTerminalExit: subscribe<TerminalExitPayload>('terminal:exit'),

  acpStart: (input) => ipcRenderer.invoke('acp:start', input),
  acpPrompt: (tabId, text) => ipcRenderer.invoke('acp:prompt', tabId, text),
  acpCancel: (tabId) => ipcRenderer.invoke('acp:cancel', tabId),
  acpRespondPermission: (tabId, requestId, optionId) =>
    ipcRenderer.invoke('acp:respond-permission', tabId, requestId, optionId),
  acpSetMode: (tabId, modeId) => ipcRenderer.invoke('acp:set-mode', tabId, modeId),
  acpClose: (tabId) => ipcRenderer.invoke('acp:close', tabId),
  acpList: () => ipcRenderer.invoke('acp:list'),
  onAcpEvent: subscribe<AcpEvent>('acp:event')
}

contextBridge.exposeInMainWorld('api', api)
