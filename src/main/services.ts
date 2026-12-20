import type { Session } from 'electron'
import type { BookmarkStore } from './bookmarks'
import type { DownloadManager } from './downloads'
import type { HistoryStore } from './history'
import type { PermissionManager } from './permissions'
import type { SettingsStore } from './settings'
import type { ZoomStore } from './zoom'

/** App-wide singletons, created once in index.ts after `app.whenReady()`. */
export interface Services {
  session: Session
  settings: SettingsStore
  history: HistoryStore
  bookmarks: BookmarkStore
  downloads: DownloadManager
  permissions: PermissionManager
  zoom: ZoomStore
  /** Time the app started; the downloads panel only shows this session's downloads. */
  startedAt: number
}

let current: Services | null = null

export function initServices(s: Services): void {
  current = s
}

export function services(): Services {
  if (!current) throw new Error('services() used before initServices()')
  return current
}
