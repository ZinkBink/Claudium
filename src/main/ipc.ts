import { ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { CH } from '../shared/ipc'
import { INTERNAL_PAGES, type DownloadAction, type Suggestion, type UiCommand } from '../shared/types'
import { searchUrl, SEARCH_ENGINES } from '../shared/search-engines'
import { isInternal, toUrl } from '../shared/url'
import type { BrowserWindowCtl } from './browser-window'
import { onPointerLocked, onPointerUnlocked } from './cursor/recentre'
import { callPageApi } from './page-api'
import { registry } from './registry'
import { services } from './services'
import { isBool, isInt, isNum, isOneOf, isRecord, isStr } from './validate'

const DOWNLOAD_ACTIONS: readonly DownloadAction[] = ['open', 'show', 'pause', 'resume', 'cancel', 'remove', 'retry']

/** Validates a UI command's shape. Anything unexpected is dropped. */
export function parseUiCommand(v: unknown): UiCommand | null {
  if (!isRecord(v) || typeof v.t !== 'string') return null
  const id = isInt(v.id, 0)
  const sid = isStr(v.id, 64)
  const xy = isNum(v.x) && isNum(v.y)
  switch (v.t) {
    case 'newTab':
    case 'back':
    case 'forward':
    case 'reload':
    case 'stop':
    case 'home':
    case 'zoomReset':
    case 'findClose':
      return { t: v.t }
    case 'activateTab':
    case 'closeTab':
    case 'muteTab':
    case 'tabMenu':
      return id ? { t: v.t, id: v.id as number } : null
    case 'moveTab':
      return id && isInt(v.index, 0, 10_000) ? { t: 'moveTab', id: v.id as number, index: v.index } : null
    case 'navigate':
      return isStr(v.input, 8192) ? { t: 'navigate', input: v.input } : null
    case 'openUrl':
      return isStr(v.url, 8192) && isBool(v.newTab) ? { t: 'openUrl', url: v.url, newTab: v.newTab } : null
    case 'menu':
      return xy ? { t: 'menu', x: v.x as number, y: v.y as number } : null
    case 'bookmarkFolderMenu':
    case 'bookmarkContextMenu':
      return sid && xy ? { t: v.t, id: v.id as string, x: v.x as number, y: v.y as number } : null
    case 'editBookmark':
      return sid && isStr(v.title, 4096) && isStr(v.parentId, 64)
        ? { t: 'editBookmark', id: v.id as string, title: v.title, parentId: v.parentId }
        : null
    case 'removeBookmark':
      return sid ? { t: 'removeBookmark', id: v.id as string } : null
    case 'setOverlay':
      return isBool(v.open) && isBool(v.focusPage) ? { t: 'setOverlay', open: v.open, focusPage: v.focusPage } : null
    case 'permission':
      return id && isOneOf(v.decision, ['allow', 'block', 'dismiss'] as const)
        ? { t: 'permission', id: v.id as number, decision: v.decision }
        : null
    case 'auth':
      return id && isStr(v.username, 1024) && isStr(v.password, 1024)
        ? { t: 'auth', id: v.id as number, username: v.username, password: v.password }
        : null
    case 'authCancel':
      return id ? { t: 'authCancel', id: v.id as number } : null
    case 'download':
      return sid && isOneOf(v.action, DOWNLOAD_ACTIONS) ? { t: 'download', id: v.id as string, action: v.action } : null
    case 'openPage':
      return isOneOf(v.page, INTERNAL_PAGES) ? { t: 'openPage', page: v.page } : null
    case 'find':
      return isStr(v.text, 1000) && isBool(v.forward) && isBool(v.newSession)
        ? { t: 'find', text: v.text, forward: v.forward, newSession: v.newSession }
        : null
  }
  return null
}

/** The sender must be one of our UI views, from its main frame. */
function uiWindow(e: IpcMainEvent | IpcMainInvokeEvent): BrowserWindowCtl | null {
  if (!e.senderFrame || e.senderFrame.parent !== null) return null
  const w = registry.windowForUi(e.sender)
  return w && w.ownsUi(e.sender) ? w : null
}

function suggest(text: string): Suggestion[] {
  const q = text.trim()
  if (!q) return []
  const { history, bookmarks, settings } = services()
  const engine = settings.data.searchEngine
  const out: Suggestion[] = []
  const direct = toUrl(q)
  out.push(
    direct
      ? { kind: 'url', title: direct, url: direct }
      : { kind: 'search', title: `${q} - ${SEARCH_ENGINES[engine].name} Search`, url: searchUrl(engine, q) }
  )
  const lower = q.toLowerCase()
  const seen = new Set(out.map((s) => s.url))
  for (const b of bookmarks.allUrls()) {
    if (out.length >= 4) break
    if (!seen.has(b.url) && (b.title.toLowerCase().includes(lower) || b.url.toLowerCase().includes(lower))) {
      out.push({ kind: 'bookmark', title: b.title, url: b.url })
      seen.add(b.url)
    }
  }
  for (const h of history.suggest(q, 8)) {
    if (out.length >= 8) break
    if (!seen.has(h.url)) {
      out.push({ kind: 'history', title: h.title, url: h.url })
      seen.add(h.url)
    }
  }
  return out
}

export function registerIpc(): void {
  ipcMain.on(CH.uiCmd, (e, raw: unknown) => {
    const w = uiWindow(e)
    if (!w) return console.warn('[ipc] ui command from unknown sender', e.sender.id)
    const cmd = parseUiCommand(raw)
    if (!cmd) return console.warn('[ipc] rejected ui command', isRecord(raw) ? raw.t : typeof raw)
    w.handleCommand(cmd)
  })

  ipcMain.handle(CH.uiSuggest, (e, text: unknown) => {
    if (!uiWindow(e) || !isStr(text, 2048)) return []
    return suggest(text)
  })

  ipcMain.handle(CH.uiStar, (e) => uiWindow(e)?.starInfo() ?? null)

  // Pointer lock changes from any tab's main frame (the cursor fix).
  ipcMain.on(CH.tabPointer, (e, state: unknown) => {
    const owner = registry.tabFor(e.sender)
    if (!owner || !e.senderFrame || e.senderFrame.parent !== null) return
    if (state === 'locked') onPointerLocked(owner.tab)
    else if (state === 'unlocked') onPointerUnlocked(owner.owner, owner.tab)
  })

  // Calls from claudium:// pages. The tab preload only exposes the API on
  // claudium: documents; this re-checks the sender's actual frame URL.
  ipcMain.handle(CH.pageCall, (e, method: unknown, ...args: unknown[]) => {
    const owner = registry.tabFor(e.sender)
    const frame = e.senderFrame
    if (!owner || !frame || frame.parent !== null || !isInternal(frame.url) || !isStr(method, 64)) {
      throw new Error('not allowed')
    }
    return callPageApi(owner.tab, method, args)
  })
}
