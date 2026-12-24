import { afterEach, describe, expect, it } from 'vitest'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createEntry, deleteEntry, duplicateEntry, listDirectory, renameEntry } from './fsList'

let dir: string | null = null
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true })
  dir = null
})

describe('listDirectory', () => {
  it('目录优先并按自然顺序排序', async () => {
    dir = await mkdtemp(join(tmpdir(), 'setaria-fs-'))
    await mkdir(join(dir, 'dir10'))
    await mkdir(join(dir, 'dir2'))
    await writeFile(join(dir, 'file100.txt'), '')
    await writeFile(join(dir, 'file9.txt'), '')
    const entries = await listDirectory(dir)
    expect(entries.map((entry) => entry.name)).toEqual(['dir2', 'dir10', 'file9.txt', 'file100.txt'])
    expect(entries[0].isDir).toBe(true)
    expect(entries[2].isDir).toBe(false)
  })

  it('支持新建、重命名、创建副本和删除', async () => {
    dir = await mkdtemp(join(tmpdir(), 'setaria-fs-'))
    const file = await createEntry(dir, 'a.txt', 'file')
    const renamed = await renameEntry(file, 'b.txt')
    expect(renamed.endsWith('b.txt')).toBe(true)
    const copy = await duplicateEntry(renamed)
    expect(copy.endsWith('b copy.txt')).toBe(true)
    await deleteEntry(renamed)
  })
})
