import { spawn } from 'node:child_process'
import { createReadStream } from 'node:fs'
import { tmpdir } from 'node:os'
import readline from 'node:readline'
import type {
  AnalysisFeedbackEvent,
  AnalysisRule,
  SessionAnalysisSuggestedTask,
  SessionAnalysisTaskResult,
  SessionAnalysisTaskStatus
} from '../shared/types'
import type { ParsedClaudeSession } from './claude'
import { resolveShellTools } from './env'

export interface SessionAnalysisOutput {
  summary: string
  outcome: 'completed' | 'partial' | 'blocked' | 'unknown'
  task: SessionAnalysisSuggestedTask
  workItems: SessionAnalysisTaskResult[]
}

const ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    outcome: { type: 'string', enum: ['completed', 'partial', 'blocked', 'unknown'] },
    task: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        description: { type: 'string' },
        status: { type: 'string', enum: ['completed', 'in_progress', 'not_started', 'blocked'] }
      },
      required: ['title', 'description', 'status'],
      additionalProperties: false
    },
    workItems: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          description: { type: 'string' },
          status: { type: 'string', enum: ['completed', 'in_progress', 'not_started', 'blocked'] },
          evidence: { type: 'string' }
        },
        required: ['title', 'description', 'status'],
        additionalProperties: false
      }
    }
  },
  required: ['summary', 'outcome', 'task', 'workItems'],
  additionalProperties: false
}

const ANALYSIS_PROMPT = `你是资深研发工作分析助手。下面给出一个 Claude Code 会话的摘录。请分析该会话"做了什么"，并把整个会话收敛为一个任务和若干工作项。

要求：
1. 只依据摘录内容，不臆造未出现的需求或结果。
2. summary 用 1~3 句中文概括会话做了什么、产出与结果。
3. task 用来说明整个会话对应的任务（每个会话只生成一个任务，不要拆成多个任务）：
   - title：简短明确，不超过 40 个字；
   - description：1~2 句说明任务内容以及结果/当前状态；
   - status：completed（会话中有明确完成迹象或产出）、in_progress（已经开始但未完成）、not_started（提出但未开始）、blocked（被阻塞或等待他人/用户确认）。
4. workItems 提取该会话实际推进的主要工作项，只作为任务描述中的明细，不会单独创建任务，通常 0~8 项：
   - 每个工作项是一条相对独立、可追踪的工作内容，不要把同一个任务的多个步骤拆碎；
   - title 简短明确，不超过 40 个字；description 1~2 句说明内容及结果；status 取值同上；
   - 即使会话只是问答或排查，也按"回答/排查了什么问题"提取为工作项；只有一个工作项时可只写 task 并返回空数组。
5. outcome：completed（会话目标基本完成）、partial（部分完成）、blocked（被阻塞）、unknown（无法判断）。
6. 只输出符合给定 JSON Schema 的内容，不要输出额外解释。`

function summarizeTool(name: string, input: any): string {
  const value = input && typeof input === 'object' ? input : {}
  switch (name) {
    case 'Bash':
      return String(value.command ?? '').replace(/\s+/g, ' ').slice(0, 220)
    case 'Edit':
    case 'Write':
    case 'MultiEdit':
    case 'NotebookEdit':
      return String(value.file_path ?? value.notebook_path ?? value.path ?? '').slice(0, 180)
    case 'Read':
      return String(value.file_path ?? value.path ?? '').slice(0, 180)
    case 'Glob':
    case 'Grep':
      return `${String(value.pattern ?? '')} ${String(value.path ?? '')}`.trim().slice(0, 180)
    case 'TaskCreate':
      return String(value.subject ?? '').slice(0, 160)
    case 'TaskUpdate':
      return `#${String(value.taskId ?? '')} → ${String(value.status ?? '')}${
        value.subject ? ` (${String(value.subject).slice(0, 100)})` : ''
      }`
    case 'TodoWrite': {
      const todos = Array.isArray(value.todos) ? value.todos : []
      return todos
        .slice(0, 8)
        .map((todo: any) => `${String(todo?.status ?? '')}:${String(todo?.content ?? '').slice(0, 50)}`)
        .join(' | ')
        .slice(0, 220)
    }
    default: {
      try {
        return JSON.stringify(value).slice(0, 160)
      } catch {
        return ''
      }
    }
  }
}

function userText(message: any): string {
  const content = message?.content
  if (typeof content === 'string') return content.trim()
  if (!Array.isArray(content)) return ''
  if (content.some((block: any) => block?.type === 'tool_result')) return ''
  return content
    .filter((block: any) => block?.type === 'text' && typeof block.text === 'string')
    .map((block: any) => block.text)
    .join('\n')
    .trim()
}

export async function buildSessionDigest(session: ParsedClaudeSession): Promise<string> {
  const maxHead = 36_000
  const maxTail = 26_000
  const head: string[] = []
  let headLen = 0
  const tail: string[] = []
  let tailLen = 0
  let dropped = 0

  const pushEntry = (entry: string) => {
    if (!entry) return
    if (headLen < maxHead) {
      head.push(entry)
      headLen += entry.length + 1
      return
    }
    tail.push(entry)
    tailLen += entry.length + 1
    while (tailLen > maxTail && tail.length > 1) {
      const removed = tail.shift()
      tailLen -= (removed?.length ?? 0) + 1
      dropped++
    }
  }

  const reader = readline.createInterface({
    input: createReadStream(session.filePath, { encoding: 'utf8' }),
    crlfDelay: Infinity
  })
  for await (const line of reader) {
    if (!line.trim() || line.includes('"type":"attachment"')) continue
    let entry: any
    try {
      entry = JSON.parse(line)
    } catch {
      continue
    }
    const message = entry?.message
    if (!message || typeof message !== 'object') continue
    if (message.role === 'user') {
      if (entry.type === 'user' && !entry.isMeta) {
        const text = userText(message)
          .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '')
          .trim()
        if (text && !text.startsWith('<')) {
          pushEntry(`【用户】${text.slice(0, 1500)}`)
        }
      }
    } else if (message.role === 'assistant' && Array.isArray(message.content)) {
      for (const block of message.content) {
        if (!block || typeof block !== 'object') continue
        if (block.type === 'text' && typeof block.text === 'string') {
          const text = block.text.trim()
          if (text) pushEntry(`【助手】${text.slice(0, 1000)}`)
        } else if (block.type === 'tool_use' && typeof block.name === 'string') {
          pushEntry(`【工具:${block.name}】${summarizeTool(block.name, block.input)}`)
        }
      }
    }
  }

  const headerLines = [
    `会话标题：${session.title}`,
    `工作目录：${session.cwd || '—'}`,
    `时间范围：${session.startedAt || '—'} ~ ${session.updatedAt || '—'}`,
    session.branches.length > 0 ? `涉及分支：${session.branches.join(', ')}` : '',
    session.commits.length > 0
      ? `会话内提交：${session.commits
          .slice(-12)
          .map((commit) => `${commit.hash} [${commit.branch}] ${commit.subject}`)
          .join(' | ')}`
      : '',
    session.changedFiles.length > 0
      ? `改动文件（前 30 个）：${session.changedFiles
          .slice(0, 30)
          .map((file) => file.path)
          .join(', ')}`
      : ''
  ].filter(Boolean)

  return [
    headerLines.join('\n'),
    '--- 会话记录摘录 ---',
    head.join('\n'),
    dropped > 0 ? `…（中间省略约 ${dropped} 条记录）…` : '',
    tail.join('\n')
  ]
    .filter(Boolean)
    .join('\n')
}

function normalizeAnalysis(raw: any): SessionAnalysisOutput | null {
  if (!raw || typeof raw !== 'object') return null
  const summary = typeof raw.summary === 'string' ? raw.summary.trim() : ''
  const outcome = ['completed', 'partial', 'blocked', 'unknown'].includes(raw.outcome)
    ? raw.outcome
    : 'unknown'
  const validStatuses: SessionAnalysisTaskStatus[] = ['completed', 'in_progress', 'not_started', 'blocked']
  const parseItem = (item: any): SessionAnalysisTaskResult | null => {
    if (!item || typeof item !== 'object') return null
    const title = typeof item.title === 'string' ? item.title.trim() : ''
    if (!title) return null
    return {
      title,
      description: typeof item.description === 'string' ? item.description.trim() : '',
      status: validStatuses.includes(item.status) ? item.status : 'not_started',
      evidence: typeof item.evidence === 'string' ? item.evidence.trim() : undefined
    }
  }

  let task: SessionAnalysisSuggestedTask | null = null
  const rawTask = raw.task && typeof raw.task === 'object' ? raw.task : null
  if (rawTask) {
    const item = parseItem(rawTask)
    if (item) {
      task = { title: item.title, description: item.description, status: item.status }
    }
  }
  const workItems: SessionAnalysisTaskResult[] = []
  if (Array.isArray(raw.workItems)) {
    for (const rawItem of raw.workItems) {
      const item = parseItem(rawItem)
      if (!item) continue
      workItems.push(item)
      if (workItems.length >= 8) break
    }
  }
  // 兼容旧版 tasks[] 输出：第一条作为会话任务，其余转为工作项
  if (!task && Array.isArray(raw.tasks)) {
    for (const rawItem of raw.tasks) {
      const item = parseItem(rawItem)
      if (!item) continue
      if (!task) {
        task = { title: item.title, description: item.description, status: item.status }
      } else if (workItems.length < 8) {
        workItems.push(item)
      }
    }
  }
  if (!summary && !task) return null
  if (!task) {
    task = {
      title: summary.slice(0, 40) || '会话任务',
      description: summary,
      status: 'not_started'
    }
  }
  return { summary, outcome, task, workItems }
}

export function runClaudeHeadless(
  prompt: string,
  schema: unknown = ANALYSIS_SCHEMA
): Promise<{ stdout: string; stderr: string; code: number | null }> {
  return new Promise(async (resolve) => {
    const tools = await resolveShellTools()
    const child = spawn(
      tools.claudePath,
      [
        '-p',
        '--output-format',
        'json',
        '--no-session-persistence',
        '--tools',
        '',
        '--json-schema',
        JSON.stringify(schema)
      ],
      {
        cwd: tmpdir(),
        env: { ...process.env, PATH: [tools.PATH, process.env.PATH].filter(Boolean).join(':') },
        stdio: ['pipe', 'pipe', 'pipe']
      }
    )
    let stdout = ''
    let stderr = ''
    let settled = false
    const finish = (code: number | null, errorMessage?: string) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (errorMessage) stderr = `${stderr}\n${errorMessage}`
      resolve({ stdout, stderr, code })
    }
    const timer = setTimeout(() => {
      try {
        child.kill()
      } catch {
        // ignore
      }
      finish(-1, '分析超时')
    }, 180_000)
    child.stdout.on('data', (chunk) => {
      stdout += String(chunk)
    })
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk)
    })
    child.on('error', (error) => finish(-1, error.message))
    child.on('close', (code) => finish(code))
    child.stdin.write(prompt)
    child.stdin.end()
  })
}

export function buildFeedbackPrompt(rules: AnalysisRule[], events: AnalysisFeedbackEvent[]): string {
  const enabled = rules.filter((rule) => rule.enabled && rule.text.trim())
  const recent = events.slice(-8)
  if (enabled.length === 0 && recent.length === 0) return ''
  const lines: string[] = [
    '## 用户偏好（根据用户删除/修改自动提取任务的历史反馈生成，优先级高于上面的通用规则）'
  ]
  if (enabled.length > 0) {
    lines.push('规则：')
    for (const rule of enabled) lines.push(`- ${rule.text.trim()}`)
  }
  if (recent.length > 0) {
    lines.push('最近反馈示例：')
    for (const event of recent) {
      const title = event.taskTitle.slice(0, 80)
      const desc = (event.description ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
      if (event.type === 'delete') {
        lines.push(`- 用户删除了自动任务「${title}」${desc ? `：${desc}` : ''}`)
      } else if (event.field) {
        lines.push(
          `- 用户修改了自动任务「${title}」的 ${event.field}：${(event.before ?? '').slice(0, 120)} → ${(event.after ?? '').slice(0, 120)}`
        )
      }
    }
  }
  lines.push('请遵循以上偏好：降低被删除同类任务的提取倾向，按用户修改后的粒度、命名、描述和状态判断输出。只有会话确有明确独立交付时才提取，不要机械按关键词过滤。')
  return lines.join('\n')
}

export async function analyzeSession(
  session: ParsedClaudeSession,
  feedback?: { rules: AnalysisRule[]; events: AnalysisFeedbackEvent[] }
): Promise<{ ok: true; output: SessionAnalysisOutput } | { ok: false; error: string }> {
  try {
    const digest = await buildSessionDigest(session)
    const preference = feedback ? buildFeedbackPrompt(feedback.rules, feedback.events) : ''
    const prompt = `${ANALYSIS_PROMPT}${preference ? `\n\n${preference}` : ''}\n\n${digest}`
    const result = await runClaudeHeadless(prompt)
    if (result.code !== 0) {
      const detail = result.stderr.trim().slice(-400)
      return { ok: false, error: detail || `claude 退出码 ${result.code}` }
    }
    let envelope: any
    try {
      envelope = JSON.parse(result.stdout)
    } catch {
      return { ok: false, error: '无法解析 claude 输出 JSON' }
    }
    if (envelope?.is_error) {
      return { ok: false, error: String(envelope?.result ?? 'claude 返回错误').slice(0, 400) }
    }
    let rawOutput = envelope?.structured_output
    if (typeof rawOutput === 'string') {
      try {
        rawOutput = JSON.parse(rawOutput)
      } catch {
        rawOutput = null
      }
    }
    if (!rawOutput && typeof envelope?.result === 'string') {
      const text = envelope.result.trim()
      const start = text.indexOf('{')
      const end = text.lastIndexOf('}')
      if (start >= 0 && end > start) {
        try {
          rawOutput = JSON.parse(text.slice(start, end + 1))
        } catch {
          rawOutput = null
        }
      }
    }
    const normalized = normalizeAnalysis(rawOutput)
    if (!normalized) return { ok: false, error: '模型输出不符合任务分析结构' }
    return { ok: true, output: normalized }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}
