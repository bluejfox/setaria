import { useCallback, useEffect, useRef, useState } from 'react'
import Editor from '@monaco-editor/react'
import type { IDisposable, editor as MonacoEditor } from 'monaco-editor'
import { AlertTriangle, CodeXml, ExternalLink, Eye, Loader2, Pencil, RefreshCw, RotateCcw, Save } from 'lucide-react'
import type { FilePreviewResult } from '@shared/types'
import type { FileTabState } from '@/store'
import { formatBytes, relativeTo } from '@/lib/format'
import { languageForPath, monaco } from '@/lib/monaco'
import { MarkdownPreview } from './MarkdownPreview'
import { MarkdownEditor } from './MarkdownEditor'

type SaveStatus = 'loading' | 'saved' | 'dirty' | 'saving' | 'conflict' | 'error'
type MarkdownMode = 'preview' | 'edit' | 'source'

const STATUS_LABEL: Record<SaveStatus, string> = {
  loading: '加载中',
  saved: '已保存',
  dirty: '未保存',
  saving: '保存中…',
  conflict: '磁盘已修改',
  error: '保存失败'
}

export function FilePane({ tab }: { tab: FileTabState }) {
  const [preview, setPreview] = useState<FilePreviewResult | null>(null)
  const [value, setValue] = useState('')
  const [status, setStatus] = useState<SaveStatus>('loading')
  const [error, setError] = useState('')
  const isMarkdown = /\.mdx?$/i.test(tab.path)
  const [markdownMode, setMarkdownMode] = useState<MarkdownMode>(() => (isMarkdown ? 'preview' : 'source'))
  const valueRef = useRef('')
  const savedRef = useRef('')
  const mtimeRef = useRef<number | undefined>(undefined)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const savingRef = useRef(false)
  const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null)
  const disposablesRef = useRef<IDisposable[]>([])
  const saveNowRef = useRef<(overwrite?: boolean) => Promise<void>>(async () => undefined)

  const scrollToTop = useCallback(() => {
    editorRef.current?.setScrollTop(0)
    editorRef.current?.setPosition({ lineNumber: 1, column: 1 })
  }, [])

  const load = useCallback(async () => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current)
      saveTimerRef.current = null
    }
    setStatus('loading')
    setError('')
    try {
      const res = await window.api.readFilePreview(tab.path)
      setPreview(res)
      if (res.ok && res.kind === 'text') {
        const content = res.content ?? ''
        setValue(content)
        valueRef.current = content
        savedRef.current = content
        mtimeRef.current = res.mtimeMs
        setStatus('saved')
        scrollToTop()
      } else {
        mtimeRef.current = res.mtimeMs
        setStatus(res.ok ? 'saved' : 'error')
        if (!res.ok) setError(res.error || '无法预览该文件')
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      setPreview({ ok: false, kind: 'error', error: message })
      setStatus('error')
      setError(message)
    }
  }, [tab.path, scrollToTop])

  const saveNow = useCallback(
    async (overwrite = false) => {
      if (savingRef.current) return
      const content = valueRef.current
      if (!overwrite && content === savedRef.current) return
      savingRef.current = true
      setStatus('saving')
      try {
        const result = await window.api.writeFileText(tab.path, content, overwrite ? undefined : mtimeRef.current)
        if (result.ok) {
          savedRef.current = content
          mtimeRef.current = result.mtimeMs
          setPreview((prev) => (prev ? { ...prev, size: content.length, mtimeMs: result.mtimeMs } : prev))
          if (valueRef.current === content) setStatus('saved')
          else {
            setStatus('dirty')
            scheduleSave()
          }
          setError('')
        } else if (result.conflict) {
          setStatus('conflict')
          setError('文件已在磁盘上被修改。请选择重新加载或覆盖磁盘内容。')
        } else {
          setStatus('error')
          setError(result.error || '保存失败')
        }
      } catch (err) {
        setStatus('error')
        setError(err instanceof Error ? err.message : String(err))
      } finally {
        savingRef.current = false
      }
    },
    [tab.path]
  )
  saveNowRef.current = saveNow

  const scheduleSave = useCallback(() => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null
      void saveNowRef.current()
    }, 800)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    setMarkdownMode(/\.mdx?$/i.test(tab.path) ? 'preview' : 'source')
  }, [tab.path])

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
      for (const disposable of disposablesRef.current) disposable.dispose()
      disposablesRef.current = []
      if (valueRef.current !== savedRef.current) {
        void window.api.writeFileText(tab.path, valueRef.current, mtimeRef.current).catch(() => undefined)
      }
    }
  }, [tab.path])

  const handleChange = (next: string | undefined) => {
    const content = next ?? ''
    setValue(content)
    valueRef.current = content
    if (content !== savedRef.current) {
      setStatus((prev) => (prev === 'conflict' || prev === 'error' ? prev : 'dirty'))
      scheduleSave()
    }
  }

  const handleMount = (editor: MonacoEditor.IStandaloneCodeEditor) => {
    editorRef.current = editor
    for (const disposable of disposablesRef.current) disposable.dispose()
    disposablesRef.current = [
      editor.onDidBlurEditorText(() => {
        if (saveTimerRef.current) {
          clearTimeout(saveTimerRef.current)
          saveTimerRef.current = null
        }
        void saveNowRef.current()
      })
    ]
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => void saveNowRef.current())
  }

  const isText = preview?.ok && preview.kind === 'text'

  return (
    <div className="flex h-full min-h-0 flex-col bg-panel">
      <div className="flex h-8 shrink-0 items-center gap-2 border-b border-line px-3 text-[11px] text-faint">
        <span className="min-w-0 flex-1 truncate font-mono" title={tab.path}>
          {relativeTo(tab.path, tab.cwd)}
        </span>
        {isText && isMarkdown && (
          <div className="flex shrink-0 items-center gap-0.5 rounded-md border border-line bg-frame p-0.5">
            <button
              className={`flex h-5 w-6 items-center justify-center rounded transition-colors ${
                markdownMode === 'preview' ? 'bg-hover text-ink' : 'text-faint hover:text-ink'
              }`}
              title="预览"
              onClick={() => setMarkdownMode('preview')}
            >
              <Eye size={12} />
            </button>
            <button
              className={`flex h-5 w-6 items-center justify-center rounded transition-colors ${
                markdownMode === 'edit' ? 'bg-hover text-ink' : 'text-faint hover:text-ink'
              }`}
              title="富文本编辑"
              onClick={() => setMarkdownMode('edit')}
            >
              <Pencil size={12} />
            </button>
            <button
              className={`flex h-5 w-6 items-center justify-center rounded transition-colors ${
                markdownMode === 'source' ? 'bg-hover text-ink' : 'text-faint hover:text-ink'
              }`}
              title="源码"
              onClick={() => setMarkdownMode('source')}
            >
              <CodeXml size={13} />
            </button>
          </div>
        )}
        {isText && (
          <span
            className={`shrink-0 ${
              status === 'conflict' || status === 'error'
                ? 'text-bad'
                : status === 'saved'
                  ? 'text-faint'
                  : 'text-warn'
            }`}
          >
            {STATUS_LABEL[status]}
          </span>
        )}
        {preview?.size !== undefined && <span className="shrink-0 tabular-nums">{formatBytes(preview.size)}</span>}
        {isText && (
          <button
            className="rounded p-1 transition-colors hover:bg-hover hover:text-ink"
            title="立即保存 (⌘S)"
            onClick={() => void saveNowRef.current()}
          >
            <Save size={12} />
          </button>
        )}
        <button
          className="rounded p-1 transition-colors hover:bg-hover hover:text-ink"
          title="重新从磁盘加载"
          onClick={() => void load()}
        >
          <RefreshCw size={12} className={status === 'loading' ? 'animate-spin' : ''} />
        </button>
        <button
          className="rounded p-1 transition-colors hover:bg-hover hover:text-ink"
          title="用系统默认应用打开"
          onClick={() => void window.api.openPath(tab.path)}
        >
          <ExternalLink size={12} />
        </button>
      </div>
      {isText && status === 'conflict' && (
        <div className="flex shrink-0 items-center gap-2 border-b border-bad/30 bg-bad/10 px-3 py-2 text-[11.5px] text-bad">
          <AlertTriangle size={13} className="shrink-0" />
          <span className="min-w-0 flex-1">文件已在磁盘上被修改。</span>
          <button
            className="inline-flex h-6 items-center gap-1 rounded border border-line px-2 text-[11px] text-muted hover:bg-hover hover:text-ink"
            onClick={() => void load()}
          >
            <RotateCcw size={11} />
            重新加载
          </button>
          <button
            className="inline-flex h-6 items-center gap-1 rounded border border-bad/40 px-2 text-[11px] text-bad hover:bg-bad/15"
            onClick={() => void saveNowRef.current(true)}
          >
            覆盖磁盘
          </button>
        </div>
      )}
      {isText && status === 'error' && error && (
        <div className="shrink-0 border-b border-bad/30 bg-bad/10 px-3 py-2 text-[11.5px] text-bad">{error}</div>
      )}
      <div className="min-h-0 flex-1 overflow-hidden">
        {status === 'loading' ? (
          <div className="flex h-full items-center justify-center gap-1.5 text-[12px] text-faint">
            <Loader2 size={13} className="animate-spin" />
            正在读取文件…
          </div>
        ) : isText && isMarkdown && markdownMode === 'preview' ? (
          <div className="h-full overflow-auto px-6 py-5">
            <MarkdownPreview content={value} filePath={tab.path} />
          </div>
        ) : isText && isMarkdown && markdownMode === 'edit' ? (
          <MarkdownEditor key={tab.path} content={value} onChange={handleChange} />
        ) : isText ? (
          <Editor
            key={tab.path}
            height="100%"
            value={value}
            language={languageForPath(tab.path)}
            theme="setaria-dark"
            onChange={handleChange}
            onMount={handleMount}
            options={{
              automaticLayout: true,
              fontFamily: '"Geist Mono Variable", "SF Mono", ui-monospace, Menlo, monospace',
              fontSize: 12.5,
              lineHeight: 20,
              minimap: { enabled: false },
              wordWrap: 'on',
              scrollBeyondLastLine: false,
              smoothScrolling: true,
              padding: { top: 8, bottom: 8 },
              tabSize: 2,
              renderLineHighlight: 'line',
              scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
              fixedOverflowWidgets: true,
              stickyScroll: { enabled: false }
            }}
          />
        ) : preview?.kind === 'image' && preview.dataUrl ? (
          <div className="flex h-full items-center justify-center overflow-auto p-4">
            <img
              src={preview.dataUrl}
              alt={tab.title}
              className="max-h-full max-w-full rounded border border-line bg-[#0d0d0f] object-contain"
            />
          </div>
        ) : preview?.kind === 'pdf' && preview.dataUrl ? (
          <iframe src={preview.dataUrl} title={tab.title} className="h-full w-full border-0 bg-white" />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
            <div className="text-[12.5px] text-muted">{preview?.error || '无法预览该文件'}</div>
            <button
              className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2.5 text-[12px] text-muted transition-colors hover:bg-hover hover:text-ink"
              onClick={() => void window.api.openPath(tab.path)}
            >
              <ExternalLink size={12} />
              用系统默认应用打开
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
