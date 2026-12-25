import { useEffect, useRef } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'

// 与 Otty 默认主题 OTTY Dark 的终端配色保持一致。
const THEME = {
  background: '#161822',
  foreground: '#C0C5CE',
  cursor: '#C0C5CE',
  cursorAccent: '#161822',
  selectionBackground: '#C0C5CE',
  selectionForeground: '#161822',
  selectionInactiveBackground: '#C0C5CE',
  black: '#161822',
  red: '#E06C75',
  green: '#98C379',
  yellow: '#E5C07B',
  blue: '#4FA6ED',
  magenta: '#C678DD',
  cyan: '#56B6C2',
  white: '#D1D5DB',
  brightBlack: '#4F5666',
  brightRed: '#FF5C8D',
  brightGreen: '#5AF78E',
  brightYellow: '#F3E488',
  brightBlue: '#5FD8FF',
  brightMagenta: '#FF4081',
  brightCyan: '#2CD4C8',
  brightWhite: '#FFFFFF'
}

export function TerminalPane({ tabId, active }: { tabId: string; active: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const termRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const term = new Terminal({
      fontFamily: '"JetBrainsMono Nerd Font Mono", "JetBrains Mono", "Geist Mono Variable", ui-monospace, Menlo, monospace',
      fontSize: 13,
      lineHeight: 1.3,
      fontWeight: '400',
      fontWeightBold: '700',
      cursorBlink: false,
      cursorStyle: 'block',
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

  return <div ref={containerRef} className="h-full min-h-0 w-full overflow-hidden bg-[#161822] px-4" />
}
