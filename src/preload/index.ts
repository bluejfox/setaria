import { contextBridge, ipcRenderer } from 'electron'
import type { AcpEvent, AppState, HarnessConsoleApi, TerminalDataPayload, TerminalExitPayload } from '../shared/types'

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
  pickLocalDirectory: () => ipcRenderer.invoke('project:pick-directory'),
  listDirectory: (path) => ipcRenderer.invoke('fs:list-directory', path),
  readFilePreview: (path) => ipcRenderer.invoke('fs:read-file-preview', path),
  writeFileText: (path, content, expectedMtimeMs) =>
    ipcRenderer.invoke('fs:write-file-text', path, content, expectedMtimeMs),
  createEntry: (parentDir, name, kind) => ipcRenderer.invoke('fs:create-entry', parentDir, name, kind),
  renameEntry: (path, newName) => ipcRenderer.invoke('fs:rename-entry', path, newName),
  deleteEntry: (path) => ipcRenderer.invoke('fs:delete-entry', path),
  duplicateEntry: (path) => ipcRenderer.invoke('fs:duplicate-entry', path),
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),
  updateAnalysisRule: (id, patch) => ipcRenderer.invoke('analysis-feedback:rule-update', id, patch),
  deleteAnalysisRule: (id) => ipcRenderer.invoke('analysis-feedback:rule-delete', id),
  regenerateAnalysisRules: () => ipcRenderer.invoke('analysis-feedback:regenerate'),
  clearAnalysisFeedback: () => ipcRenderer.invoke('analysis-feedback:clear'),
  convergeTasksPreview: () => ipcRenderer.invoke('task:converge-preview'),
  convergeTasks: () => ipcRenderer.invoke('task:converge'),
  removeProject: (id) => ipcRenderer.invoke('project:remove', id),
  createTask: (input) => ipcRenderer.invoke('task:create', input),
  updateTask: (id, patch) => ipcRenderer.invoke('task:update', id, patch),
  addTaskComment: (id, text) => ipcRenderer.invoke('task:comment', id, text),
  updateTaskComment: (id, commentId, text) => ipcRenderer.invoke('task:comment-update', id, commentId, text),
  deleteTaskComment: (id, commentId) => ipcRenderer.invoke('task:comment-delete', id, commentId),
  deleteTask: (id) => ipcRenderer.invoke('task:delete', id),
  saveTaskColumns: (columns) => ipcRenderer.invoke('task:columns', columns),
  openPath: (path) => ipcRenderer.invoke('shell:open-path', path),
  openExternal: (url) => ipcRenderer.invoke('shell:open-external', url),
  showItemInFolder: (path) => ipcRenderer.invoke('shell:show-item', path),
  gitChanges: (repoPath) => ipcRenderer.invoke('git:changes', repoPath),
  gitCommitDetail: (repoPath, hash, fallbackCwd) =>
    ipcRenderer.invoke('git:commit-detail', repoPath, hash, fallbackCwd),
  gitFileHistory: (repoPath, filePath) => ipcRenderer.invoke('git:file-history', repoPath, filePath),
  gitFileCommitDiff: (repoPath, hash, filePath, fallbackCwd) =>
    ipcRenderer.invoke('git:file-commit-diff', repoPath, hash, filePath, fallbackCwd),
  sessionFileHistory: (sessionId, filePath) =>
    ipcRenderer.invoke('session:file-history', sessionId, filePath),
  sessionFileHistories: (sessionId) => ipcRenderer.invoke('session:file-histories', sessionId),
  sessionArchive: (sessionId) => ipcRenderer.invoke('session:archive', sessionId),
  sessionDelete: (sessionId) => ipcRenderer.invoke('session:delete', sessionId),
  sessionRestore: (sessionId) => ipcRenderer.invoke('session:restore', sessionId),

  terminalStart: (input) => ipcRenderer.invoke('terminal:start', input),
  terminalList: () => ipcRenderer.invoke('terminal:list'),
  terminalUpdate: (id, patch) => ipcRenderer.invoke('terminal:update', id, patch),
  terminalWrite: (id, data) => ipcRenderer.invoke('terminal:write', id, data),
  terminalResize: (id, cols, rows) => ipcRenderer.invoke('terminal:resize', id, cols, rows),
  terminalKill: (id) => ipcRenderer.invoke('terminal:kill', id),
  terminalClose: (id) => ipcRenderer.invoke('terminal:close', id),
  terminalBuffer: (id) => ipcRenderer.invoke('terminal:buffer', id),
  onTerminalData: subscribe<TerminalDataPayload>('terminal:data'),
  onTerminalExit: subscribe<TerminalExitPayload>('terminal:exit'),
  onStateUpdated: subscribe<AppState>('state:updated'),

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
