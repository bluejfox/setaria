import { loader } from '@monaco-editor/react'
import * as monaco from 'monaco-editor'
import editorWorker from 'monaco-editor/editor/editor.worker?worker'
import jsonWorker from 'monaco-editor/language/json/json.worker?worker'
import cssWorker from 'monaco-editor/language/css/css.worker?worker'
import htmlWorker from 'monaco-editor/language/html/html.worker?worker'
import tsWorker from 'monaco-editor/language/typescript/ts.worker?worker'

;(globalThis as any).MonacoEnvironment = {
  getWorker(_workerId: string, label: string) {
    switch (label) {
      case 'json':
        return new jsonWorker()
      case 'css':
      case 'scss':
      case 'less':
        return new cssWorker()
      case 'html':
      case 'handlebars':
      case 'razor':
        return new htmlWorker()
      case 'typescript':
      case 'javascript':
        return new tsWorker()
      default:
        return new editorWorker()
    }
  }
}

const ts = (monaco as any).typescript
const diagnostics = {
  noSemanticValidation: true,
  noSuggestionDiagnostics: true,
  noSyntaxValidation: true,
  onlyVisible: true
}
ts?.typescriptDefaults?.setDiagnosticsOptions(diagnostics)
ts?.javascriptDefaults?.setDiagnosticsOptions(diagnostics)

monaco.editor.defineTheme('setaria-dark', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: 'comment', foreground: '6f6f78', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'c792ea' },
    { token: 'string', foreground: 'a5d6a7' },
    { token: 'number', foreground: 'f78c6c' },
    { token: 'type', foreground: '82aaff' },
    { token: 'function', foreground: '82aaff' }
  ],
  colors: {
    'editor.background': '#0d0d0f',
    'editor.foreground': '#dcdce0',
    'editorLineNumber.foreground': '#4a4a52',
    'editorLineNumber.activeForeground': '#8b8b94',
    'editorCursor.foreground': '#ececef',
    'editor.selectionBackground': '#34343c88',
    'editor.inactiveSelectionBackground': '#2a2a3099',
    'editor.lineHighlightBackground': '#ffffff08',
    'editorIndentGuide.background1': '#222227',
    'editorIndentGuide.activeBackground1': '#3a3a40',
    'editorGutter.background': '#0d0d0f',
    'editorWidget.background': '#1b1b1e',
    'editorWidget.border': '#3a3a40',
    'input.background': '#141416',
    'input.border': '#3a3a40',
    'list.hoverBackground': '#222226',
    'list.activeSelectionBackground': '#222226',
    'scrollbarSlider.background': '#2c2c3199',
    'scrollbarSlider.hoverBackground': '#3e3e4599'
  }
})

loader.config({ monaco })

const LANGUAGES: Record<string, string> = {
  ts: 'typescript',
  tsx: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  json: 'json',
  jsonc: 'json',
  jsonl: 'json',
  css: 'css',
  scss: 'scss',
  less: 'less',
  html: 'html',
  htm: 'html',
  vue: 'html',
  svelte: 'html',
  xml: 'xml',
  svg: 'xml',
  md: 'markdown',
  mdx: 'markdown',
  py: 'python',
  sh: 'shell',
  bash: 'shell',
  zsh: 'shell',
  yml: 'yaml',
  yaml: 'yaml',
  toml: 'ini',
  ini: 'ini',
  sql: 'sql',
  go: 'go',
  rs: 'rust',
  java: 'java',
  kt: 'kotlin',
  c: 'c',
  h: 'c',
  cc: 'cpp',
  cpp: 'cpp',
  hpp: 'cpp',
  cs: 'csharp',
  php: 'php',
  rb: 'ruby',
  swift: 'swift',
  dockerfile: 'dockerfile'
}

export function languageForPath(path: string): string {
  const name = path.split('/').pop() ?? ''
  const lower = name.toLowerCase()
  if (lower === 'dockerfile') return 'dockerfile'
  if (lower === '.bashrc' || lower === '.zshrc' || lower === '.bash_profile') return 'shell'
  const ext = lower.includes('.') ? lower.slice(lower.lastIndexOf('.') + 1) : ''
  return LANGUAGES[ext] ?? 'plaintext'
}

export { monaco }
