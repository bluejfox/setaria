import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename } from 'node:path'
import { Readable, Writable } from 'node:stream'
import * as acp from '@agentclientprotocol/sdk'
import type {
  AcpEvent,
  AcpModeInfo,
  AcpPermissionOption,
  AcpPlanEntry,
  AcpStartInput,
  AcpStartResult,
  AcpToolCallInfo
} from '../shared/types'
import { resolveShellTools } from './env'

const nodeRequire = createRequire(__filename)

type PendingPermission = {
  resolve: (optionId: string | null) => void
}

interface AcpSession {
  tabId: string
  sessionId: string
  child: ChildProcessWithoutNullStreams
  connection: acp.ClientConnection | null
  pendingPermissions: Map<string, PendingPermission>
  closed: boolean
}

function mapToolCall(input: any): AcpToolCallInfo {
  return {
    toolCallId: String(input?.toolCallId ?? ''),
    title: typeof input?.title === 'string' ? input.title : undefined,
    kind: typeof input?.kind === 'string' ? input.kind : undefined,
    status: typeof input?.status === 'string' ? input.status : undefined
  }
}

export class AcpManager {
  private sessions = new Map<string, AcpSession>()

  constructor(private readonly emit: (event: AcpEvent) => void) {}

  async start(input: AcpStartInput): Promise<AcpStartResult> {
    const cwd = input.cwd
    if (!cwd || !existsSync(cwd) || !statSync(cwd).isDirectory()) throw new Error('工作目录不存在')
    const tools = await resolveShellTools()
    const adapterPath = nodeRequire.resolve('claude-agent-acp/dist/index.js')
    const child = spawn(tools.nodePath, [adapterPath], {
      cwd,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, PATH: [tools.PATH, process.env.PATH].filter(Boolean).join(':') }
    }) as ChildProcessWithoutNullStreams

    const session: AcpSession = {
      tabId: input.tabId,
      sessionId: input.sessionId ?? '',
      child,
      connection: null,
      pendingPermissions: new Map(),
      closed: false
    }
    this.sessions.set(input.tabId, session)

    let stderrTail = ''
    child.stderr.on('data', (chunk) => {
      stderrTail = (stderrTail + String(chunk)).slice(-2000)
    })
    child.on('exit', (code) => {
      session.closed = true
      for (const pending of session.pendingPermissions.values()) pending.resolve(null)
      session.pendingPermissions.clear()
      if (this.sessions.get(input.tabId) === session) {
        this.sessions.delete(input.tabId)
        this.emit({ tabId: input.tabId, type: 'closed' })
      }
      if (code && code !== 0) console.warn(`[acp] adapter exited code=${code}: ${stderrTail}`)
    })

    const app = acp.client({ name: 'setaria-harness' })
    app.onNotification(acp.methods.client.session.update, (ctx) => {
      if (session.closed) return
      this.handleUpdate(session, ctx.params.update)
    })
    app.onRequest(acp.methods.client.session.requestPermission, async (ctx) => {
      const requestId = randomUUID()
      const options: AcpPermissionOption[] = (ctx.params.options ?? []).map((option) => ({
        optionId: String(option.optionId),
        name: String(option.name ?? option.optionId),
        kind: typeof option.kind === 'string' ? option.kind : undefined
      }))
      this.emit({
        tabId: input.tabId,
        type: 'permission_request',
        requestId,
        toolCall: ctx.params.toolCall ? mapToolCall(ctx.params.toolCall) : undefined,
        options
      })
      const optionId = await new Promise<string | null>((resolve) => {
        session.pendingPermissions.set(requestId, { resolve })
      })
      this.emit({ tabId: input.tabId, type: 'permission_resolved', requestId })
      return optionId
        ? { outcome: { outcome: 'selected', optionId } }
        : { outcome: { outcome: 'cancelled' } }
    })

    try {
      const stream = acp.ndJsonStream(
        Writable.toWeb(child.stdin) as unknown as WritableStream<Uint8Array>,
        Readable.toWeb(child.stdout) as unknown as ReadableStream<Uint8Array>
      )
      const connection = app.connect(stream)
      session.connection = connection
      const ctx = connection.agent

      const init = (await ctx.request(acp.methods.agent.initialize, {
        protocolVersion: acp.PROTOCOL_VERSION,
        clientCapabilities: {
          fs: { readTextFile: false, writeTextFile: false },
          terminal: false
        } as any,
        clientInfo: { name: 'Setaria Harness', version: '0.1.0' } as any
      })) as any

      let sessionId = input.sessionId ?? ''
      let modes: AcpStartResult['modes']

      if (sessionId) {
        if (!init.agentCapabilities?.loadSession) throw new Error('当前 ACP adapter 不支持加载历史会话')
        const loaded = await ctx.request(acp.methods.agent.session.load, {
          sessionId,
          cwd,
          mcpServers: []
        })
        modes = normalizeModes((loaded as any)?.modes)
      } else {
        const created = await ctx.request(acp.methods.agent.session.new, { cwd, mcpServers: [] })
        sessionId = created.sessionId
        modes = normalizeModes((created as any).modes)
      }

      session.sessionId = sessionId
      const title = input.title || (input.sessionId ? `Claude Code · 续跑 ${basename(cwd)}` : `Claude Code · ${basename(cwd)}`)
      return { tabId: input.tabId, sessionId, title, modes }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.emit({ tabId: input.tabId, type: 'error', message })
      this.close(input.tabId)
      throw new Error(`ACP 启动失败：${message}`)
    }
  }

  private handleUpdate(session: AcpSession, update: any): void {
    const tabId = session.tabId
    switch (update?.sessionUpdate) {
      case 'user_message_chunk': {
        const text = contentText(update.content)
        if (text) this.emit({ tabId, type: 'user_chunk', messageId: update.messageId, text })
        break
      }
      case 'agent_message_chunk': {
        const text = contentText(update.content)
        if (text) this.emit({ tabId, type: 'message_chunk', messageId: update.messageId, text })
        break
      }
      case 'plan': {
        const entries: AcpPlanEntry[] = (Array.isArray(update.entries) ? update.entries : []).map((entry: any) => ({
          content: String(entry?.content ?? ''),
          status: String(entry?.status ?? 'pending'),
          priority: typeof entry?.priority === 'string' ? entry.priority : undefined
        }))
        this.emit({ tabId, type: 'plan', entries })
        break
      }
      case 'tool_call':
        this.emit({ tabId, type: 'tool_call', toolCall: mapToolCall(update) })
        break
      case 'tool_call_update':
        this.emit({ tabId, type: 'tool_call_update', toolCall: mapToolCall(update) })
        break
      case 'current_mode_update':
        if (typeof update.currentModeId === 'string') {
          this.emit({ tabId, type: 'mode_changed', modeId: update.currentModeId })
        }
        break
      default:
        break
    }
  }

  async prompt(tabId: string, text: string): Promise<{ stopReason?: string }> {
    const session = this.sessions.get(tabId)
    if (!session?.connection) throw new Error('会话不存在')
    try {
      const response = await session.connection.agent.request(acp.methods.agent.session.prompt, {
        sessionId: session.sessionId,
        prompt: [{ type: 'text', text }]
      })
      this.emit({ tabId, type: 'prompt_done', stopReason: response.stopReason })
      return { stopReason: response.stopReason }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.emit({ tabId, type: 'error', message })
      throw error
    }
  }

  async cancel(tabId: string): Promise<void> {
    const session = this.sessions.get(tabId)
    if (!session?.connection) return
    for (const pending of session.pendingPermissions.values()) pending.resolve(null)
    session.pendingPermissions.clear()
    await session.connection.agent.notify(acp.methods.agent.session.cancel, { sessionId: session.sessionId })
  }

  respondPermission(tabId: string, requestId: string, optionId: string | null): void {
    const session = this.sessions.get(tabId)
    const pending = session?.pendingPermissions.get(requestId)
    if (!session || !pending) return
    session.pendingPermissions.delete(requestId)
    pending.resolve(optionId)
  }

  async setMode(tabId: string, modeId: string): Promise<void> {
    const session = this.sessions.get(tabId)
    if (!session?.connection) throw new Error('会话不存在')
    await session.connection.agent.request(acp.methods.agent.session.setMode, {
      sessionId: session.sessionId,
      modeId
    })
    this.emit({ tabId, type: 'mode_changed', modeId })
  }

  close(tabId: string): void {
    const session = this.sessions.get(tabId)
    if (!session) return
    this.sessions.delete(tabId)
    session.closed = true
    for (const pending of session.pendingPermissions.values()) pending.resolve(null)
    session.pendingPermissions.clear()
    if (session.connection) {
      const request = session.sessionId
        ? session.connection.agent.request(acp.methods.agent.session.close, { sessionId: session.sessionId })
        : null
      void Promise.resolve(request)
        .catch(() => undefined)
        .finally(() => session.connection?.close())
    }
    try {
      session.child.kill()
    } catch {
      // 进程可能已退出
    }
  }

  listTabIds(): string[] {
    return [...this.sessions.keys()]
  }

  closeAll(): void {
    for (const tabId of [...this.sessions.keys()]) this.close(tabId)
  }
}

function contentText(content: any): string {
  if (!content) return ''
  if (typeof content === 'string') return content
  if (content.type === 'text' && typeof content.text === 'string') return content.text
  return ''
}

function normalizeModes(
  modes: any
): { currentModeId: string; availableModes: AcpModeInfo[] } | undefined {
  if (!modes || !Array.isArray(modes.availableModes)) return undefined
  return {
    currentModeId: String(modes.currentModeId ?? ''),
    availableModes: modes.availableModes.map((mode: any) => ({
      id: String(mode.id),
      name: String(mode.name ?? mode.id),
      description: typeof mode.description === 'string' ? mode.description : undefined
    }))
  }
}
