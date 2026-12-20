import { app, type Rectangle } from 'electron'
import { NEWTAB_URL, isNavigable } from '../shared/url'
import type { BrowserWindowCtl, WindowInit } from './browser-window'
import { registry } from './registry'
import { services } from './services'
import { JsonFile } from './store'
import { isBool, isInt, isNum, isRecord, isStr } from './validate'

interface SavedWindow {
  bounds: Rectangle
  maximized: boolean
  tabs: { url: string; pinned: boolean }[]
  active: number
}

function reviveWindow(v: unknown): SavedWindow | null {
  if (!isRecord(v) || !isRecord(v.bounds) || !Array.isArray(v.tabs)) return null
  const b = v.bounds
  if (!isNum(b.x) || !isNum(b.y) || !isInt(b.width, 200) || !isInt(b.height, 150)) return null
  const tabs = v.tabs
    .filter((t): t is { url: string; pinned: boolean } => isRecord(t) && isStr(t.url, 8192) && isNavigable(t.url) && isBool(t.pinned))
    .map((t) => ({ url: t.url, pinned: t.pinned }))
  if (!tabs.length) return null
  return {
    bounds: { x: Math.round(b.x), y: Math.round(b.y), width: b.width, height: b.height },
    maximized: isBool(v.maximized) && v.maximized,
    tabs,
    active: isInt(v.active, 0) ? v.active : 0
  }
}

/** Saves open windows/tabs so "Continue where you left off" can restore them. */
class SessionStore {
  private readonly file = new JsonFile('session.json')
  private frozen = false

  private snapshot(): { windows: SavedWindow[] } | undefined {
    const windows = registry.windows().filter((w) => !w.closing)
    // Closing the last window: keep what was saved just before.
    if (!windows.length) return undefined
    return { windows: windows.map((w) => w.snapshot()) }
  }

  changed(): void {
    if (!this.frozen) this.file.write(() => this.snapshot())
  }

  saveNow(): void {
    if (this.frozen) return
    this.file.write(() => this.snapshot())
    this.file.flush()
  }

  /** Stop writing (used while quitting so closing windows one by one doesn't erase them). */
  freeze(): void {
    this.saveNow()
    this.frozen = true
  }

  unfreeze(): void {
    this.frozen = false
  }

  load(): SavedWindow[] {
    const raw = this.file.read()
    if (!isRecord(raw) || !Array.isArray(raw.windows)) return []
    return raw.windows.map(reviveWindow).filter((w): w is SavedWindow => w !== null)
  }
}

export const sessionStore = new SessionStore()

/** Windows to open at startup, from the "On startup" setting. */
export function startupWindows(extraUrls: string[]): WindowInit[] {
  const { settings } = services()
  const extra = extraUrls.map((url) => ({ url, pinned: false }))
  let inits: WindowInit[] = []

  if (settings.data.startup === 'continue') {
    inits = sessionStore.load().map((w) => ({ bounds: w.bounds, maximized: w.maximized, tabs: w.tabs, activeIndex: w.active }))
  } else if (settings.data.startup === 'pages' && settings.data.startupPages.length) {
    inits = [{ tabs: settings.data.startupPages.map((url) => ({ url, pinned: false })) }]
  }
  if (!inits.length) inits = [{ tabs: extra.length ? [] : [{ url: NEWTAB_URL, pinned: false }] }]

  if (extra.length) {
    const last = inits[inits.length - 1]!
    last.tabs = [...last.tabs, ...extra]
    last.activeIndex = last.tabs.length - 1
  }
  return inits
}

/** Exit from the menu: save every window first, then close them all. */
export function quitApp(): void {
  sessionStore.freeze()
  const windows: BrowserWindowCtl[] = registry.windows()
  if (!windows.length) app.quit()
  for (const w of windows) w.win.close()
}
