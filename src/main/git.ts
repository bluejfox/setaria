import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import type {
  GitChangedFile,
  GitChangesResult,
  GitCommitDetailResult,
  GitFileHistoryCommit,
  SessionCommitFile
} from '../shared/types'

const execFileAsync = promisify(execFile)
const MAX_DIFF_CHARS = 300_000
const MAX_UNTRACKED_BYTES = 300_000

const GIT_CANDIDATES = ['git', '/usr/bin/git', '/opt/homebrew/bin/git', '/usr/local/bin/git']
let resolvedGit: string | null = null

async function git(repo: string, args: string[]): Promise<{ stdout: string; stderr: string; ok: boolean }> {
  const candidates = resolvedGit ? [resolvedGit] : GIT_CANDIDATES
  let lastError = ''
  for (const bin of candidates) {
    try {
      const { stdout, stderr } = await execFileAsync(bin, ['-C', repo, ...args], {
        maxBuffer: 48 * 1024 * 1024,
        timeout: 20000
      })
      resolvedGit = bin
      return { stdout: String(stdout), stderr: String(stderr), ok: true }
    } catch (error: any) {
      if (error?.code === 'ENOENT') continue
      return {
        stdout: String(error?.stdout ?? ''),
        stderr: String(error?.stderr ?? error?.message ?? ''),
        ok: false
      }
    }
  }
  return { stdout: '', stderr: lastError || 'git 不可用', ok: false }
}

interface StatusEntry {
  path: string
  oldPath?: string
  status: string
  staged: boolean
  unstaged: boolean
  untracked: boolean
}

function parseStatus(output: string): StatusEntry[] {
  const entries: StatusEntry[] = []
  for (const line of output.split('\n')) {
    if (line.length < 4) continue
    const x = line[0]
    const y = line[1]
    let rest = line.slice(3)
    let oldPath: string | undefined
    const renameSep = rest.indexOf(' -> ')
    if (renameSep >= 0) {
      oldPath = rest.slice(0, renameSep)
      rest = rest.slice(renameSep + 4)
    }
    const untracked = x === '?' && y === '?'
    let status = 'M'
    if (untracked) status = 'U'
    else if (x === 'A' || y === 'A') status = 'A'
    else if (x === 'D' || y === 'D') status = 'D'
    else if (x === 'R' || y === 'R' || x === 'C') status = 'R'
    entries.push({
      path: rest,
      oldPath,
      status,
      staged: !untracked && x !== ' ',
      unstaged: !untracked && y !== ' ',
      untracked
    })
  }
  return entries
}

function parseDiffBlocks(diffText: string): Array<{ path: string; oldPath?: string; diff: string; additions: number; deletions: number }> {
  const blocks: Array<{ path: string; oldPath?: string; diff: string; additions: number; deletions: number }> = []
  const lines = diffText.split('\n')
  let current: string[] = []
  const flush = () => {
    if (current.length === 0) return
    let newPath = ''
    let oldPath = ''
    let additions = 0
    let deletions = 0
    for (const line of current) {
      if (line.startsWith('+++ ')) {
        const value = line.slice(4).trim()
        if (value !== '/dev/null') newPath = value.replace(/^b\//, '')
      } else if (line.startsWith('--- ')) {
        const value = line.slice(4).trim()
        if (value !== '/dev/null') oldPath = value.replace(/^a\//, '')
      } else if (line.startsWith('rename to ')) {
        newPath = line.slice(10).trim()
      } else if (line.startsWith('rename from ')) {
        oldPath = line.slice(12).trim()
      } else if (line.startsWith('+') && !line.startsWith('+++')) {
        additions++
      } else if (line.startsWith('-') && !line.startsWith('---')) {
        deletions++
      }
    }
    blocks.push({ path: newPath || oldPath, oldPath: oldPath || undefined, diff: current.join('\n'), additions, deletions })
    current = []
  }
  for (const line of lines) {
    if (line.startsWith('diff --git ')) flush()
    if (current.length > 0 || line.startsWith('diff --git ')) current.push(line)
  }
  flush()
  return blocks
}

function capDiff(diff: string): string {
  if (diff.length <= MAX_DIFF_CHARS) return diff
  return `${diff.slice(0, MAX_DIFF_CHARS)}\n...（diff 过长，已截断）`
}

function makeUntrackedDiff(path: string, content: string): { diff: string; additions: number } {
  const lines = content.split('\n')
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
  const additions = lines.length
  const header = [
    `diff --git a/${path} b/${path}`,
    'new file mode 100644',
    '--- /dev/null',
    `+++ b/${path}`,
    `@@ -0,0 +1,${additions} @@`
  ]
  const body = lines.map((line) => `+${line}`)
  return { diff: capDiff([...header, ...body].join('\n')), additions }
}

export async function getGitChanges(repoPath: string): Promise<GitChangesResult> {
  const top = await git(repoPath, ['rev-parse', '--show-toplevel'])
  if (!top.ok) {
    return { isRepo: false, files: [], error: top.stderr.trim() || '不是 git 仓库' }
  }
  const repoRoot = top.stdout.trim()
  const branchResult = await git(repoRoot, ['rev-parse', '--abbrev-ref', 'HEAD'])
  const branch = branchResult.ok ? branchResult.stdout.trim() : undefined

  const statusResult = await git(repoRoot, [
    '-c',
    'core.quotePath=false',
    'status',
    '--porcelain=v1',
    '--untracked-files=all'
  ])
  if (!statusResult.ok) {
    return { isRepo: true, repoRoot, branch, files: [], error: statusResult.stderr.trim() || '读取 git 状态失败' }
  }
  const entries = parseStatus(statusResult.stdout)
  const statusByPath = new Map<string, StatusEntry>()
  for (const entry of entries) {
    statusByPath.set(entry.path, entry)
    if (entry.oldPath) statusByPath.set(entry.oldPath, entry)
  }

  let diffText = ''
  const hasHead = (await git(repoRoot, ['rev-parse', '--verify', 'HEAD'])).ok
  if (hasHead) {
    const diff = await git(repoRoot, ['-c', 'core.quotePath=false', 'diff', 'HEAD', '--no-color', '--unified=3'])
    if (diff.ok) diffText = diff.stdout
  } else {
    const cached = await git(repoRoot, ['-c', 'core.quotePath=false', 'diff', '--cached', '--no-color', '--unified=3'])
    const work = await git(repoRoot, ['-c', 'core.quotePath=false', 'diff', '--no-color', '--unified=3'])
    diffText = `${cached.ok ? cached.stdout : ''}\n${work.ok ? work.stdout : ''}`
  }

  const blocks = parseDiffBlocks(diffText)
  const files = new Map<string, GitChangedFile>()

  for (const block of blocks) {
    if (!block.path) continue
    const entry = statusByPath.get(block.path) ?? (block.oldPath ? statusByPath.get(block.oldPath) : undefined)
    files.set(block.path, {
      path: block.path,
      oldPath: entry?.oldPath ?? (block.oldPath && block.oldPath !== block.path ? block.oldPath : undefined),
      status: entry?.status ?? 'M',
      staged: entry?.staged ?? false,
      unstaged: entry?.unstaged ?? true,
      untracked: false,
      additions: block.additions,
      deletions: block.deletions,
      diff: capDiff(block.diff)
    })
  }

  for (const entry of entries) {
    if (files.has(entry.path)) continue
    if (entry.untracked) {
      let diff = ''
      let additions = 0
      let binary = false
      try {
        const fullPath = join(repoRoot, entry.path)
        const stat = await fs.stat(fullPath)
        if (stat.size > MAX_UNTRACKED_BYTES) {
          binary = true
        } else {
          const buffer = await fs.readFile(fullPath)
          if (buffer.includes(0)) {
            binary = true
          } else {
            const content = buffer.toString('utf8')
            const built = makeUntrackedDiff(entry.path, content)
            diff = built.diff
            additions = built.additions
          }
        }
      } catch {
        // 文件已不可读
      }
      files.set(entry.path, {
        path: entry.path,
        status: 'U',
        staged: false,
        unstaged: false,
        untracked: true,
        additions,
        deletions: 0,
        binary,
        diff
      })
    } else {
      files.set(entry.path, {
        path: entry.path,
        oldPath: entry.oldPath,
        status: entry.status,
        staged: entry.staged,
        unstaged: entry.unstaged,
        untracked: false,
        additions: 0,
        deletions: 0,
        diff: ''
      })
    }
  }

  const list = [...files.values()].sort((a, b) => a.path.localeCompare(b.path))
  return { isRepo: true, repoRoot, branch, files: list }
}

const repoRootCache = new Map<string, string | null>()

export async function resolveRepoRoot(dir: string): Promise<string | null> {
  if (!dir) return null
  if (repoRootCache.has(dir)) return repoRootCache.get(dir) ?? null
  const result = await git(dir, ['rev-parse', '--show-toplevel'])
  const root = result.ok ? result.stdout.trim() : null
  repoRootCache.set(dir, root)
  return root
}

const repoIdentityCache = new Map<string, { root: string; name: string } | null>()

export async function getRepoIdentity(dir: string): Promise<{ root: string; name: string } | null> {
  const key = dir.replace(/\/+$/, '') || '/'
  if (repoIdentityCache.has(key)) return repoIdentityCache.get(key) ?? null
  const root = await resolveRepoRoot(key)
  if (!root) {
    repoIdentityCache.set(key, null)
    return null
  }
  let name = basename(root)
  const common = await git(root, ['rev-parse', '--git-common-dir'])
  if (common.ok && common.stdout.trim()) {
    const commonRaw = common.stdout.trim()
    const commonAbs = isAbsolute(commonRaw) ? commonRaw : resolve(root, commonRaw)
    const commonBase = basename(commonAbs)
    name = commonBase === '.git' ? basename(dirname(commonAbs)) : commonBase.replace(/\.git$/, '') || name
  }
  const identity = { root, name }
  repoIdentityCache.set(key, identity)
  return identity
}

const childRepoCache = new Map<string, string[]>()
const SKIP_REPO_SCAN_DIRS = new Set([
  'node_modules',
  'dist',
  'build',
  'out',
  'target',
  'vendor',
  'coverage',
  '.next',
  '.cache',
  '.venv',
  'venv'
])

export async function discoverChildRepos(dir: string, maxDepth = 3): Promise<string[]> {
  const key = dir.replace(/\/+$/, '') || '/'
  const cached = childRepoCache.get(key)
  if (cached) return cached
  const roots: string[] = []
  let visited = 0
  const walk = async (current: string, depth: number): Promise<void> => {
    if (visited > 400) return
    try {
      await fs.access(join(current, '.git'))
      roots.push(current)
      return
    } catch {
      // 继续向下查找
    }
    if (depth >= maxDepth) return
    let entries
    try {
      entries = await fs.readdir(current, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.') || SKIP_REPO_SCAN_DIRS.has(entry.name)) continue
      visited++
      await walk(join(current, entry.name), depth + 1)
    }
  }
  await walk(key, 0)
  childRepoCache.set(key, roots)
  return roots
}

export async function findRepoForCommit(
  hash: string,
  candidateDirs: string[]
): Promise<{ root: string; name: string } | null> {
  const target = String(hash ?? '').trim()
  if (!target) return null
  const seen = new Set<string>()
  for (const dir of candidateDirs) {
    if (!dir || seen.has(dir)) continue
    seen.add(dir)
    const result = await git(dir, ['cat-file', '-e', `${target}^{commit}`])
    if (result.ok) return await getRepoIdentity(dir)
  }
  return null
}

const commitDetailCache = new Map<string, GitCommitDetailResult>()

export async function getCommitDetail(
  repoPath: string,
  hash: string,
  fallbackCwd?: string
): Promise<GitCommitDetailResult> {
  let root = await resolveRepoRoot(repoPath)
  if (!root && fallbackCwd) root = await resolveRepoRoot(fallbackCwd)
  if (!root) {
    return { ok: false, diff: '', files: [], filesChanged: 0, insertions: 0, deletions: 0, error: '找不到 git 仓库' }
  }
  const cacheKey = `${root}|${hash}`
  const cached = commitDetailCache.get(cacheKey)
  if (cached) return cached

  const [numstat, patch] = await Promise.all([
    git(root, ['show', '--numstat', '--format=', '--no-color', hash]),
    git(root, ['show', '--no-color', '--format=', '--patch', hash])
  ])
  if (!numstat.ok && !patch.ok) {
    return {
      ok: false,
      diff: '',
      files: [],
      filesChanged: 0,
      insertions: 0,
      deletions: 0,
      error: numstat.stderr.trim() || '无法读取提交'
    }
  }
  const files: SessionCommitFile[] = []
  let insertions = 0
  let deletions = 0
  if (numstat.ok) {
    for (const line of numstat.stdout.split('\n')) {
      if (!line.trim()) continue
      const parts = line.split('\t')
      if (parts.length < 3) continue
      const additions = parts[0] === '-' ? 0 : Number(parts[0]) || 0
      const del = parts[1] === '-' ? 0 : Number(parts[1]) || 0
      const path = parts.slice(2).join('\t')
      insertions += additions
      deletions += del
      files.push({ path, additions, deletions: del })
    }
  }
  const result: GitCommitDetailResult = {
    ok: patch.ok,
    diff: patch.ok ? capDiff(patch.stdout) : '',
    files,
    filesChanged: files.length,
    insertions,
    deletions,
    error: patch.ok ? undefined : patch.stderr.trim()
  }
  if (result.ok) commitDetailCache.set(cacheKey, result)
  return result
}

export async function getFileHistory(
  repoPath: string,
  filePath: string
): Promise<{ ok: boolean; commits: GitFileHistoryCommit[]; error?: string }> {
  const root = await resolveRepoRoot(repoPath)
  if (!root) return { ok: false, commits: [], error: '找不到 git 仓库' }
  const result = await git(root, [
    'log',
    '--follow',
    '-n',
    '80',
    '--numstat',
    '--format=%x1e%H%x00%h%x00%an%x00%aI%x00%s',
    '--',
    filePath
  ])
  if (!result.ok) {
    return { ok: false, commits: [], error: result.stderr.trim() || '读取文件历史失败' }
  }
  const commits: GitFileHistoryCommit[] = []
  for (const record of result.stdout.split('\x1e')) {
    if (!record.trim()) continue
    const lines = record.split('\n')
    const header = lines[0].split('\x00')
    if (header.length < 5) continue
    const [hash, shortHash, author, date, subject] = header
    let additions = 0
    let deletions = 0
    for (const line of lines.slice(1)) {
      const parts = line.split('\t')
      if (parts.length < 3) continue
      additions += parts[0] === '-' ? 0 : Number(parts[0]) || 0
      deletions += parts[1] === '-' ? 0 : Number(parts[1]) || 0
    }
    commits.push({ hash, shortHash, author, date, subject, additions, deletions })
  }
  return { ok: true, commits }
}

export async function getFileCommitDiff(
  repoPath: string,
  hash: string,
  filePath: string,
  fallbackCwd?: string
): Promise<{ ok: boolean; diff: string; error?: string }> {
  let root = await resolveRepoRoot(repoPath)
  if (!root && fallbackCwd) root = await resolveRepoRoot(fallbackCwd)
  if (!root) return { ok: false, diff: '', error: '找不到 git 仓库' }
  const result = await git(root, ['show', '--no-color', '--format=', '--patch', hash, '--', filePath])
  if (!result.ok) return { ok: false, diff: '', error: result.stderr.trim() || '无法读取提交差异' }
  return { ok: true, diff: capDiff(result.stdout) }
}
