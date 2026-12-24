import { describe, expect, it } from 'vitest'
import type { TaskItem } from '@shared/types'
import { buildTaskStartPrompt } from './taskPrompt'

const base: TaskItem = {
  id: 't1',
  number: 572,
  provider: 'local',
  projectId: 'p1',
  origin: 'manual',
  source: 'manual',
  sessionId: '',
  sessionTitle: '',
  sessionCwd: '',
  title: '测试任务',
  description: '1',
  statusId: 'todo',
  priority: 'P1',
  tags: ['测试'],
  dueDate: '2026-12-24',
  harnessStatus: 'unknown',
  order: 1,
  createdAt: '',
  updatedAt: '',
  comments: [{ id: 'c1', text: '补充说明：只验证会话启动链路。', createdAt: '2026-12-23T10:00:00.000Z' }],
  activity: []
}

describe('buildTaskStartPrompt', () => {
  it('包含任务字段、最近评论和短描述澄清约束', () => {
    const prompt = buildTaskStartPrompt(base, 'Demo App', '/tmp/demo')
    expect(prompt).toContain('#572 测试任务')
    expect(prompt).toContain('项目：Demo App')
    expect(prompt).toContain('优先级：P1')
    expect(prompt).toContain('截止日期：2026-12-24')
    expect(prompt).toContain('补充说明：只验证会话启动链路。')
    expect(prompt).toContain('不要扫描整个仓库或猜测需求')
  })
})
