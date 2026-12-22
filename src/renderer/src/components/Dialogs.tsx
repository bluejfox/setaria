import { useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import type { Project } from '@shared/types'
import { useAppStore } from '@/store'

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
  const [repoPaths, setRepoPaths] = useState((project?.repoPaths ?? []).join('\n'))
  const [todoProject, setTodoProject] = useState(project?.todoProject ?? '')
  const [saving, setSaving] = useState(false)

  const submit = async () => {
    if (!name.trim()) return
    setSaving(true)
    const ok = await saveProject({
      id: project?.id,
      name,
      repoPaths: repoPaths.split('\n'),
      todoProject
    })
    setSaving(false)
    if (ok) onClose()
  }

  return (
    <Modal title={project ? '编辑项目' : '新建项目'} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <div>
          <label className={LABEL}>项目名称</label>
          <input
            className={INPUT}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="例如 itpm"
            autoFocus
          />
        </div>
        <div>
          <label className={LABEL}>仓库路径（每行一个，子目录也可以）</label>
          <textarea
            className={`${INPUT} min-h-[92px] resize-y font-mono text-[12px]`}
            value={repoPaths}
            onChange={(event) => setRepoPaths(event.target.value)}
            placeholder={'/Users/ray/Documents/work/project/faw/itpm\n~/Documents/work/xxx'}
          />
          <p className="mt-1.5 text-[11.5px] leading-4 text-faint">
            会话按其工作目录（cwd）自动归属到包含它的仓库路径；支持 ~ 开头。
          </p>
        </div>
        <div>
          <label className={LABEL}>待办项目名（可选，后续合并 Markdown 待办用）</label>
          <input
            className={INPUT}
            value={todoProject}
            onChange={(event) => setTodoProject(event.target.value)}
            placeholder="例如 itpm"
          />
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
            disabled={!name.trim() || saving}
            onClick={() => void submit()}
          >
            {saving ? '保存中…' : '保存'}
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
  const addManualTask = useAppStore((s) => s.addManualTask)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [projectId, setProjectId] = useState(defaultProjectId ?? '')
  const [saving, setSaving] = useState(false)

  const submit = async () => {
    if (!title.trim()) return
    setSaving(true)
    const ok = await addManualTask({ projectId: projectId || null, title, description })
    setSaving(false)
    if (ok) onClose()
  }

  return (
    <Modal title="新建任务" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <div>
          <label className={LABEL}>归属项目</label>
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
            className={`${INPUT} min-h-[72px] resize-y`}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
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
            {saving ? '保存中…' : '添加'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
