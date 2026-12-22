/// <reference types="vite/client" />
import type { HarnessConsoleApi } from '@shared/types'

declare global {
  interface Window {
    api: HarnessConsoleApi
  }
}

export {}
