import type { WebContents } from 'electron'
import type { BrowserWindowCtl } from './browser-window'
import type { Tab } from './tab'

/**
 * Knows which webContents belong to Claudium and to which window.
 * The IPC guard uses this to reject messages from anything unknown.
 */
const windows = new Set<BrowserWindowCtl>()
const tabs = new Map<number, { tab: Tab; owner: BrowserWindowCtl }>()
const uiViews = new Map<number, BrowserWindowCtl>()

export const registry = {
  addWindow(w: BrowserWindowCtl): void {
    windows.add(w)
  },
  removeWindow(w: BrowserWindowCtl): void {
    windows.delete(w)
    for (const [id, owner] of uiViews) if (owner === w) uiViews.delete(id)
  },
  windows(): BrowserWindowCtl[] {
    return [...windows]
  },
  lastFocused(): BrowserWindowCtl | null {
    let best: BrowserWindowCtl | null = null
    for (const w of windows) if (!w.closing && (!best || w.lastFocus > best.lastFocus)) best = w
    return best
  },

  addTab(tab: Tab, owner: BrowserWindowCtl): void {
    tabs.set(tab.id, { tab, owner })
  },
  removeTab(tab: Tab): void {
    tabs.delete(tab.id)
  },
  tabFor(wc: WebContents | null | undefined): { tab: Tab; owner: BrowserWindowCtl } | null {
    return wc ? (tabs.get(wc.id) ?? null) : null
  },
  allTabs(): Tab[] {
    return [...tabs.values()].map((t) => t.tab)
  },

  addUiView(wc: WebContents, owner: BrowserWindowCtl): void {
    uiViews.set(wc.id, owner)
  },
  windowForUi(wc: WebContents): BrowserWindowCtl | null {
    return uiViews.get(wc.id) ?? null
  }
}
