import type { BrowserWindowCtl } from './browser-window'

export interface ClosedTab {
  url: string
  pinned: boolean
  index: number
  owner: WeakRef<BrowserWindowCtl>
}

const MAX = 25
const stack: ClosedTab[] = []

/** Recently closed tabs for Ctrl+Shift+T (most recent last). */
export const closedTabs = {
  push(entry: ClosedTab): void {
    stack.push(entry)
    if (stack.length > MAX) stack.shift()
  },
  pop(): ClosedTab | undefined {
    return stack.pop()
  },
  get size(): number {
    return stack.length
  }
}
