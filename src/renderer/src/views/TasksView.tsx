import { useMemo, useState } from 'react'
import { Folder, Search } from 'lucide-react'
import type { Project, TaskItem } from '@shared/types'
import { useAppStore, type TaskTab } from '@/store'
import { TaskRow } from '@/components/TaskRow'
import { REVIEW_META, REVIEW_ORDER } from '@/lib/format'

function groupByProject(tasks: TaskItem[], projects: Project[]) {
  const byProject = new Map<string, TaskItem[]>()
  for (const task of tasks) {
    const key = task.projectId ?? '__none__'
    const list = byProject.get(key) ?? []
    list.push(task)
    byProject.set(key, list)
  }
  const groups: Array<{ key: string; project: Project | null; tasks: TaskItem[] }> = []
  for (const project of projects) {
    const list = byProject.get(project.id)
    if (list?.length) groups.push({ key: project.id, project, tasks: list })
  }
  const none = byProject.get('__none__')
  if (none?.length) groups.push({ key: '__none__', project: null, tasks: none })
  return groups
}

export function TasksView() {
  const state = useAppStore((s) => s.state)
  const setView = useAppStore((s) => s.setView)
  const tab = useAppStore((s) => s.tasksTab)
  const setTab = useAppStore((s) => s.setTasksTab)
  const [projectFilter, setProjectFilter] = useState('all')
  const [query, setQuery] = useState('')
  const tasks = state?.tasks ?? []

  const counts = useMemo(() => {
    const result: Record<string, number> = { all: 0 }
    for (const status of REVIEW_ORDER) result[status] = 0
    for (const task of tasks) {
      result[task.reviewStatus]++
      if (task.reviewStatus !== 'ignored') result.all++
    }
    return result
  }, [tasks])

  if (!state) return null

  const base = tasks.filter((task) => (tab === 'all' ? task.reviewStatus !== 'ignored' : task.reviewStatus === tab))
  const byProject =
    projectFilter === 'all'
      ? base
      : projectFilter === '__none__'
        ? base.filter((task) => !task.projectId)
        : base.filter((task) => task.projectId === projectFilter)

  const needle = query.trim().toLowerCase()
  const filtered = needle
    ? byProject.filter((task) =>
        `${task.title} ${task.description} ${task.sessionTitle}`.toLowerCase().includes(needle)
      )
    : byProject

  const groups = groupByProject(filtered, state.projects)

  const tabs: Array<{ key: TaskTab; label: string }> = [
    { key: 'all', label: '全部' },
    ...REVIEW_ORDER.map((status) => ({ key: status as TaskTab, label: REVIEW_META[status].label }))
  ]

  return (
    <div className="mx-auto flex max-w-[1100px] flex-col gap-4 px-6 py-5">
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-0.5">
          {tabs.map((item) => (
            <button
              key={item.key}
              onClick={() => setTab(item.key)}
              className={`flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[12.5px] transition-colors ${
                tab === item.key ? 'bg-hover text-ink' : 'text-muted hover:bg-hover/50 hover:text-ink'
              }`}
            >
              {item.label}
              <span className="text-[11px] tabular-nums text-faint">{counts[item.key]}</span>
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <div className="relative w-[200px]">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
            <input
              className="h-7 w-full rounded-md border border-line bg-panel pl-7 pr-2.5 text-[12px] text-ink outline-none placeholder:text-faint focus:border-line-strong"
              placeholder="搜索任务"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <select
            className="h-7 rounded-md border border-line bg-panel px-2 text-[12px] text-muted outline-none focus:border-line-strong"
            value={projectFilter}
            onChange={(event) => setProjectFilter(event.target.value)}
          >
            <option value="all">全部项目</option>
            {state.projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
            <option value="__none__">未归类</option>
          </select>
        </div>
      </div>

      {tab === 'unconfirmed' && (
        <p className="-mt-1 text-[12px] text-muted">
          从会话任务清单提取、尚未确认的条目。确认后进入「待办」，也可以忽略。
        </p>
      )}

      {groups.length === 0 ? (
        <div className="py-16 text-center text-[12.5px] text-faint">没有符合条件的任务</div>
      ) : (
        <div className="flex flex-col gap-5">
          {groups.map((group) => (
            <section key={group.key}>
              <div className="mb-1.5 flex items-center gap-2 px-0.5 text-[11px]">
                <Folder size={12} strokeWidth={1.8} className="text-faint" />
                {group.project ? (
                  <button
                    className="font-medium text-muted transition-colors hover:text-ink"
                    onClick={() => setView('project', group.project!.id)}
                  >
                    {group.project.name}
                  </button>
                ) : (
                  <span className="font-medium text-muted">未归类</span>
                )}
                <span className="truncate font-mono text-faint">{group.project?.repoPaths[0] ?? ''}</span>
                <span className="ml-auto tabular-nums text-faint">{group.tasks.length}</span>
              </div>
              <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-panel">
                {group.tasks.map((task) => (
                  <TaskRow key={task.id} task={task} showProject={false} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
