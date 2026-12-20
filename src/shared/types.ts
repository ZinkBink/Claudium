// Types shared by the main process, preloads and renderer pages.
// Keep this file free of runtime code that depends on Node or the DOM.

export type TabId = number

export interface TabInfo {
  id: TabId
  title: string
  url: string
  favicon: string | null
  loading: boolean
  audible: boolean
  muted: boolean
  pinned: boolean
}

export type Security = 'secure' | 'insecure' | 'internal' | 'file' | 'none'

export interface NavState {
  /** Text for the omnibox ('' on the New Tab page). */
  url: string
  canGoBack: boolean
  canGoForward: boolean
  loading: boolean
  bookmarked: boolean
  zoomPercent: number
  security: Security
}

// ---- Bookmarks -------------------------------------------------------------

export interface BookmarkUrl {
  id: string
  type: 'url'
  title: string
  url: string
  added: number
}

export interface BookmarkFolder {
  id: string
  type: 'folder'
  title: string
  added: number
  children: BookmarkNode[]
}

export type BookmarkNode = BookmarkUrl | BookmarkFolder

/** The two fixed roots, with ids 'bar' and 'other'. */
export interface BookmarkRoots {
  bar: BookmarkFolder
  other: BookmarkFolder
}

/** A bookmarks-bar item as sent to the UI (urls carry a favicon if known). */
export type BarItem =
  | { id: string; type: 'url'; title: string; url: string; favicon: string | null }
  | { id: string; type: 'folder'; title: string }

export interface FolderChoice {
  id: string
  /** Indented path for display, e.g. "Bookmarks bar / Games". */
  label: string
}

export interface StarInfo {
  bookmark: BookmarkUrl
  parentId: string
  folders: FolderChoice[]
  created: boolean
}

// ---- History & downloads ---------------------------------------------------

export interface HistoryEntry {
  url: string
  title: string
  lastVisit: number
  visitCount: number
  favicon?: string
}

export type DownloadState = 'progressing' | 'paused' | 'completed' | 'cancelled' | 'interrupted'
export type DownloadAction = 'open' | 'show' | 'pause' | 'resume' | 'cancel' | 'remove' | 'retry'

export interface DownloadInfo {
  id: string
  url: string
  filename: string
  path: string
  state: DownloadState
  received: number
  total: number
  started: number
}

// ---- Settings ---------------------------------------------------------------

export type SearchEngineId = 'google' | 'bing' | 'duckduckgo' | 'ecosia' | 'yahoo'
export type StartupMode = 'newtab' | 'continue' | 'pages'
export const STARTUP_MODES: readonly StartupMode[] = ['newtab', 'continue', 'pages']

export type CursorSiteRule = 'always' | 'never'
export const CURSOR_SITE_RULES: readonly CursorSiteRule[] = ['always', 'never']

export interface Settings {
  searchEngine: SearchEngineId
  startup: StartupMode
  startupPages: string[]
  /** '' means the New Tab page. */
  homepage: string
  showHomeButton: boolean
  showBookmarksBar: boolean
  /** Recentre the cursor when a game releases the mouse (pointer lock ends). */
  cursorRecentre: boolean
  /** Per-site overrides, keyed by cursorSiteKey(url). */
  cursorSites: Record<string, CursorSiteRule>
}

// ---- Permissions ------------------------------------------------------------

export type PermissionDecision = 'allow' | 'block'
/** origin -> permission key -> decision */
export type SitePermissions = Record<string, Record<string, PermissionDecision>>

export interface PermissionPrompt {
  id: number
  origin: string
  keys: string[]
}

export interface AuthPrompt {
  id: number
  host: string
  realm: string
  isProxy: boolean
}

// ---- Omnibox ------------------------------------------------------------------

export interface Suggestion {
  kind: 'search' | 'url' | 'history' | 'bookmark'
  title: string
  url: string
}

// ---- UI view <-> main -----------------------------------------------------------

export type InternalPage = 'settings' | 'history' | 'bookmarks' | 'downloads' | 'about'
export const INTERNAL_PAGES: readonly InternalPage[] = ['settings', 'history', 'bookmarks', 'downloads', 'about']

export interface UiState {
  tabs: TabInfo[]
  activeId: TabId | null
  nav: NavState
  bookmarksBar: BarItem[]
  showBookmarksBar: boolean
  showHomeButton: boolean
  fullscreen: boolean
  downloads: DownloadInfo[]
}

/** Commands the UI (and find bar) view may send. Validated in main/ipc.ts. */
export type UiCommand =
  | { t: 'newTab' }
  | { t: 'activateTab'; id: TabId }
  | { t: 'closeTab'; id: TabId }
  | { t: 'moveTab'; id: TabId; index: number }
  | { t: 'muteTab'; id: TabId }
  | { t: 'tabMenu'; id: TabId }
  | { t: 'navigate'; input: string }
  | { t: 'openUrl'; url: string; newTab: boolean }
  | { t: 'back' }
  | { t: 'forward' }
  | { t: 'reload' }
  | { t: 'stop' }
  | { t: 'home' }
  | { t: 'zoomReset' }
  | { t: 'menu'; x: number; y: number }
  | { t: 'bookmarkFolderMenu'; id: string; x: number; y: number }
  | { t: 'bookmarkContextMenu'; id: string; x: number; y: number }
  | { t: 'editBookmark'; id: string; title: string; parentId: string }
  | { t: 'removeBookmark'; id: string }
  | { t: 'setOverlay'; open: boolean; focusPage: boolean }
  | { t: 'permission'; id: number; decision: PermissionDecision | 'dismiss' }
  | { t: 'auth'; id: number; username: string; password: string }
  | { t: 'authCancel'; id: number }
  | { t: 'download'; id: string; action: DownloadAction }
  | { t: 'openPage'; page: InternalPage }
  | { t: 'find'; text: string; forward: boolean; newSession: boolean }
  | { t: 'findClose' }

/** Events main sends to the UI and find views. */
export type UiEvent =
  | { t: 'state'; state: UiState }
  | { t: 'focusOmnibox' }
  | { t: 'openStar' }
  | { t: 'closePopups' }
  | { t: 'permissionPrompt'; prompt: PermissionPrompt | null }
  | { t: 'authPrompt'; prompt: AuthPrompt | null }
  | { t: 'findFocus' }
  | { t: 'findAgain'; forward: boolean }
  | { t: 'findResult'; active: number; matches: number }

// ---- Internal pages (claudium://) <-> main --------------------------------------

export type ClearRange = 'hour' | 'day' | 'week' | 'month' | 'all'
export const CLEAR_RANGES: readonly ClearRange[] = ['hour', 'day', 'week', 'month', 'all']

export interface ClearDataOptions {
  range: ClearRange
  history: boolean
  downloads: boolean
  cookies: boolean
  cache: boolean
}

export interface Versions {
  app: string
  electron: string
  chrome: string
  node: string
  v8: string
}

export type PageTopic = 'settings' | 'history' | 'bookmarks' | 'downloads' | 'permissions'

/**
 * API available to claudium:// pages only (window.claudium).
 * Every method is validated again in main/page-api.ts.
 */
export interface PageApi {
  getSettings(): Promise<Settings>
  setSettings(patch: Partial<Settings>): Promise<Settings>
  queryHistory(text: string, limit: number, offset: number): Promise<HistoryEntry[]>
  removeHistory(urls: string[]): Promise<void>
  topSites(count: number): Promise<HistoryEntry[]>
  getBookmarks(): Promise<BookmarkRoots>
  addBookmark(parentId: string, title: string, url: string): Promise<void>
  addFolder(parentId: string, title: string): Promise<void>
  updateBookmark(id: string, title: string, url: string | null): Promise<void>
  moveBookmark(id: string, parentId: string, index: number): Promise<void>
  removeBookmark(id: string): Promise<void>
  getDownloads(): Promise<DownloadInfo[]>
  downloadAction(id: string, action: DownloadAction): Promise<void>
  clearDownloads(): Promise<void>
  getPermissions(): Promise<SitePermissions>
  setPermission(origin: string, key: string, decision: PermissionDecision | null): Promise<void>
  clearBrowsingData(options: ClearDataOptions): Promise<void>
  getVersions(): Promise<Versions>
  navigate(input: string): Promise<void>
  proceedCertError(url: string): Promise<void>
}

export interface PageBridge extends PageApi {
  onChanged(callback: (topic: PageTopic) => void): void
}
