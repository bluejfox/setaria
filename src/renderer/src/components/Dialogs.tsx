import { useState, type ReactNode } from 'react'
import { Folder, FolderOpen, X } from 'lucide-react'
import type { Project, TaskPriority } from '@shared/types'
import { useAppStore } from '@/store'
import { PRIORITY_OPTIONS } from '@/lib/task'

const INPUT =
  'w-full rounded-md border border-line bg-frame px-2.5 py-1.5 text-[13px] text-ink outline-none transition-colors placeholder:text-faint focus:border-line-strong focus:ring-2 focus:ring-ink/10'
const LABEL = 'mb-1.5 block text-[12px] text-muted'

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-6" onClick={onClose}>
      <div
        className="w-[480px] max-w-full rounded-lg border border-line bg-panel p-4 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-[13.5px] font-medium text-ink">{title}</h2>
          <button
            className="rounded-md p-1 text-faint transition-colors hover:bg-hover hover:text-ink"
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function ProjectDialog({ project, onClose }: { project?: Project; onClose: () => void }) {
  const saveProject = useAppStore((s) => s.saveProject)
  const [name, setName] = useState(project?.name ?? '')
  const [repoPath, setRepoPath] = useState(project?.repoPaths[0] ?? '')
  const [picking, setPicking] = useState(false)
  const [saving, setSaving] = useState(false)

  const pickDirectory = async () => {
    if (picking) return
    setPicking(true)
    try {
      const dir = await window.api.pickLocalDirectory()
      if (!dir) return
      setRepoPath(dir)
      if (!name.trim()) {
        const base = dir.replace(/\/+$/, '').split('/').filter(Boolean).pop()
        if (base) setName(base)
      }
    } finally {
      setPicking(false)
    }
  }

  const submit = async () => {
    if (!name.trim() || !repoPath) return
    setSaving(true)
    const ok = await saveProject({
      id: project?.id,
      name,
      repoPaths: [repoPath],
      todoProject: project?.todoProject ?? ''
    })
    setSaving(false)
    if (ok) onClose()
  }

  return (
    <Modal title={project ? '编辑项目' : '新建项目'} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <div>
          <label className={LABEL}>来源</label>
          <select className={INPUT} value="local" onChange={() => undefined} title="项目来源">
            <option value="local">本地目录</option>
            <option value="github" disabled>
              GitHub（后续支持）
            </option>
          </select>
        </div>
        <div>
          <label className={LABEL}>项目名称</label>
          <input
            className={INPUT}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="例如 demo-app"
            autoFocus
          />
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className={`${LABEL} mb-0`}>本地目录</label>
            {repoPath && (
              <button
                type="button"
                className="inline-flex h-6 items-center gap-1 rounded-md px-2 text-[11.5px] text-muted transition-colors hover:bg-hover hover:text-ink disabled:opacity-50"
                disabled={picking}
                onClick={() => void pickDirectory()}
              >
                <FolderOpen size={12} />
                {picking ? '选择中…' : '更换目录'}
              </button>
            )}
          </div>
          {!repoPath ? (
            <button
              type="button"
              className="flex h-[92px] w-full flex-col items-center justify-center gap-2 rounded-md border border-dashed border-line bg-frame/40 text-[12px] text-muted transition-colors hover:border-line-strong hover:bg-hover/40 hover:text-ink disabled:opacity-50"
              disabled={picking}
              onClick={() => void pickDirectory()}
            >
              <FolderOpen size={18} strokeWidth={1.6} className="text-faint" />
              {picking ? '正在选择…' : '选择本地目录'}
            </button>
          ) : (
            <div className="flex items-center gap-2 rounded-md border border-line bg-frame/50 px-2.5 py-2">
              <Folder size={13} strokeWidth={1.8} className="shrink-0 text-faint" />
              <span className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-muted" title={repoPath}>
                {repoPath}
              </span>
              <button
                type="button"
                className="rounded p-0.5 text-faint transition-colors hover:bg-hover hover:text-ink"
                title="移除目录"
                onClick={() => setRepoPath('')}
              >
                <X size={12} />
              </button>
            </div>
          )}
          <p className="mt-1.5 text-[11.5px] leading-4 text-faint">
            一个项目仅关联一个本地目录；会话按工作目录自动归属到项目。
          </p>
        </div>
        <div className="mt-0.5 flex justify-end gap-2">
          <button
            className="h-7 rounded-md px-2.5 text-[12px] text-muted transition-colors hover:bg-hover hover:text-ink"
            onClick={onClose}
          >
            取消
          </button>
          <button
            className="h-7 rounded-md bg-primary px-2.5 text-[12px] font-medium text-primary-fg transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            disabled={!name.trim() || !repoPath || saving}
            onClick={() => void submit()}
          >
            {saving ? '保存中…' : project ? '保存' : '创建项目'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

export function TaskDialog({
  defaultProjectId,
  onClose
}: {
  defaultProjectId?: string | null
  onClose: () => void
}) {
  const projects = useAppStore((s) => s.state?.projects ?? [])
  const columns = useAppStore((s) => s.state?.taskColumns ?? [])
  const createTask = useAppStore((s) => s.createTask)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [projectId, setProjectId] = useState(defaultProjectId ?? '')
  const [statusId, setStatusId] = useState(
    () => columns.find((column) => column.id === 'todo')?.id ?? columns[0]?.id ?? 'todo'
  )
  const [priority, setPriority] = useState<TaskPriority>(null)
  const [dueDate, setDueDate] = useState('')
  const [tagsText, setTagsText] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async () => {
    if (!title.trim()) return
    setSaving(true)
    const ok = await createTask({
      title,
      description,
      projectId: projectId || null,
      statusId,
      priority,
      tags: tagsText.split(/[,，]/),
      dueDate: dueDate || null
    })
    setSaving(false)
    if (ok) onClose()
  }

  return (
    <Modal title="新建任务" onClose={onClose}>
      <div className="flex flex-col gap-3.5">
        <div>
          <label className={LABEL}>任务标题</label>
          <input
            className={INPUT}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="要做什么"
            autoFocus
          />
        </div>
        <div>
          <label className={LABEL}>描述（可选）</label>
          <textarea
            className={`${INPUT} min-h-[76px] resize-y`}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={LABEL}>状态</label>
            <select className={INPUT} value={statusId} onChange={(event) => setStatusId(event.target.value)}>
              {columns.map((column) => (
                <option key={column.id} value={column.id}>
                  {column.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={LABEL}>优先级</label>
            <select
              className={INPUT}
              value={priority ?? ''}
              onChange={(event) => setPriority((event.target.value || null) as TaskPriority)}
            >
              {PRIORITY_OPTIONS.map((option) => (
                <option key={option.label} value={option.value ?? ''}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={LABEL}>截止日期</label>
            <input
              type="date"
              className={`${INPUT} [color-scheme:dark]`}
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
            />
          </div>
          <div>
            <label className={LABEL}>项目</label>
            <select
              className={INPUT}
              value={projectId}
              onChange={(event) => setProjectId(event.target.value)}
            >
              <option value="">未归类</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          </div>
          <div className="col-span-2">
            <label className={LABEL}>标签（逗号分隔）</label>
            <input
              className={INPUT}
              value={tagsText}
              onChange={(event) => setTagsText(event.target.value)}
              placeholder="例如：后端, UAT"
            />
          </div>
        </div>
        <div className="mt-0.5 flex justify-end gap-2">
          <button
            className="h-7 rounded-md px-2.5 text-[12px] text-muted transition-colors hover:bg-hover hover:text-ink"
            onClick={onClose}
          >
            取消
          </button>
          <button
            className="h-7 rounded-md bg-primary px-2.5 text-[12px] font-medium text-primary-fg transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            disabled={!title.trim() || saving}
            onClick={() => void submit()}
          >
            {saving ? '保存中…' : '创建任务'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
