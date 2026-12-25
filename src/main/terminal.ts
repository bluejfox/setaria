import * as pty from 'node-pty'
import { randomUUID } from 'node:crypto'
import { existsSync, statSync } from 'node:fs'
import { basename } from 'node:path'
import type { TerminalStartInput, TerminalTabInfo } from '../shared/types'
import { buildPtyEnv, resolveShellTools } from './env'

interface ManagedTerminal {
  info: TerminalTabInfo
  pty: pty.IPty
  buffer: string
}

const MAX_BUFFER = 400_000

export class TerminalManager {
  private items = new Map<string, ManagedTerminal>()

  constructor(
    private readonly emit: (channel: 'terminal:data' | 'terminal:exit', payload: unknown) => void,
    private readonly onExit?: (info: TerminalTabInfo) => void
  ) {}

  list(): TerminalTabInfo[] {
    return [...this.items.values()].map((item) => ({ ...item.info }))
  }

  async start(input: TerminalStartInput): Promise<TerminalTabInfo> {
    const cwd = input.cwd
    if (!cwd || !existsSync(cwd) || !statSync(cwd).isDirectory()) {
      throw new Error('工作目录不存在')
    }
    const tools = await resolveShellTools()
    const newSessionId = !input.resumeSessionId && input.taskId ? randomUUID() : undefined
    const args = input.resumeSessionId
      ? ['--resume', input.resumeSessionId]
      : newSessionId
        ? ['--session-id', newSessionId, ...(input.initialPrompt ? [input.initialPrompt] : [])]
        : input.initialPrompt
          ? [input.initialPrompt]
          : []
    const projectName = basename(cwd) || cwd
    const title =
      input.title || (input.resumeSessionId ? `Claude Code · 续跑 ${projectName}` : `Claude Code · ${projectName}`)
    const id = `term-${randomUUID().slice(0, 8)}`
    const proc = pty.spawn(tools.claudePath, args, {
      name: 'xterm-256color',
      cols: 120,
      rows: 32,
      cwd,
      env: buildPtyEnv(tools)
    })
    const info: TerminalTabInfo = {
      id,
      title,
      cwd,
      resumeSessionId: input.resumeSessionId,
      sessionId: input.resumeSessionId ?? newSessionId,
      status: 'running',
      startedAt: new Date().toISOString(),
      projectId: input.projectId ?? null
    }
    const item: ManagedTerminal = { info, pty: proc, buffer: '' }
    this.items.set(id, item)

    proc.onData((data) => {
      item.buffer += data
      if (item.buffer.length > MAX_BUFFER) item.buffer = item.buffer.slice(-Math.floor(MAX_BUFFER * 0.75))
      this.emit('terminal:data', { id, data })
    })
    proc.onExit(({ exitCode }) => {
      info.status = 'exited'
      info.exitCode = exitCode
      this.emit('terminal:exit', { id, exitCode })
      this.onExit?.({ ...info })
    })

    return { ...info }
  }

  update(id: string, patch: { title?: string; pinned?: boolean }): TerminalTabInfo | null {
    const item = this.items.get(id)
    if (!item) return null
    if (patch.title !== undefined) item.info.title = patch.title
    if (patch.pinned !== undefined) item.info.pinned = patch.pinned
    return { ...item.info }
  }

  write(id: string, data: string): void {
    const item = this.items.get(id)
    if (item && item.info.status === 'running') item.pty.write(data)
  }

  resize(id: string, cols: number, rows: number): void {
    if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 1 || rows < 1) return
    const item = this.items.get(id)
    if (item && item.info.status === 'running') item.pty.resize(cols, rows)
  }

  kill(id: string): void {
    const item = this.items.get(id)
    if (item && item.info.status === 'running') item.pty.kill()
  }

  close(id: string): void {
    const item = this.items.get(id)
    if (!item) return
    if (item.info.status === 'running') {
      try {
        item.pty.kill()
      } catch {
        // 进程可能已退出
      }
    }
    this.items.delete(id)
  }

  buffer(id: string): string {
    return this.items.get(id)?.buffer ?? ''
  }

  closeAll(): void {
    for (const id of [...this.items.keys()]) this.close(id)
  }
}
