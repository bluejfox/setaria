import { describe, expect, it } from 'vitest'
import { Store } from './store'
import { LocalTaskSource } from './taskSource'
import { buildFeedbackPrompt } from './sessionAnalysis'

describe('analysis feedback', () => {
  it('记录自动任务的修改并合并连续修改，删除时记录删除事件', () => {
    const store = new Store('/tmp/setaria-feedback-test.json')
    const source = new LocalTaskSource(store)
    const task = source.createTask({ title: '实现登录校验' })
    task.analysis = true
    task.origin = 'session'
    source.updateTask(task.id, { title: '实现登录表单校验' })
    source.updateTask(task.id, { title: '实现登录表单校验与提示' })
    const edits = store.analysisFeedback.events.filter((event) => event.type === 'edit')
    expect(edits).toHaveLength(1)
    expect(edits[0]).toMatchObject({
      field: 'title',
      before: '实现登录校验',
      after: '实现登录表单校验与提示'
    })
    source.deleteTask(task.id)
    const deletion = store.analysisFeedback.events.find((event) => event.type === 'delete')
    expect(deletion?.taskTitle).toBe('实现登录表单校验与提示')
    expect(store.analysisFeedback.revision).toBe(3)
  })

  it('linkSession 关联任务到指定会话', () => {
    const store = new Store('/tmp/setaria-link-test.json')
    const source = new LocalTaskSource(store)
    const task = source.createTask({ title: '测试任务' })
    source.linkSession(task.id, '11111111-1111-4111-8111-111111111111')
    expect(store.tasks.find((item) => item.id === task.id)?.sessionId).toBe(
      '11111111-1111-4111-8111-111111111111'
    )
  })

  it('提示词包含启用规则与最近反馈示例', () => {
    const prompt = buildFeedbackPrompt(
      [
        {
          id: 'r1',
          text: '不要将纯问答提取为任务',
          enabled: true,
          sourceCount: 1,
          createdAt: '',
          updatedAt: ''
        }
      ],
      [
        {
          id: 'f1',
          type: 'delete',
          taskId: 't1',
          taskTitle: '解释接口用途',
          description: '纯问答',
          at: ''
        }
      ]
    )
    expect(prompt).toContain('不要将纯问答提取为任务')
    expect(prompt).toContain('用户删除了自动任务「解释接口用途」')
  })
})
