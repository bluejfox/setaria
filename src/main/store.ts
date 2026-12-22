import { promises as fs } from 'node:fs'
import { dirname } from 'node:path'
import type { Project, TaskItem } from '../shared/types'

interface DataFile {
  version: number
  projects: Project[]
  tasks: TaskItem[]
}

export class Store {
  projects: Project[] = []
  tasks: TaskItem[] = []

  constructor(private readonly file: string) {}

  async load(): Promise<void> {
    try {
      const raw = await fs.readFile(this.file, 'utf8')
      const data = JSON.parse(raw) as Partial<DataFile>
      this.projects = Array.isArray(data.projects) ? data.projects : []
      this.tasks = Array.isArray(data.tasks) ? data.tasks : []
    } catch (error: any) {
      if (error?.code !== 'ENOENT') console.error('[store] 加载失败:', error)
    }
  }

  async save(): Promise<void> {
    await fs.mkdir(dirname(this.file), { recursive: true })
    const data: DataFile = { version: 1, projects: this.projects, tasks: this.tasks }
    const tmp = `${this.file}.tmp`
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8')
    await fs.rename(tmp, this.file)
  }
}
