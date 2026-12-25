import { describe, expect, it } from 'vitest'
import { Store } from './store'
import { LocalTaskSource } from './taskSource'
import { applyTaskConvergence, buildConvergencePreview } from './taskConvergence'
import type { TaskItem } from '../shared/types'

function makeTask(overrides: Partial<TaskItem> & { id: string; number: number }): TaskItem {
  const now = '2026-12-25T00:00:00.000Z'
  return {
    provider: 'local',
    projectId: 'p-demo',
    origin: 'session',
    source: 'claude',
    sessionId: 's-demo',
    sessionTitle: '示例会话',
    sessionCwd: '/tmp/demo',
    title: `任务 ${overrides.number}`,
    description: `描述 ${overrides.number}`,
    statusId: 'unconfirmed',
    priority: null,
    tags: [],
    dueDate: null,
    harnessStatus: 'pending',
    order: 0,
    createdAt: now,
    updatedAt: now,
    analysis: true,
    comments: [],
    activity: [
      { id: `a-${overrides.number}`, type: 'created', text: '由会话分析提取', at: now, author: 'system' }
    ],
    ...overrides
  }
}

function makeStore(sessionId = 's-demo'): Store {
  const store = new Store('/tmp/setaria-convergence-test.json')
  store.projects = [{ id: 'p-demo', name: 'Demo', repoPaths: ['/tmp/demo'], createdAt: '2026-12-25T00:00:00.000Z' }]
  store.sessionAnalyses[sessionId] = {
    sessionId,
    fingerprint: '1',
    analyzedAt: '2026-12-25T00:00:00.000Z',
    summary: '完成示例会话的核心工作',
    outcome: 'completed',
    tasks: []
  }
  return store
}

describe('会话任务收敛', () => {
  it('纯自动任务收敛为一个任务并保留工作项描述，重复执行幂等', () => {
    const store = makeStore()
    store.tasks = [
      makeTask({ id: 't1', number: 1, title: '定位问题', description: '找到根因', sessionId: 's-demo' }),
      makeTask({ id: 't2', number: 2, title: '修复实现', description: '提交修复', sessionId: 's-demo' }),
      makeTask({ id: 't3', number: 3, title: '补充测试', description: '补充单测', sessionId: 's-demo' })
    ]
    const preview = buildConvergencePreview(store)
    expect(preview.tasksBefore).toBe(3)
    expect(preview.tasksAfter).toBe(1)
    expect(preview.tasksRemoved).toBe(2)
    expect(preview.sessions[0]).toMatchObject({
      targetTaskNumber: 3,
      mergedTaskNumbers: [1, 2],
      remainingTaskNumbers: [3]
    })

    applyTaskConvergence(store)
    expect(store.tasks).toHaveLength(1)
    const remaining = store.tasks[0]
    expect(remaining.number).toBe(3)
    expect(remaining.description).toContain('完成示例会话的核心工作')
    expect(remaining.description).toContain('包含工作项')
    expect(remaining.description).toContain('定位问题')
    expect(remaining.description).toContain('修复实现')
    expect(remaining.activity.some((item) => item.text.includes('自动收敛：合并任务 #1、#2'))).toBe(true)
    expect(store.analysisFeedback.events).toHaveLength(0)

    const second = applyTaskConvergence(store)
    expect(second.tasksRemoved).toBe(0)
    expect(store.tasks).toHaveLength(1)
  })

  it('手动任务作为收敛目标时保留用户内容并吸收自动任务', () => {
    const store = makeStore('s-manual')
    store.sessionAnalyses['s-manual'].summary = '会话总结'
    store.tasks = [
      makeTask({
        id: 'manual',
        number: 10,
        origin: 'manual',
        source: 'manual',
        analysis: false,
        sessionId: 's-manual',
        title: '手动任务标题',
        description: '用户写的描述',
        statusId: 'in_progress',
        priority: 'P1',
        tags: ['手动'],
        comments: [{ id: 'c1', text: '用户评论', createdAt: '2026-12-25T01:00:00.000Z' }],
        harnessStatus: 'unknown',
        updatedAt: '2026-12-25T01:00:00.000Z'
      }),
      makeTask({ id: 'auto1', number: 11, sessionId: 's-manual', title: '自动任务一', description: '自动描述一' }),
      makeTask({ id: 'auto2', number: 12, sessionId: 's-manual', title: '自动任务二', description: '自动描述二' })
    ]

    applyTaskConvergence(store)
    expect(store.tasks).toHaveLength(1)
    const task = store.tasks[0]
    expect(task.id).toBe('manual')
    expect(task.title).toBe('手动任务标题')
    expect(task.statusId).toBe('in_progress')
    expect(task.priority).toBe('P1')
    expect(task.tags).toEqual(['手动'])
    expect(task.comments).toHaveLength(1)
    expect(task.description).toContain('用户写的描述')
    expect(task.description).toContain('会话总结')
    expect(task.description).toContain('自动任务一')
    expect(task.origin).toBe('manual')
  })

  it('用户修改过的多个任务保留，只合并未修改的自动任务', () => {
    const store = makeStore('s-multi')
    store.tasks = [
      makeTask({
        id: 'manual',
        number: 20,
        origin: 'manual',
        source: 'manual',
        analysis: false,
        sessionId: 's-multi',
        statusId: 'todo',
        updatedAt: '2026-12-24T00:00:00.000Z'
      }),
      makeTask({
        id: 'touched',
        number: 21,
        sessionId: 's-multi',
        statusId: 'done',
        title: '用户确认的自动任务',
        updatedAt: '2026-12-25T02:00:00.000Z'
      }),
      makeTask({ id: 'auto1', number: 22, sessionId: 's-multi' }),
      makeTask({ id: 'auto2', number: 23, sessionId: 's-multi' })
    ]

    const preview = buildConvergencePreview(store)
    expect(preview.sessions[0].targetTaskNumber).toBe(21)
    expect(preview.sessions[0].preservedTaskNumbers).toEqual([20])
    expect(preview.sessions[0].mergedTaskNumbers).toEqual([22, 23])
    expect(preview.sessions[0].remainingTaskNumbers).toEqual([20, 21])

    applyTaskConvergence(store)
    expect(store.tasks.map((task) => task.id).sort()).toEqual(['manual', 'touched'])
    expect(store.tasks.find((task) => task.id === 'touched')?.description).toContain('包含工作项')
  })

  it('钉钉消息保存会话收敛为任务 #804 且保留用户状态和评论', () => {
    const store = makeStore('0ec306d6')
    store.sessionAnalyses['0ec306d6'].summary = '钉钉通道消息经 Hermes 插件保存到 msa008 的整体链路。'
    store.tasks = [
      makeTask({
        id: 'task-804',
        number: 804,
        sessionId: '0ec306d6',
        title: '钉钉消息保存',
        description: '检索相关会话并定位落库链路。',
        statusId: 'done',
        titleOverridden: true,
        comments: [{ id: 'c-804', text: '已于12/25 上午部署到生产环境', createdAt: '2026-12-25T05:22:32.618Z' }],
        updatedAt: '2026-12-25T05:22:38.814Z'
      }),
      ...[927, 928, 929, 930, 931].map((number) =>
        makeTask({
          id: `task-${number}`,
          number,
          sessionId: '0ec306d6',
          title: `自动工作项 ${number}`
        })
      )
    ]

    const preview = buildConvergencePreview(store)
    expect(preview.sessions).toHaveLength(1)
    expect(preview.sessions[0]).toMatchObject({
      targetTaskNumber: 804,
      mergedTaskNumbers: [927, 928, 929, 930, 931],
      remainingTaskNumbers: [804]
    })

    applyTaskConvergence(store)
    expect(store.tasks).toHaveLength(1)
    const task = store.tasks[0]
    expect(task.number).toBe(804)
    expect(task.title).toBe('钉钉消息保存')
    expect(task.statusId).toBe('done')
    expect(task.comments[0].text).toBe('已于12/25 上午部署到生产环境')
    expect(task.description).toContain('钉钉通道消息经 Hermes 插件保存到 msa008')
    expect(task.description).toContain('自动工作项 927')
  })

  it('重新分析更新同一目标任务，不创建新任务且不覆盖用户描述', () => {
    const store = makeStore('s-apply')
    const source = new LocalTaskSource(store)
    const firstId = source.applySessionAnalysis({
      sessionId: 's-apply',
      sessionTitle: '会话标题',
      sessionCwd: '/tmp/demo',
      projectId: 'p-demo',
      analyzedAt: '2026-12-25T00:00:00.000Z',
      summary: '第一轮总结',
      task: { title: '首次任务', description: '首次描述', status: 'in_progress' },
      workItems: [{ title: '工作项 A', description: 'A 描述', status: 'completed' }]
    })
    expect(firstId).toBeTruthy()
    expect(store.tasks).toHaveLength(1)
    expect(store.tasks[0].description).toContain('首次描述')
    expect(store.tasks[0].description).toContain('工作项 A')

    store.sessionAnalyses['s-apply'] = { ...store.sessionAnalyses['s-apply'], taskId: firstId! }
    const secondId = source.applySessionAnalysis({
      sessionId: 's-apply',
      sessionTitle: '会话标题',
      sessionCwd: '/tmp/demo',
      projectId: 'p-demo',
      analyzedAt: '2026-12-25T01:00:00.000Z',
      summary: '第二轮总结',
      task: { title: '更新后的任务', description: '更新后的描述', status: 'completed' },
      workItems: [{ title: '工作项 B', description: 'B 描述', status: 'in_progress' }]
    })
    expect(secondId).toBe(firstId)
    expect(store.tasks).toHaveLength(1)
    expect(store.tasks[0].title).toBe('更新后的任务')
    expect(store.tasks[0].description).toContain('第二轮总结')
    expect(store.tasks[0].description).not.toContain('第一轮总结')
    expect(store.tasks[0].description).toContain('工作项 B')
    expect(store.tasks[0].description).not.toContain('工作项 A')
  })

  it('用户修改过的描述不被后续分析覆盖，删除过的任务不重复创建', () => {
    const store = makeStore('s-custom')
    const source = new LocalTaskSource(store)
    const manual = source.createTask({ title: '手动任务' })
    manual.sessionId = 's-custom'
    manual.description = '用户自定义描述'
    manual.descriptionOverridden = true
    const id = source.applySessionAnalysis({
      sessionId: 's-custom',
      sessionTitle: '会话',
      sessionCwd: '/tmp/demo',
      projectId: 'p-demo',
      analyzedAt: '2026-12-25T00:00:00.000Z',
      summary: '总结',
      task: { title: '自动标题', description: '自动描述', status: 'completed' },
      workItems: []
    })
    expect(id).toBe(manual.id)
    expect(store.tasks).toHaveLength(1)
    expect(store.tasks[0].title).toBe('手动任务')
    expect(store.tasks[0].description).toBe('用户自定义描述')

    const deletedStore = makeStore('s-deleted')
    deletedStore.deletedTaskIds.push('claude:s-deleted:session')
    const deletedSource = new LocalTaskSource(deletedStore)
    const deletedId = deletedSource.applySessionAnalysis({
      sessionId: 's-deleted',
      sessionTitle: '已删除',
      sessionCwd: '/tmp/demo',
      projectId: null,
      analyzedAt: '2026-12-25T00:00:00.000Z',
      summary: '总结',
      task: { title: '不应创建', description: '', status: 'completed' },
      workItems: []
    })
    expect(deletedId).toBeNull()
    expect(deletedStore.tasks).toHaveLength(0)
  })
})
