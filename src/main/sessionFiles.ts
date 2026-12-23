import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { promisify } from 'node:util'
import type { ArchivedSessionRecord } from '../shared/types'

const execFileAsync = promisify(execFile)

async function pathExists(path: string): Promise<boolean> {
  try {
    await fs.access(path)
    return true
  } catch {
    return false
  }
}

async function pathSize(path: string): Promise<number> {
  try {
    const stat = await fs.lstat(path)
    if (stat.isSymbolicLink()) return 0
    if (!stat.isDirectory()) return stat.size
    let total = stat.size
    for (const name of await fs.readdir(path)) {
      total += await pathSize(join(path, name))
    }
    return total
  } catch {
    return 0
  }
}

async function runTar(args: string[]): Promise<void> {
  await execFileAsync('tar', args, { maxBuffer: 16 * 1024 * 1024, timeout: 180_000 })
}

export function sessionRelatedPaths(sessionId: string, filePath: string): string[] {
  const projectDir = dirname(filePath)
  const claudeHome = join(homedir(), '.claude')
  return [
    filePath,
    join(projectDir, sessionId),
    join(claudeHome, 'file-history', sessionId),
    join(claudeHome, 'tasks', sessionId)
  ]
}

async function existingPaths(paths: string[]): Promise<string[]> {
  const result: string[] = []
  for (const path of paths) {
    if (await pathExists(path)) result.push(path)
  }
  return result
}

export interface ArchiveResult {
  archiveFile: string
  entries: string[]
  originalSize: number
  archiveSize: number
}

export async function archiveSessionFiles(
  sessionId: string,
  filePath: string,
  archiveDir: string
): Promise<ArchiveResult> {
  const paths = await existingPaths(sessionRelatedPaths(sessionId, filePath))
  if (paths.length === 0) throw new Error('没有可归档的会话文件')
  const entries: string[] = []
  for (const path of paths) {
    const real = await fs.realpath(path)
    const entry = relative('/', real)
    if (!entry || entry.startsWith('..')) {
      throw new Error('会话文件路径不在根目录下，无法归档')
    }
    if (!entries.includes(entry)) entries.push(entry)
  }
  await fs.mkdir(archiveDir, { recursive: true })
  const archiveFile = join(archiveDir, `${sessionId}.tar.gz`)
  let originalSize = 0
  for (const path of paths) originalSize += await pathSize(path)
  await runTar(['-czf', archiveFile, '-C', '/', ...entries])
  const stat = await fs.stat(archiveFile)
  for (const path of paths) {
    await fs.rm(path, { recursive: true, force: true })
  }
  return { archiveFile, entries, originalSize, archiveSize: stat.size }
}

export async function deleteSessionFiles(sessionId: string, filePath: string): Promise<void> {
  const paths = await existingPaths(sessionRelatedPaths(sessionId, filePath))
  for (const path of paths) {
    await fs.rm(path, { recursive: true, force: true })
  }
}

export async function restoreArchivedSession(record: ArchivedSessionRecord): Promise<void> {
  if (!(await pathExists(record.archiveFile))) {
    throw new Error('归档文件不存在')
  }
  await runTar(['-xzf', record.archiveFile, '-C', '/'])
  await fs.rm(record.archiveFile, { force: true })
}
