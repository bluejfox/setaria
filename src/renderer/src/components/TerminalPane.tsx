import { useEffect, useRef } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'

const THEME = {
  background: '#0d0d0f',
  foreground: '#dcdce0',
  cursor: '#ececef',
  cursorAccent: '#0d0d0f',
  selectionBackground: '#34343c',
  black: '#3a3a40',
  red: '#e06c6c',
  green: '#62b98d',
  yellow: '#d9a441',
  blue: '#7aa2e8',
  magenta: '#c792ea',
  cyan: '#7dc4c4',
  white: '#dcdce0',
  brightBlack: '#6f6f78',
  brightRed: '#f08a8a',
  brightGreen: '#7dd3a8',
  brightYellow: '#eac06a',
  brightBlue: '#9ab8f0',
  brightMagenta: '#dbb0f0',
  brightCyan: '#9ad8d8',
  brightWhite: '#f5f5f7'
}

export function TerminalPane({ tabId, active }: { tabId: string; active: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const termRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const term = new Terminal({
      fontFamily: '"Geist Mono Variable", "SF Mono", ui-monospace, Menlo, monospace',
      fontSize: 12.5,
      lineHeight: 1.35,
      cursorBlink: true,
      cursorStyle: 'bar',
      scrollback: 6000,
      allowProposedApi: true,
      theme: THEME
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(container)
    termRef.current = term
    fitRef.current = fit

    let disposed = false
    const doFit = () => {
      if (disposed) return
      try {
        fit.fit()
        void window.api.terminalResize(tabId, term.cols, term.rows)
      } catch {
        // 容器尚未完成布局
      }
    }

    const dataDisposable = term.onData((data) => void window.api.terminalWrite(tabId, data))
    const unsubscribe = window.api.onTerminalData((payload) => {
      if (payload.id === tabId) term.write(payload.data)
    })
    const observer = new ResizeObserver(() => doFit())
    observer.observe(container)

    requestAnimationFrame(() => {
      doFit()
      void window.api.terminalBuffer(tabId).then((buffer) => {
        if (disposed) return
        if (buffer) term.write(buffer)
        doFit()
        if (active) term.focus()
      })
    })

    return () => {
      disposed = true
      unsubscribe()
      dataDisposable.dispose()
      observer.disconnect()
      term.dispose()
      termRef.current = null
      fitRef.current = null
    }
  }, [tabId])

  useEffect(() => {
    if (!active) return
    const timer = setTimeout(() => {
      try {
        fitRef.current?.fit()
      } catch {
        // ignore
      }
      termRef.current?.focus()
    }, 0)
    return () => clearTimeout(timer)
  }, [active])

  return <div ref={containerRef} className="h-full min-h-0 w-full overflow-hidden bg-[#0d0d0f] px-2 py-1.5" />
}
