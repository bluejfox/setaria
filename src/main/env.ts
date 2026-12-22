import { execFile } from 'node:child_process'

export interface ShellTools {
  PATH: string
  claudePath: string
  nodePath: string
}

let cached: Promise<ShellTools> | null = null

export function resolveShellTools(): Promise<ShellTools> {
  if (!cached) {
    cached = new Promise((resolve) => {
      const shell = process.env.SHELL || '/bin/zsh'
      const script = `printf '__HC__%s\\n' "$PATH" "$(command -v claude)" "$(command -v node)"`
      execFile(shell, ['-ilc', script], { timeout: 8000, maxBuffer: 1024 * 1024 }, (error, stdout) => {
        const values: string[] = []
        for (const line of String(stdout || '').split('\n')) {
          if (line.startsWith('__HC__')) values.push(line.slice(6).trim())
        }
        const pathValue = values[0] || process.env.PATH || ''
        resolve({
          PATH: pathValue,
          claudePath: values[1] || 'claude',
          nodePath: values[2] || (error ? 'node' : 'node')
        })
      })
    })
  }
  return cached
}

export function buildPtyEnv(tools: ShellTools): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === 'string') env[key] = value
  }
  env.PATH = [tools.PATH, process.env.PATH].filter(Boolean).join(':')
  env.TERM = 'xterm-256color'
  env.COLORTERM = 'truecolor'
  return env
}
