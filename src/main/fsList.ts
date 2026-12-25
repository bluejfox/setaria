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

export interface ReadFilePreviewResult {
  ok: boolean
  kind: 'text' | 'image' | 'pdf' | 'binary' | 'tooLarge' | 'error'
  size?: number
  mtimeMs?: number
  content?: string
  dataUrl?: string
  mime?: string
  error?: string
}

export interface WriteFileTextResult {
  ok: boolean
  conflict?: boolean
  mtimeMs?: number
  error?: string
}

const IMAGE_MIMES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  svg: 'image/svg+xml',
  avif: 'image/avif'
}

export async function readFilePreview(path: string): Promise<ReadFilePreviewResult> {
  try {
    const stat = await fs.stat(path)
    if (!stat.isFile()) return { ok: false, kind: 'error', error: '不是文件' }
    const ext = path.includes('.') ? path.slice(path.lastIndexOf('.') + 1).toLowerCase() : ''
    const imageMime = IMAGE_MIMES[ext]
    if (imageMime) {
      if (stat.size > 20 * 1024 * 1024) return { ok: false, kind: 'tooLarge', size: stat.size, error: '文件过大，无法预览' }
      const data = await fs.readFile(path)
      return {
        ok: true,
        kind: 'image',
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        mime: imageMime,
        dataUrl: `data:${imageMime};base64,${data.toString('base64')}`
      }
    }
    if (ext === 'pdf') {
      if (stat.size > 20 * 1024 * 1024) return { ok: false, kind: 'tooLarge', size: stat.size, error: '文件过大，无法预览' }
      const data = await fs.readFile(path)
      return {
        ok: true,
        kind: 'pdf',
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        mime: 'application/pdf',
        dataUrl: `data:application/pdf;base64,${data.toString('base64')}`
      }
    }
    if (stat.size > 2 * 1024 * 1024) {
      return { ok: false, kind: 'tooLarge', size: stat.size, mtimeMs: stat.mtimeMs, error: '文本文件超过 2MB，无法预览' }
    }
    const buffer = await fs.readFile(path)
    if (buffer.subarray(0, Math.min(buffer.length, 8000)).includes(0)) {
      return { ok: false, kind: 'binary', size: stat.size, mtimeMs: stat.mtimeMs, error: '二进制文件，无法预览' }
    }
    return { ok: true, kind: 'text', size: stat.size, mtimeMs: stat.mtimeMs, content: buffer.toString('utf8') }
  } catch (error) {
    return { ok: false, kind: 'error', error: error instanceof Error ? error.message : String(error) }
  }
}


export async function writeFileText(
  path: string,
  content: string,
  expectedMtimeMs?: number
): Promise<WriteFileTextResult> {
  try {
    const stat = await fs.stat(path)
    if (!stat.isFile()) return { ok: false, error: '不是文件' }
    if (typeof expectedMtimeMs === 'number' && Math.abs(stat.mtimeMs - expectedMtimeMs) > 1) {
      return { ok: false, conflict: true, mtimeMs: stat.mtimeMs, error: '文件已在磁盘上被修改' }
    }
    await fs.writeFile(path, content, 'utf8')
    const next = await fs.stat(path)
    return { ok: true, mtimeMs: next.mtimeMs }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}
