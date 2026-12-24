import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import type { DirectoryEntry } from '../shared/types'

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

export async function listDirectory(dir: string): Promise<DirectoryEntry[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true })
  const list: DirectoryEntry[] = entries.map((entry) => ({
    name: entry.name,
    path: join(dir, entry.name),
    isDir: entry.isDirectory()
  }))
  return list.sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1
    return collator.compare(a.name, b.name)
  })
}

import { dirname, basename } from 'node:path'

function assertEntryName(name: string): string {
  const value = name.trim()
  if (!value || value === '.' || value === '..' || value.includes('/') || value.includes('\\')) {
    throw new Error('名称不合法')
  }
  return value
}

export async function createEntry(parentDir: string, name: string, kind: 'file' | 'folder'): Promise<string> {
  const safe = assertEntryName(name)
  const target = join(parentDir, safe)
  if (kind === 'folder') await fs.mkdir(target)
  else await fs.writeFile(target, '', { flag: 'wx' })
  return target
}

export async function renameEntry(path: string, newName: string): Promise<string> {
  const safe = assertEntryName(newName)
  const target = join(dirname(path), safe)
  await fs.rename(path, target)
  return target
}

export async function deleteEntry(path: string): Promise<void> {
  await fs.rm(path, { recursive: true, force: false })
}

export async function duplicateEntry(path: string): Promise<string> {
  const stat = await fs.stat(path)
  if (!stat.isFile()) throw new Error('仅支持复制文件')
  const parent = dirname(path)
  const ext = path.includes('.') ? path.slice(path.lastIndexOf('.')) : ''
  const stem = ext ? basename(path, ext) : basename(path)
  for (let index = 1; index < 1000; index++) {
    const suffix = index === 1 ? ' copy' : ` copy ${index}`
    const target = join(parent, `${stem}${suffix}${ext}`)
    try {
      await fs.copyFile(path, target, fs.constants?.COPYFILE_EXCL ?? 1)
      return target
    } catch (error: any) {
      if (error?.code !== 'EEXIST') throw error
    }
  }
  throw new Error('无法生成副本名称')
}
