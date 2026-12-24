import type { AnalysisFeedbackEvent, AnalysisRule } from '../shared/types'
import { runClaudeHeadless } from './sessionAnalysis'

const RULE_SCHEMA = {
  type: 'object',
  properties: {
    rules: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          sourceCount: { type: 'integer' }
        },
        required: ['text'],
        additionalProperties: false
      }
    }
  },
  required: ['rules'],
  additionalProperties: false
}

function feedbackLine(event: AnalysisFeedbackEvent): string {
  const title = event.taskTitle.replace(/\s+/g, ' ').trim().slice(0, 100)
  const desc = (event.description ?? '').replace(/\s+/g, ' ').trim().slice(0, 160)
  if (event.type === 'delete') {
    return `删除｜${title}${desc ? `｜${desc}` : ''}｜状态:${event.statusId ?? '未知'}`
  }
  return `修改${event.field ?? ''}｜${title}｜${(event.before ?? '').slice(0, 160)} → ${(event.after ?? '').slice(0, 160)}`
}

export async function consolidateAnalysisRules(input: {
  existingRules: AnalysisRule[]
  events: AnalysisFeedbackEvent[]
}): Promise<{ ok: true; rules: Array<{ text: string; sourceCount: number }> } | { ok: false; error: string }> {
  const enabledRules = input.existingRules.filter((rule) => rule.enabled && rule.text.trim())
  if (enabledRules.length === 0 && input.events.length === 0) return { ok: true, rules: [] }
  const prompt = `你是任务分析偏好整理助手。根据已有规则和用户的反馈事件，维护一份简洁的会话分析偏好规则列表。

反馈事件来源：
- 删除：用户删除了会话自动提取的任务，说明这类任务不应被单独提取。
- 修改 title/description/status：用户改写了模型提取结果，说明希望按用户修改后的粒度、命名、描述风格和状态判断输出。

要求：
1. 将已有规则与全部新反馈事件合并、去重、归纳为最多 20 条规则；已有仍然有效的规则要保留。
2. 每条规则是一句可执行的中文指令，不超过 120 字，不要点名具体会话或文件。
3. sourceCount 表示该规则大致关联的反馈事件数量。
4. 只输出 JSON Schema 指定结构，不要输出解释。

已有规则：
${enabledRules.length > 0 ? enabledRules.map((rule) => `- ${rule.text}`).join('\n') : '（无）'}

全部反馈事件（共 ${input.events.length} 条）：
${input.events.map(feedbackLine).join('\n')}`

  const result = await runClaudeHeadless(prompt, RULE_SCHEMA)
  if (result.code !== 0) {
    return { ok: false, error: result.stderr.trim().slice(-400) || `claude 退出码 ${result.code}` }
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
  let raw = envelope?.structured_output
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw)
    } catch {
      raw = null
    }
  }
  if (!raw && typeof envelope?.result === 'string') {
    const text = envelope.result.trim()
    const start = text.indexOf('{')
    const end = text.lastIndexOf('}')
    if (start >= 0 && end > start) {
      try {
        raw = JSON.parse(text.slice(start, end + 1))
      } catch {
        raw = null
      }
    }
  }
  if (!raw || !Array.isArray(raw.rules)) return { ok: false, error: '规则输出不符合结构' }
  const rules: Array<{ text: string; sourceCount: number }> = []
  const seen = new Set<string>()
  for (const item of raw.rules) {
    if (!item || typeof item !== 'object') continue
    const text = typeof item.text === 'string' ? item.text.trim().slice(0, 240) : ''
    if (!text || seen.has(text)) continue
    seen.add(text)
    rules.push({
      text,
      sourceCount:
        typeof item.sourceCount === 'number' && Number.isFinite(item.sourceCount)
          ? Math.max(0, Math.floor(item.sourceCount))
          : 0
    })
    if (rules.length >= 20) break
  }
  return { ok: true, rules }
}
