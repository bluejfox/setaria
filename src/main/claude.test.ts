import { describe, expect, it } from 'vitest'
import { parseClaudeSession } from './claude'

const jsonl = (entries: unknown[]): string => entries.map((entry) => JSON.stringify(entry)).join('\n')

const base = {
  sessionId: 'sess-1',
  cwd: '/repo/app',
  gitBranch: 'feature/x',
  timestamp: '2026-12-01T10:00:00.000Z'
}

describe('parseClaudeSession', () => {
  it('提取会话信息与 TaskCreate/TaskUpdate 任务状态', () => {
    const raw = jsonl([
      { type: 'ai-title', aiTitle: '修复登录问题', sessionId: 'sess-1' },
      { ...base, type: 'user', timestamp: '2026-12-01T10:00:01.000Z', message: { role: 'user', content: '<local-command-caveat>ignored</local-command-caveat>' } },
      { ...base, type: 'user', timestamp: '2026-12-01T10:00:02.000Z', message: { role: 'user', content: '请修复登录 bug，并补测试' } },
      {
        ...base,
        type: 'assistant',
        timestamp: '2026-12-01T10:00:03.000Z',
        message: {
          role: 'assistant',
          model: 'claude-sonnet-5-5',
          content: [
            {
              type: 'tool_use',
              id: 'call_a',
              name: 'TaskCreate',
              input: { subject: '定位登录失败原因', description: '检查鉴权链路', activeForm: '定位中' }
            }
          ]
        }
      },
      {
        ...base,
        type: 'user',
        timestamp: '2026-12-01T10:00:04.000Z',
        message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'call_a', content: 'Task #1 created successfully: 定位登录失败原因' }] }
      },
      {
        ...base,
        type: 'assistant',
        timestamp: '2026-12-01T10:00:05.000Z',
        message: {
          role: 'assistant',
          content: [
            { type: 'tool_use', id: 'call_b', name: 'TaskCreate', input: { subject: '补回归测试', description: '' } }
          ]
        }
      },
      {
        ...base,
        type: 'user',
        timestamp: '2026-12-01T10:00:06.000Z',
        message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'call_b', content: [{ type: 'text', text: 'Task #2 created successfully: 补回归测试' }] }] }
      },
      {
        ...base,
        type: 'assistant',
        timestamp: '2026-12-01T10:00:07.000Z',
        message: { role: 'assistant', content: [{ type: 'tool_use', id: 'call_c', name: 'TaskUpdate', input: { taskId: '1', status: 'in_progress' } }] }
      },
      {
        ...base,
        type: 'assistant',
        timestamp: '2026-12-01T10:00:08.000Z',
        message: { role: 'assistant', content: [{ type: 'tool_use', id: 'call_d', name: 'TaskUpdate', input: { taskId: '1', status: 'completed' } }] }
      }
    ])

    const session = parseClaudeSession(raw, '/tmp/sess-1.jsonl')
    expect(session.id).toBe('sess-1')
    expect(session.title).toBe('修复登录问题')
    expect(session.firstPrompt).toBe('请修复登录 bug，并补测试')
    expect(session.cwd).toBe('/repo/app')
    expect(session.gitBranch).toBe('feature/x')
    expect(session.model).toBe('claude-sonnet-5-5')
    expect(session.tasks).toHaveLength(2)
    expect(session.tasks[0]).toMatchObject({
      taskKey: '1',
      title: '定位登录失败原因',
      description: '检查鉴权链路',
      status: 'completed',
      createdAt: '2026-12-01T10:00:03.000Z',
      updatedAt: '2026-12-01T10:00:08.000Z'
    })
    expect(session.tasks[1]).toMatchObject({ taskKey: '2', title: '补回归测试', status: 'pending' })
  })

  it('没有 TaskCreate 时回退到 TodoWrite 快照', () => {
    const raw = jsonl([
      { ...base, type: 'user', message: { role: 'user', content: '处理待办' } },
      {
        ...base,
        type: 'assistant',
        timestamp: '2026-12-01T10:10:00.000Z',
        message: {
          role: 'assistant',
          content: [
            {
              type: 'tool_use',
              id: 'call_todo',
              name: 'TodoWrite',
              input: {
                todos: [
                  { content: '步骤一', status: 'completed' },
                  { content: '步骤二', status: 'in_progress' }
                ]
              }
            }
          ]
        }
      }
    ])
    const session = parseClaudeSession(raw, '/tmp/sess-2.jsonl')
    expect(session.tasks.map((task) => [task.taskKey, task.title, task.status])).toEqual([
      ['todo:1', '步骤一', 'completed'],
      ['todo:2', '步骤二', 'in_progress']
    ])
    expect(session.title).toBe('处理待办')
  })

  it('没收到 tool_result 的 TaskCreate 仍保留临时条目', () => {
    const raw = jsonl([
      { ...base, type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: 'call_x', name: 'TaskCreate', input: { subject: '未返回编号的任务' } }] } }
    ])
    const session = parseClaudeSession(raw, '/tmp/sess-3.jsonl')
    expect(session.tasks).toHaveLength(1)
    expect(session.tasks[0].taskKey).toBe('tmp:call_x')
    expect(session.tasks[0].status).toBe('pending')
  })
})
