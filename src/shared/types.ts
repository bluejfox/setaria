export type HarnessSource = 'claude' | 'codex' | 'manual'

export type HarnessTaskStatus = 'pending' | 'in_progress' | 'completed' | 'unknown'

export type TaskPriority = 'P0' | 'P1' | 'P2' | 'P3' | null

export type TaskColumnTone = 'warn' | 'info' | 'ok' | 'bad' | 'muted'

export interface TaskColumn {
  id: string
  name: string
  tone: TaskColumnTone
}

export interface TaskActivity {
  id: string
  type: 'created' | 'status' | 'edited' | 'session'
  text: string
  at: string
  author?: 'me' | 'system'
  field?: string
  oldValue?: string
  newValue?: string
}

export interface TaskComment {
  id: string
  text: string
  createdAt: string
  updatedAt?: string
  edited?: boolean
}

export interface TaskItem {
  id: string
  number: number
  provider: 'local'
  projectId: string | null
  origin: 'session' | 'manual'
  source: HarnessSource
  sessionId: string
  sessionTitle: string
  sessionCwd: string
  title: string
  description: string
  statusId: string
  priority: TaskPriority
  tags: string[]
  dueDate: string | null
  harnessStatus: HarnessTaskStatus
  order: number
  createdAt: string
  updatedAt: string
  completedAt?: string
  titleOverridden?: boolean
  descriptionOverridden?: boolean
  analysis?: boolean
  comments: TaskComment[]
  activity: TaskActivity[]
}

export type SessionAnalysisTaskStatus = 'completed' | 'in_progress' | 'not_started' | 'blocked'

export interface SessionAnalysisTaskResult {
  title: string
  description: string
  status: SessionAnalysisTaskStatus
  evidence?: string
}

export interface SessionAnalysisSuggestedTask {
  title: string
  description: string
  status: SessionAnalysisTaskStatus
}

export interface SessionAnalysisRecord {
  sessionId: string
  fingerprint: string
  analyzedAt: string
  summary: string
  outcome: 'completed' | 'partial' | 'blocked' | 'unknown'
  tasks: SessionAnalysisTaskResult[]
  taskId?: string
  error?: string
}

export interface TaskConvergenceSessionPreview {
  sessionId: string
  sessionTitle: string
  targetTaskNumber: number
  targetTaskTitle: string
  targetReason: 'session-analysis' | 'manual' | 'user-modified' | 'auto'
  preservedTaskNumbers: number[]
  mergedTaskNumbers: number[]
  remainingTaskNumbers: number[]
}

export interface TaskConvergencePreview {
  sessions: TaskConvergenceSessionPreview[]
  tasksBefore: number
  tasksAfter: number
  tasksRemoved: number
  affectedSessions: number
}

export interface TaskConvergenceResult {
  preview: TaskConvergencePreview
  backupPath?: string
}

export interface TaskSourceInfo {
  id: string
  label: string
  description?: string
  available: boolean
}

export interface TaskCreateInput {
  title: string
  description?: string
  projectId?: string | null
  statusId?: string
  priority?: TaskPriority
  tags?: string[]
  dueDate?: string | null
  sessionId?: string | null
}

export interface TaskUpdateInput {
  title?: string
  description?: string
  projectId?: string | null
  statusId?: string
  priority?: TaskPriority
  tags?: string[]
  dueDate?: string | null
  beforeTaskId?: string | null
  sessionId?: string | null
}

export interface Project {
  id: string
  name: string
  repoPaths: string[]
  todoProject?: string
  createdAt: string
}

export interface SessionChangedFile {
  path: string
  edits: number
  tools: string[]
  lastAt: string
}

export interface SessionCommitFile {
  path: string
  additions: number
  deletions: number
}

export interface SessionCommit {
  hash: string
  branch: string
  subject: string
  committedAt: string
  repoPath: string
  repoRoot?: string
  repoName?: string
  filesChanged?: number
  insertions?: number
  deletions?: number
  files?: SessionCommitFile[]
}

export interface SessionFileChangeEvent {
  ts: string
  tool: string
  additions: number
  deletions: number
  diff: string
}

export interface SessionInfo {
  id: string
  source: 'claude'
  projectId: string | null
  title: string
  cwd: string
  gitBranch?: string
  branches: string[]
  commits: SessionCommit[]
  model?: string
  firstPrompt: string
  messageCount: number
  startedAt: string
  updatedAt: string
  filePath: string
  changedFiles: SessionChangedFile[]
  taskIds: string[]
  taskTotal: number
  taskCompleted: number
  taskUnconfirmed: number
  taskOpen: number
  summary?: string
  outcome?: string
  analysisAt?: string
  analysisError?: string
}

export interface SuggestedProject {
  cwd: string
  name: string
  sessionCount: number
  lastUpdatedAt: string
}

export interface ArchivedSessionRecord {
  sessionId: string
  title: string
  cwd: string
  archivedAt: string
  archiveFile: string
  entries: string[]
  originalSize: number
  archiveSize: number
  summary?: string
  outcome?: string
  taskCount: number
  completedTaskCount: number
}

export interface DirectoryEntry {
  name: string
  path: string
  isDir: boolean
}

export interface FilePreviewResult {
  ok: boolean
  kind: 'text' | 'image' | 'pdf' | 'binary' | 'tooLarge' | 'error'
  size?: number
  mtimeMs?: number
  content?: string
  dataUrl?: string
  mime?: string
  error?: string
}

export interface WriteFileResult {
  ok: boolean
  conflict?: boolean
  mtimeMs?: number
  error?: string
}

export interface AppSettings {
  defaultView: 'dashboard' | 'tasks' | 'sessions'
  defaultTaskView: 'list' | 'board'
  autoAnalyze: boolean
}

export interface AnalysisFeedbackEvent {
  id: string
  type: 'delete' | 'edit'
  taskId: string
  taskTitle: string
  description?: string
  sessionId?: string
  projectId?: string | null
  statusId?: string
  field?: 'title' | 'description' | 'status'
  before?: string
  after?: string
  at: string
}

export interface AnalysisRule {
  id: string
  text: string
  enabled: boolean
  sourceCount: number
  createdAt: string
  updatedAt: string
}

export interface AnalysisFeedbackState {
  events: AnalysisFeedbackEvent[]
  rules: AnalysisRule[]
  revision: number
  lastConsolidatedRevision: number
  merging: boolean
  lastMergeAt?: string
  lastMergeError?: string
}

export interface AppState {
  projects: Project[]
  sessions: SessionInfo[]
  tasks: TaskItem[]
  taskColumns: TaskColumn[]
  taskSources: TaskSourceInfo[]
  suggestedProjects: SuggestedProject[]
  archivedSessions: ArchivedSessionRecord[]
  scannedAt: string
  claudeRoots: string[]
  analysisPending: number
  analysisRunning: boolean
  settings: AppSettings
  analysisFeedback: AnalysisFeedbackState
  dataFilePath: string
  archiveDir: string
  appVersion: string
}

export interface ProjectInput {
  id?: string
  name: string
  repoPaths: string[]
  todoProject?: string
}

export interface TerminalStartInput {
  cwd: string
  resumeSessionId?: string
  initialPrompt?: string
  title?: string
  projectId?: string | null
  taskId?: string
}

export interface TerminalTabInfo {
  id: string
  title: string
  cwd: string
  resumeSessionId?: string
  sessionId?: string
  status: 'running' | 'exited'
  exitCode?: number
  startedAt: string
  projectId?: string | null
  pinned?: boolean
}

export interface AcpStartInput {
  tabId: string
  cwd: string
  sessionId?: string
  title?: string
  projectId?: string | null
}

export interface AcpModeInfo {
  id: string
  name: string
  description?: string
}

export interface AcpStartResult {
  tabId: string
  sessionId: string
  title: string
  modes?: { currentModeId: string; availableModes: AcpModeInfo[] }
}

export interface AcpPermissionOption {
  optionId: string
  name: string
  kind?: string
}

export interface AcpToolCallInfo {
  toolCallId: string
  title?: string
  kind?: string
  status?: string
}

export interface AcpPlanEntry {
  content: string
  status: string
  priority?: string
}

export type AcpEvent =
  | { tabId: string; type: 'user_chunk'; messageId?: string; text: string }
  | { tabId: string; type: 'message_chunk'; messageId?: string; text: string }
  | { tabId: string; type: 'plan'; entries: AcpPlanEntry[] }
  | { tabId: string; type: 'tool_call'; toolCall: AcpToolCallInfo }
  | { tabId: string; type: 'tool_call_update'; toolCall: AcpToolCallInfo }
  | { tabId: string; type: 'permission_request'; requestId: string; toolCall?: AcpToolCallInfo; options: AcpPermissionOption[] }
  | { tabId: string; type: 'permission_resolved'; requestId: string }
  | { tabId: string; type: 'prompt_done'; stopReason?: string }
  | { tabId: string; type: 'mode_changed'; modeId: string }
  | { tabId: string; type: 'error'; message: string }
  | { tabId: string; type: 'closed' }

export interface GitChangedFile {
  path: string
  oldPath?: string
  status: string
  staged: boolean
  unstaged: boolean
  untracked: boolean
  additions: number
  deletions: number
  binary?: boolean
  diff: string
}

export interface GitChangesResult {
  isRepo: boolean
  repoRoot?: string
  branch?: string
  files: GitChangedFile[]
  error?: string
}

export interface GitCommitDetailResult {
  ok: boolean
  diff: string
  files: SessionCommitFile[]
  filesChanged: number
  insertions: number
  deletions: number
  error?: string
}

export interface GitFileHistoryCommit {
  hash: string
  shortHash: string
  author: string
  date: string
  subject: string
  additions: number
  deletions: number
}

export interface TerminalDataPayload {
  id: string
  data: string
}

export interface TerminalExitPayload {
  id: string
  exitCode: number
}

export interface HarnessConsoleApi {
  getState(): Promise<AppState>
  rescan(): Promise<AppState>
  saveProject(input: ProjectInput): Promise<AppState>
  pickLocalDirectory(): Promise<string | null>
  listDirectory(path: string): Promise<DirectoryEntry[]>
  readFilePreview(path: string): Promise<FilePreviewResult>
  writeFileText(path: string, content: string, expectedMtimeMs?: number): Promise<WriteFileResult>
  createEntry(parentDir: string, name: string, kind: 'file' | 'folder'): Promise<string>
  renameEntry(path: string, newName: string): Promise<string>
  deleteEntry(path: string): Promise<void>
  duplicateEntry(path: string): Promise<string>
  updateSettings(patch: Partial<AppSettings>): Promise<AppState>
  updateAnalysisRule(id: string, patch: { text?: string; enabled?: boolean }): Promise<AppState>
  deleteAnalysisRule(id: string): Promise<AppState>
  regenerateAnalysisRules(): Promise<AppState>
  clearAnalysisFeedback(): Promise<AppState>
  convergeTasksPreview(): Promise<TaskConvergencePreview>
  convergeTasks(): Promise<TaskConvergenceResult>
  removeProject(id: string): Promise<AppState>
  createTask(input: TaskCreateInput): Promise<AppState>
  updateTask(id: string, patch: TaskUpdateInput): Promise<AppState>
  addTaskComment(id: string, text: string): Promise<AppState>
  updateTaskComment(id: string, commentId: string, text: string): Promise<AppState>
  deleteTaskComment(id: string, commentId: string): Promise<AppState>
  deleteTask(id: string): Promise<AppState>
  saveTaskColumns(columns: TaskColumn[]): Promise<AppState>
  openPath(path: string): Promise<void>
  openExternal(url: string): Promise<void>
  showItemInFolder(path: string): Promise<void>
  gitChanges(repoPath: string): Promise<GitChangesResult>
  gitCommitDetail(repoPath: string, hash: string, fallbackCwd?: string): Promise<GitCommitDetailResult>
  gitFileHistory(repoPath: string, filePath: string): Promise<{ ok: boolean; commits: GitFileHistoryCommit[]; error?: string }>
  gitFileCommitDiff(
    repoPath: string,
    hash: string,
    filePath: string,
    fallbackCwd?: string
  ): Promise<{ ok: boolean; diff: string; error?: string }>
  sessionFileHistory(
    sessionId: string,
    filePath: string
  ): Promise<{ ok: boolean; events: SessionFileChangeEvent[]; error?: string }>
  sessionFileHistories(
    sessionId: string
  ): Promise<{ ok: boolean; files: Array<{ path: string; events: SessionFileChangeEvent[] }>; error?: string }>
  sessionArchive(sessionId: string): Promise<AppState>
  sessionDelete(sessionId: string): Promise<AppState>
  sessionRestore(sessionId: string): Promise<AppState>

  terminalStart(input: TerminalStartInput): Promise<TerminalTabInfo>
  terminalUpdate(id: string, patch: { title?: string; pinned?: boolean }): Promise<TerminalTabInfo | null>
  terminalList(): Promise<TerminalTabInfo[]>
  terminalWrite(id: string, data: string): Promise<void>
  terminalResize(id: string, cols: number, rows: number): Promise<void>
  terminalKill(id: string): Promise<void>
  terminalClose(id: string): Promise<void>
  terminalBuffer(id: string): Promise<string>
  onTerminalData(callback: (payload: TerminalDataPayload) => void): () => void
  onTerminalExit(callback: (payload: TerminalExitPayload) => void): () => void
  onStateUpdated(callback: (state: AppState) => void): () => void

  acpStart(input: AcpStartInput): Promise<AcpStartResult>
  acpPrompt(tabId: string, text: string): Promise<{ stopReason?: string }>
  acpCancel(tabId: string): Promise<void>
  acpRespondPermission(tabId: string, requestId: string, optionId: string | null): Promise<void>
  acpSetMode(tabId: string, modeId: string): Promise<void>
  acpClose(tabId: string): Promise<void>
  acpList(): Promise<string[]>
  onAcpEvent(callback: (event: AcpEvent) => void): () => void
}
