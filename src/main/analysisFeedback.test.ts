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

  it('createTask 关联已有会话时写入会话信息并沿用会话项目', () => {
    const store = new Store('/tmp/setaria-create-link-test.json')
    store.projects = [{ id: 'p-demo', name: 'Demo', repoPaths: ['/tmp/demo-repo'], createdAt: new Date().toISOString() }]
    const source = new LocalTaskSource(store)
    const task = source.createTask(
      { title: '继续排查问题' },
      {
        id: '22222222-2222-4222-8222-222222222222',
        title: '历史排查会话',
        cwd: '/tmp/demo-repo',
        projectId: 'p-demo'
      }
    )
    expect(task.sessionId).toBe('22222222-2222-4222-8222-222222222222')
    expect(task.sessionTitle).toBe('历史排查会话')
    expect(task.sessionCwd).toBe('/tmp/demo-repo')
    expect(task.origin).toBe('manual')
    expect(task.projectId).toBe('p-demo')
  })

  it('未关联会话的任务可在更新时补充关联，已关联后可重新关联', () => {
    const store = new Store('/tmp/setaria-update-link-test.json')
    store.projects = [{ id: 'p-demo', name: 'Demo', repoPaths: ['/tmp/demo-repo'], createdAt: new Date().toISOString() }]
    const source = new LocalTaskSource(store)
    const task = source.createTask({ title: '后续补充关联' })
    const linked = {
      id: '33333333-3333-4333-8333-333333333333',
      title: '历史会话',
      cwd: '/tmp/demo-repo',
      projectId: 'p-demo'
    }
    source.updateTask(task.id, { sessionId: linked.id }, linked)
    expect(task.sessionId).toBe(linked.id)
    expect(task.sessionTitle).toBe('历史会话')
    expect(task.sessionCwd).toBe('/tmp/demo-repo')
    expect(task.projectId).toBe('p-demo')
    expect(task.activity.some((item) => item.text.includes('关联会话：历史会话'))).toBe(true)
    source.updateTask(
      task.id,
      { sessionId: '44444444-4444-4444-8444-444444444444' },
      { ...linked, id: '44444444-4444-4444-8444-444444444444', title: '另一个会话' }
    )
    expect(task.sessionId).toBe('44444444-4444-4444-8444-444444444444')
    expect(task.sessionTitle).toBe('另一个会话')
    expect(task.activity.some((item) => item.text.includes('更换关联会话：历史会话 → 另一个会话'))).toBe(true)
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
