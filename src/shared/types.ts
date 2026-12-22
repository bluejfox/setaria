export type HarnessSource = 'claude' | 'codex' | 'manual'

export type HarnessTaskStatus = 'pending' | 'in_progress' | 'completed' | 'unknown'

export type ReviewStatus = 'unconfirmed' | 'todo' | 'in_progress' | 'done' | 'ignored'

export interface Project {
  id: string
  name: string
  repoPaths: string[]
  todoProject?: string
  createdAt: string
}

export interface TaskItem {
  id: string
  projectId: string | null
  source: HarnessSource
  sessionId: string
  sessionTitle: string
  sessionCwd: string
  title: string
  description: string
  harnessStatus: HarnessTaskStatus
  reviewStatus: ReviewStatus
  order: number
  manual: boolean
  createdAt: string
  updatedAt: string
  confirmedAt?: string
  completedAt?: string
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
}

export interface SuggestedProject {
  cwd: string
  name: string
  sessionCount: number
  lastUpdatedAt: string
}

export interface AppState {
  projects: Project[]
  sessions: SessionInfo[]
  tasks: TaskItem[]
  suggestedProjects: SuggestedProject[]
  scannedAt: string
  claudeRoots: string[]
}

export interface ProjectInput {
  id?: string
  name: string
  repoPaths: string[]
  todoProject?: string
}

export interface ManualTaskInput {
  projectId: string | null
  title: string
  description?: string
}

export interface TerminalStartInput {
  cwd: string
  resumeSessionId?: string
  title?: string
  projectId?: string | null
}

export interface TerminalTabInfo {
  id: string
  title: string
  cwd: string
  resumeSessionId?: string
  status: 'running' | 'exited'
  exitCode?: number
  startedAt: string
  projectId?: string | null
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
  removeProject(id: string): Promise<AppState>
  setTaskReview(id: string, reviewStatus: ReviewStatus): Promise<AppState>
  addManualTask(input: ManualTaskInput): Promise<AppState>
  deleteTask(id: string): Promise<AppState>
  openPath(path: string): Promise<void>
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

  terminalStart(input: TerminalStartInput): Promise<TerminalTabInfo>
  terminalList(): Promise<TerminalTabInfo[]>
  terminalWrite(id: string, data: string): Promise<void>
  terminalResize(id: string, cols: number, rows: number): Promise<void>
  terminalKill(id: string): Promise<void>
  terminalClose(id: string): Promise<void>
  terminalBuffer(id: string): Promise<string>
  onTerminalData(callback: (payload: TerminalDataPayload) => void): () => void
  onTerminalExit(callback: (payload: TerminalExitPayload) => void): () => void

  acpStart(input: AcpStartInput): Promise<AcpStartResult>
  acpPrompt(tabId: string, text: string): Promise<{ stopReason?: string }>
  acpCancel(tabId: string): Promise<void>
  acpRespondPermission(tabId: string, requestId: string, optionId: string | null): Promise<void>
  acpSetMode(tabId: string, modeId: string): Promise<void>
  acpClose(tabId: string): Promise<void>
  acpList(): Promise<string[]>
  onAcpEvent(callback: (event: AcpEvent) => void): () => void
}
