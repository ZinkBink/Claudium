import type { UiApi } from '../preload/ui'
import type { PageBridge } from '../shared/types'

declare global {
  interface Window {
    /** Only in Claudium's UI views. */
    claudiumUi: UiApi
    /** Only on claudium:// pages. */
    claudium: PageBridge
  }
}

export {}
