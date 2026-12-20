import {
  BaseWindow,
  WebContentsView,
  nativeTheme,
  screen,
  type ContextMenuParams,
  type Input,
  type Rectangle,
  type WebContents
} from 'electron'
import { FIND_H, FIND_W, chromeHeight } from '../shared/layout'
import type {
  AuthPrompt,
  BarItem,
  InternalPage,
  NavState,
  PermissionDecision,
  StarInfo,
  UiCommand,
  UiEvent,
  UiState
} from '../shared/types'
import { NEWTAB_URL, displayUrl, hostOf, isNavigable, resolveInput, securityOf } from '../shared/url'
import { CH } from '../shared/ipc'
import { closedTabs } from './closed-tabs'
import * as menus from './menus'
import { isUiDocument, loadRendererPage, preloadPath, windowIcon } from './paths'
import type { PromptResult } from './permissions'
import { registry } from './registry'
import { services } from './services'
import { sessionStore } from './session-restore'
import { matchShortcut, type ShortcutAction } from './shortcuts'
import { Tab, type OpenTabOptions, type TabHost } from './tab'
import { nextZoom } from './zoom'

export interface WindowInit {
  bounds?: Rectangle
  maximized?: boolean
  tabs: { url: string; pinned: boolean }[]
  activeIndex?: number
}

interface PendingPermission {
  id: number
  tabId: number
  origin: string
  keys: string[]
  resolve: (r: PromptResult) => void
}

interface PendingAuth {
  prompt: AuthPrompt
  tabId: number
  callback: (username?: string, password?: string) => void
}

let nextPromptId = 1

function frameColors(): { color: string; symbolColor: string } {
  return nativeTheme.shouldUseDarkColors
    ? { color: '#202124', symbolColor: '#e8eaed' }
    : { color: '#dee1e6', symbolColor: '#202124' }
}

/** Returns saved bounds only if they're still on a connected display. */
function visibleBounds(b: Rectangle | undefined): Rectangle | undefined {
  if (!b) return undefined
  const onScreen = screen.getAllDisplays().some((d) => {
    const a = d.workArea
    return b.x < a.x + a.width - 50 && b.x + b.width > a.x + 50 && b.y >= a.y - 10 && b.y < a.y + a.height - 50
  })
  return onScreen ? b : undefined
}

export class BrowserWindowCtl implements TabHost {
  readonly win: BaseWindow
  readonly ui: WebContentsView
  readonly findView: WebContentsView
  tabs: Tab[] = []
  activeId: number | null = null
  closing = false
  lastFocus = Date.now()

  private overlayOpen = false
  private findOpen = false
  private fullscreenByPage = false
  private statePending = false
  private permissions: PendingPermission[] = []
  private auths: PendingAuth[] = []
  private readonly unsubscribe: (() => void)[] = []

  constructor(init: WindowInit) {
    const bounds = visibleBounds(init.bounds)
    this.win = new BaseWindow({
      ...(bounds ?? { width: 1280, height: 820 }),
      minWidth: 480,
      minHeight: 320,
      title: 'Claudium',
      show: false,
      backgroundColor: frameColors().color,
      titleBarStyle: 'hidden',
      titleBarOverlay: { ...frameColors(), height: 40 },
      icon: windowIcon
    })

    this.ui = this.makeUiView('ui/index.html')
    this.findView = this.makeUiView('ui/find.html')
    this.ui.setBackgroundColor('#00000000')
    this.findView.setBackgroundColor('#00000000')
    this.win.contentView.addChildView(this.ui)

    this.ui.webContents.on('did-finish-load', () => {
      this.pushStateNow()
      if (!this.win.isVisible()) this.win.show()
    })
    // Show even if the UI is slow to load.
    setTimeout(() => !this.win.isDestroyed() && !this.win.isVisible() && this.win.show(), 1500)

    registry.addWindow(this)
    this.wireWindow()
    if (init.maximized) this.win.maximize()

    const tabs = init.tabs.length ? init.tabs : [{ url: NEWTAB_URL, pinned: false }]
    const active = Math.min(Math.max(init.activeIndex ?? 0, 0), tabs.length - 1)
    tabs.forEach((t, i) => this.createTab(t.url, { pinned: t.pinned, background: i !== active }))
    const activeTab = this.tabs[active]
    if (activeTab) this.activate(activeTab.id)
    this.layout()
  }

  // ---- setup -------------------------------------------------------------------

  private makeUiView(rel: string): WebContentsView {
    const view = new WebContentsView({
      webPreferences: {
        preload: preloadPath('ui'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webviewTag: false
      }
    })
    const wc = view.webContents
    registry.addUiView(wc, this)
    wc.on('will-navigate', (e) => {
      if (!isUiDocument(e.url, rel)) e.preventDefault()
    })
    wc.setWindowOpenHandler(() => ({ action: 'deny' }))
    wc.on('before-input-event', (e, input) => {
      if (this.runShortcut(input)) e.preventDefault()
    })
    void loadRendererPage(wc, rel)
    return view
  }

  private wireWindow(): void {
    const w = this.win
    const relayout = (): void => {
      this.layout()
      sessionStore.changed()
    }
    w.on('resize', relayout)
    w.on('move', () => sessionStore.changed())
    w.on('maximize', relayout)
    w.on('unmaximize', relayout)
    w.on('enter-full-screen', () => {
      this.layout()
      this.pushState()
    })
    w.on('leave-full-screen', () => {
      this.fullscreenByPage = false
      this.layout()
      this.pushState()
    })
    w.on('focus', () => {
      this.lastFocus = Date.now()
      if (!this.overlayOpen) this.activeTab()?.wc.focus()
    })
    w.on('close', (e) => {
      if (this.tabs.length === 0) return
      e.preventDefault()
      if (this.closing) return
      if (registry.windows().filter((x) => !x.closing).length === 1) sessionStore.saveNow()
      this.closing = true
      for (const t of [...this.tabs]) t.close()
    })
    w.on('closed', () => {
      for (const t of this.tabs) t.destroyNow()
      for (const u of this.unsubscribe) u()
      this.ui.webContents.close()
      this.findView.webContents.close()
      registry.removeWindow(this)
    })

    const theme = (): void => {
      w.setBackgroundColor(frameColors().color)
      w.setTitleBarOverlay({ ...frameColors(), height: 40 })
    }
    nativeTheme.on('updated', theme)
    this.unsubscribe.push(() => nativeTheme.off('updated', theme))

    const s = services()
    this.unsubscribe.push(
      s.bookmarks.changed.on(() => this.pushState()),
      s.downloads.changed.on(() => this.pushState()),
      s.settings.changed.on(() => {
        this.layout()
        this.pushState()
      })
    )
  }

  // ---- layout ------------------------------------------------------------------

  private get chromeHidden(): boolean {
    return this.win.isFullScreen()
  }

  layout(): void {
    if (this.win.isDestroyed()) return
    const [width = 0, height = 0] = this.win.getContentSize()
    const top = this.chromeHidden ? 0 : chromeHeight(services().settings.data.showBookmarksBar)
    this.ui.setVisible(!this.chromeHidden)
    this.ui.setBounds({ x: 0, y: 0, width, height: this.overlayOpen ? height : top })
    this.activeTab()?.view.setBounds({ x: 0, y: top, width, height: Math.max(0, height - top) })
    this.findView.setBounds({ x: Math.max(0, width - FIND_W - 16), y: top, width: Math.min(FIND_W, width), height: FIND_H })
  }

  // ---- tabs --------------------------------------------------------------------

  activeTab(): Tab | null {
    return this.tabs.find((t) => t.id === this.activeId) ?? null
  }

  tab(id: number): Tab | null {
    return this.tabs.find((t) => t.id === id) ?? null
  }

  private indexOf(id: number): number {
    return this.tabs.findIndex((t) => t.id === id)
  }

  private pinnedCount(except?: Tab): number {
    return this.tabs.filter((t) => t.pinned && t !== except).length
  }

  /** Keeps pinned tabs before unpinned ones. */
  private clampIndex(tab: Tab, index: number): number {
    const pinned = this.pinnedCount(tab)
    const others = this.tabs.filter((t) => t !== tab).length
    return tab.pinned ? Math.min(Math.max(index, 0), pinned) : Math.min(Math.max(index, pinned), others)
  }

  createTab(url: string, opts: { background?: boolean; pinned?: boolean; index?: number; openerId?: number } = {}): Tab {
    const tab = new Tab(this, !!opts.pinned)
    registry.addTab(tab, this)
    let index = opts.index ?? this.tabs.length
    if (opts.openerId !== undefined) {
      const opener = this.indexOf(opts.openerId)
      if (opener >= 0) index = opener + 1
    }
    this.tabs.splice(this.clampIndex(tab, index), 0, tab)
    tab.load(url)
    if (!opts.background || this.activeId === null) this.activate(tab.id)
    this.changed()
    return tab
  }

  activate(id: number): void {
    const tab = this.tab(id)
    if (!tab) return
    const prev = this.activeTab()
    if (prev && prev !== tab) this.win.contentView.removeChildView(prev.view)
    if (prev !== tab) {
      this.closeFind()
      this.activeId = id
      // Index 0 keeps tab content below the UI and find views.
      this.win.contentView.addChildView(tab.view, 0)
    }
    this.layout()
    if (tab.url.startsWith(NEWTAB_URL)) this.focusOmnibox()
    else if (!this.overlayOpen) tab.wc.focus()
    this.showNextPermission()
    this.showNextAuth()
    this.changed()
  }

  private moveTab(id: number, index: number): void {
    const from = this.indexOf(id)
    const tab = this.tabs[from]
    if (!tab) return
    this.tabs.splice(from, 1)
    this.tabs.splice(this.clampIndex(tab, index), 0, tab)
    this.changed()
  }

  setPinned(tab: Tab, pinned: boolean): void {
    const from = this.indexOf(tab.id)
    if (from < 0 || tab.pinned === pinned) return
    this.tabs.splice(from, 1)
    tab.pinned = pinned
    this.tabs.splice(this.pinnedCount(tab), 0, tab)
    this.changed()
  }

  closeTabs(list: Tab[]): void {
    for (const t of list) t.close()
  }

  reopenClosed(): void {
    const entry = closedTabs.pop()
    if (!entry) return
    const owner = entry.owner.deref()
    const target = owner && !owner.closing && !owner.win.isDestroyed() ? owner : this
    target.createTab(entry.url, { pinned: entry.pinned, index: entry.index })
    target.win.focus()
  }

  /** Opens a claudium:// page, switching to it if it's already open (like Chrome). */
  openInternal(page: InternalPage, hash = ''): void {
    const base = `claudium://${page}/`
    const existing = this.tabs.find((t) => t.url.startsWith(base))
    if (existing) {
      if (hash) existing.load(base + hash)
      this.activate(existing.id)
      return
    }
    const active = this.activeTab()
    if (active?.url.startsWith(NEWTAB_URL)) active.load(base + hash)
    else this.createTab(base + hash)
  }

  goHome(tab: Tab | null = this.activeTab()): void {
    tab?.load(services().settings.data.homepage || NEWTAB_URL)
  }

  zoomBy(tab: Tab, direction: 1 | -1): void {
    this.setZoom(tab, nextZoom(Math.round(tab.wc.getZoomFactor() * 100), direction))
  }

  private setZoom(tab: Tab, percent: number): void {
    tab.wc.setZoomFactor(percent / 100)
    services().zoom.set(hostOf(tab.url), percent)
    this.pushState()
  }

  // ---- TabHost ---------------------------------------------------------------------

  tabChanged(tab: Tab): void {
    if (tab.id === this.activeId) this.win.setTitle(`${tab.info().title} - Claudium`)
    this.changed()
  }

  tabNavigating(tab: Tab): void {
    this.dismissPrompts(tab.id)
  }

  tabDestroyed(tab: Tab): void {
    const index = this.indexOf(tab.id)
    registry.removeTab(tab)
    this.dismissPrompts(tab.id)
    if (index < 0) return
    if (!this.closing && !tab.url.startsWith(NEWTAB_URL)) {
      closedTabs.push({ url: tab.persistUrl, pinned: tab.pinned, index, owner: new WeakRef(this) })
    }
    this.tabs.splice(index, 1)
    if (this.activeId === tab.id) {
      if (!this.win.isDestroyed()) this.win.contentView.removeChildView(tab.view)
      this.activeId = null
      const next = this.tabs[index] ?? this.tabs[index - 1]
      if (next) this.activate(next.id)
    }
    if (this.tabs.length === 0) {
      if (!this.win.isDestroyed()) this.win.close()
      return
    }
    this.changed()
  }

  unloadCancelled(): void {
    // The user chose to stay on a page while closing the window: keep it open.
    this.closing = false
    sessionStore.unfreeze()
  }

  openTab(url: string, opts: OpenTabOptions): void {
    this.createTab(url, opts)
  }

  setHtmlFullscreen(_tab: Tab, on: boolean): void {
    if (on && !this.win.isFullScreen()) {
      this.fullscreenByPage = true
      this.win.setFullScreen(true)
    } else if (!on && this.fullscreenByPage) {
      this.fullscreenByPage = false
      this.win.setFullScreen(false)
    }
  }

  findResult(tab: Tab, active: number, matches: number): void {
    if (tab.id === this.activeId) this.sendFind({ t: 'findResult', active, matches })
  }

  showContextMenu(tab: Tab, params: ContextMenuParams): void {
    menus.showPageMenu(this, tab, params)
  }

  // ---- shortcuts ---------------------------------------------------------------------

  runShortcut(input: Input): boolean {
    const action = matchShortcut(input)
    if (!action) return false
    this.runAction(action)
    return true
  }

  runAction(action: ShortcutAction): void {
    const tab = this.activeTab()
    if (typeof action === 'object') {
      const t = this.tabs[action.tab]
      if (t) this.activate(t.id)
      return
    }
    const cycle = (step: number): void => {
      const i = this.indexOf(this.activeId ?? -1)
      const t = this.tabs[(i + step + this.tabs.length) % this.tabs.length]
      if (t) this.activate(t.id)
    }
    switch (action) {
      case 'newTab': this.createTab(NEWTAB_URL); break
      case 'newWindow': openWindow({ tabs: [] }); break
      case 'closeTab': tab?.close(); break
      case 'closeWindow': this.win.close(); break
      case 'reopenClosed': this.reopenClosed(); break
      case 'nextTab': cycle(1); break
      case 'prevTab': cycle(-1); break
      case 'lastTab': { const t = this.tabs[this.tabs.length - 1]; if (t) this.activate(t.id); break }
      case 'focusOmnibox': this.focusOmnibox(); break
      case 'reload': tab?.wc.reload(); break
      case 'hardReload': tab?.wc.reloadIgnoringCache(); break
      case 'find': this.openFind(); break
      case 'findNext':
      case 'findPrev':
        if (this.findOpen) this.sendFind({ t: 'findAgain', forward: action === 'findNext' })
        else this.openFind()
        break
      case 'back': if (tab?.wc.navigationHistory.canGoBack()) tab.wc.navigationHistory.goBack(); break
      case 'forward': if (tab?.wc.navigationHistory.canGoForward()) tab.wc.navigationHistory.goForward(); break
      case 'home': this.goHome(); break
      case 'bookmarkPage': this.sendUi({ t: 'openStar' }); break
      case 'toggleBookmarksBar': {
        const { settings } = services()
        settings.update({ showBookmarksBar: !settings.data.showBookmarksBar })
        break
      }
      case 'bookmarkManager': this.openInternal('bookmarks'); break
      case 'history': this.openInternal('history'); break
      case 'downloads': this.openInternal('downloads'); break
      case 'print': tab?.wc.print(); break
      case 'zoomIn': if (tab) this.zoomBy(tab, 1); break
      case 'zoomOut': if (tab) this.zoomBy(tab, -1); break
      case 'zoomReset': if (tab) this.setZoom(tab, 100); break
      case 'fullscreen': this.win.setFullScreen(!this.win.isFullScreen()); break
      case 'devtools': tab?.wc.toggleDevTools(); break
      case 'clearData': this.openInternal('settings', '#clear'); break
    }
  }

  focusOmnibox(): void {
    if (this.chromeHidden) return
    this.ui.webContents.focus()
    this.sendUi({ t: 'focusOmnibox' })
  }

  // ---- find bar ------------------------------------------------------------------------

  openFind(): void {
    if (!this.findOpen) {
      this.findOpen = true
      this.win.contentView.addChildView(this.findView)
      this.layout()
    }
    this.findView.webContents.focus()
    this.sendFind({ t: 'findFocus' })
  }

  closeFind(): void {
    if (!this.findOpen) return
    this.findOpen = false
    this.win.contentView.removeChildView(this.findView)
    const tab = this.activeTab()
    tab?.wc.stopFindInPage('clearSelection')
    tab?.wc.focus()
  }

  private sendFind(ev: UiEvent): void {
    if (!this.findView.webContents.isDestroyed()) this.findView.webContents.send(CH.uiEvent, ev)
  }

  // ---- permission & auth prompts -------------------------------------------------------

  requestPermission(tab: Tab, origin: string, keys: string[]): Promise<PromptResult> {
    return new Promise((resolve) => {
      this.permissions.push({ id: nextPromptId++, tabId: tab.id, origin, keys, resolve })
      this.showNextPermission()
    })
  }

  private showNextPermission(): void {
    const p = this.permissions.find((x) => x.tabId === this.activeId)
    this.sendUi({ t: 'permissionPrompt', prompt: p ? { id: p.id, origin: p.origin, keys: p.keys } : null })
  }

  private resolvePermission(id: number, decision: PermissionDecision | 'dismiss'): void {
    const i = this.permissions.findIndex((p) => p.id === id)
    if (i < 0) return
    const [p] = this.permissions.splice(i, 1)
    p!.resolve(decision)
    this.showNextPermission()
  }

  requestAuth(tab: Tab, prompt: Omit<AuthPrompt, 'id'>, callback: PendingAuth['callback']): void {
    this.auths.push({ prompt: { ...prompt, id: nextPromptId++ }, tabId: tab.id, callback })
    if (tab.id !== this.activeId) this.activate(tab.id)
    else this.showNextAuth()
  }

  private showNextAuth(): void {
    const a = this.auths.find((x) => x.tabId === this.activeId)
    this.sendUi({ t: 'authPrompt', prompt: a?.prompt ?? null })
  }

  private resolveAuth(id: number, username?: string, password?: string): void {
    const i = this.auths.findIndex((a) => a.prompt.id === id)
    if (i < 0) return
    const [a] = this.auths.splice(i, 1)
    if (username === undefined) a!.callback()
    else a!.callback(username, password)
    this.showNextAuth()
  }

  private dismissPrompts(tabId: number): void {
    const perms = this.permissions.filter((p) => p.tabId === tabId)
    this.permissions = this.permissions.filter((p) => p.tabId !== tabId)
    for (const p of perms) p.resolve('dismiss')
    const auths = this.auths.filter((a) => a.tabId === tabId)
    this.auths = this.auths.filter((a) => a.tabId !== tabId)
    for (const a of auths) a.callback()
    if (perms.length) this.showNextPermission()
    if (auths.length) this.showNextAuth()
  }

  // ---- UI commands ------------------------------------------------------------------------

  handleCommand(cmd: UiCommand): void {
    const tab = this.activeTab()
    const s = services()
    switch (cmd.t) {
      case 'newTab': this.createTab(NEWTAB_URL); break
      case 'activateTab': this.activate(cmd.id); break
      case 'closeTab': this.tab(cmd.id)?.close(); break
      case 'moveTab': this.moveTab(cmd.id, cmd.index); break
      case 'muteTab': {
        const t = this.tab(cmd.id)
        if (t) {
          t.wc.setAudioMuted(!t.wc.isAudioMuted())
          this.pushState()
        }
        break
      }
      case 'tabMenu': { const t = this.tab(cmd.id); if (t) menus.showTabMenu(this, t); break }
      case 'navigate': {
        const url = resolveInput(cmd.input, s.settings.data.searchEngine)
        if (tab && url) {
          tab.load(url)
          tab.wc.focus()
        }
        break
      }
      case 'openUrl':
        if (!isNavigable(cmd.url)) break
        if (cmd.newTab || !tab) this.createTab(cmd.url, { background: true })
        else {
          tab.load(cmd.url)
          tab.wc.focus()
        }
        break
      case 'back': this.runAction('back'); break
      case 'forward': this.runAction('forward'); break
      case 'reload': tab?.wc.reload(); break
      case 'stop': tab?.wc.stop(); break
      case 'home': this.goHome(); break
      case 'zoomReset': this.runAction('zoomReset'); break
      case 'menu': menus.showAppMenu(this, cmd.x, cmd.y); break
      case 'bookmarkFolderMenu': menus.showBookmarkFolderMenu(this, cmd.id, cmd.x, cmd.y); break
      case 'bookmarkContextMenu': menus.showBookmarkItemMenu(this, cmd.id, cmd.x, cmd.y); break
      case 'editBookmark': {
        const bm = s.bookmarks.get(cmd.id)
        if (!bm) break
        s.bookmarks.update(cmd.id, cmd.title, null)
        if (s.bookmarks.parentOf(cmd.id) !== cmd.parentId) s.bookmarks.move(cmd.id, cmd.parentId, Number.MAX_SAFE_INTEGER)
        break
      }
      case 'removeBookmark': s.bookmarks.remove(cmd.id); break
      case 'setOverlay':
        this.overlayOpen = cmd.open
        this.layout()
        if (cmd.open) this.ui.webContents.focus()
        else if (cmd.focusPage) tab?.wc.focus()
        break
      case 'permission': this.resolvePermission(cmd.id, cmd.decision); break
      case 'auth': this.resolveAuth(cmd.id, cmd.username, cmd.password); break
      case 'authCancel': this.resolveAuth(cmd.id); break
      case 'download': s.downloads.action(cmd.id, cmd.action); break
      case 'openPage': this.openInternal(cmd.page); break
      case 'find':
        if (!tab) break
        if (cmd.text === '') {
          tab.wc.stopFindInPage('clearSelection')
          this.sendFind({ t: 'findResult', active: 0, matches: 0 })
        } else {
          tab.wc.findInPage(cmd.text, { forward: cmd.forward, findNext: cmd.newSession })
        }
        break
      case 'findClose': this.closeFind(); break
    }
  }

  /** Bookmarks the current page if needed and returns what the star popup shows. */
  starInfo(): StarInfo | null {
    const tab = this.activeTab()
    const { bookmarks } = services()
    const url = tab?.persistUrl ?? ''
    if (!tab || !isNavigable(url) || url.startsWith(NEWTAB_URL)) return null
    let bookmark = bookmarks.findByUrl(url)
    let created = false
    if (!bookmark) {
      bookmark = bookmarks.add('bar', tab.title || url, url)
      created = true
    }
    if (!bookmark) return null
    return { bookmark, parentId: bookmarks.parentOf(bookmark.id) ?? 'bar', folders: bookmarks.folderChoices(), created }
  }

  // ---- state for the UI --------------------------------------------------------------------

  private sendUi(ev: UiEvent): void {
    if (!this.ui.webContents.isDestroyed()) this.ui.webContents.send(CH.uiEvent, ev)
  }

  /** Something changed that affects the UI and the saved session. */
  private changed(): void {
    this.pushState()
    sessionStore.changed()
  }

  pushState(): void {
    if (this.statePending) return
    this.statePending = true
    setTimeout(() => this.pushStateNow(), 16)
  }

  private pushStateNow(): void {
    this.statePending = false
    if (this.win.isDestroyed()) return
    this.sendUi({ t: 'state', state: this.buildState() })
  }

  private buildState(): UiState {
    const s = services()
    const tab = this.activeTab()
    const url = tab?.url ?? ''
    const nav: NavState = {
      url: displayUrl(url),
      canGoBack: !!tab && tab.wc.navigationHistory.canGoBack(),
      canGoForward: !!tab && tab.wc.navigationHistory.canGoForward(),
      loading: tab?.loading ?? false,
      bookmarked: !!tab && !!s.bookmarks.findByUrl(tab.persistUrl),
      zoomPercent: tab ? Math.round(tab.wc.getZoomFactor() * 100) : 100,
      security: securityOf(url)
    }
    const bar: BarItem[] = s.bookmarks.roots.bar.children.map((n) =>
      n.type === 'url'
        ? { id: n.id, type: 'url', title: n.title, url: n.url, favicon: s.history.faviconFor(n.url) }
        : { id: n.id, type: 'folder', title: n.title }
    )
    return {
      tabs: this.tabs.map((t) => t.info()),
      activeId: this.activeId,
      nav,
      bookmarksBar: bar,
      showBookmarksBar: s.settings.data.showBookmarksBar,
      showHomeButton: s.settings.data.showHomeButton,
      fullscreen: this.win.isFullScreen(),
      downloads: s.downloads.recent(s.startedAt)
    }
  }

  /** For session restore. */
  snapshot(): { bounds: Rectangle; maximized: boolean; tabs: { url: string; pinned: boolean }[]; active: number } {
    return {
      bounds: this.win.getNormalBounds(),
      maximized: this.win.isMaximized(),
      tabs: this.tabs.map((t) => ({ url: t.persistUrl, pinned: t.pinned })),
      active: Math.max(0, this.indexOf(this.activeId ?? -1))
    }
  }

  /** True if this UI view belongs to this window (UI or find bar). */
  ownsUi(wc: WebContents): boolean {
    return wc === this.ui.webContents || wc === this.findView.webContents
  }
}

export function openWindow(init: WindowInit): BrowserWindowCtl {
  return new BrowserWindowCtl(init)
}
