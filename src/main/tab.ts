import { WebContentsView, dialog, type BaseWindow, type ContextMenuParams, type Input, type WebContents } from 'electron'
import type { TabInfo } from '../shared/types'
import { certErrorUrl, effectiveUrl, hostOf, isInternal } from '../shared/url'
import { preloadPath } from './paths'
import { services } from './services'

export interface OpenTabOptions {
  background?: boolean
  openerId?: number
}

/** What a Tab needs from the window that owns it. */
export interface TabHost {
  readonly win: BaseWindow
  tabChanged(tab: Tab): void
  tabDestroyed(tab: Tab): void
  tabNavigating(tab: Tab): void
  openTab(url: string, opts: OpenTabOptions): void
  runShortcut(input: Input): boolean
  setHtmlFullscreen(tab: Tab, on: boolean): void
  findResult(tab: Tab, active: number, matches: number): void
  showContextMenu(tab: Tab, params: ContextMenuParams): void
  unloadCancelled(tab: Tab): void
}

interface CertProblem {
  url: string
  error: string
  key: string
}

/** Site exceptions the user accepted on the certificate warning page (this run only). */
export const certExceptions = new Set<string>()

const LOADABLE = /^(https?|file|claudium|about):/i

export class Tab {
  readonly view: WebContentsView
  readonly wc: WebContents
  readonly id: number
  pinned: boolean
  title = ''
  favicon: string | null = null
  loading = false
  audible = false
  /** Shown until the first navigation commits. */
  private requestedUrl = ''
  /** Last certificate error seen in the main frame. */
  certProblem: CertProblem | null = null

  constructor(
    private readonly host: TabHost,
    pinned: boolean
  ) {
    this.view = new WebContentsView({
      webPreferences: {
        partition: 'persist:main',
        preload: preloadPath('tab'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        allowRunningInsecureContent: false,
        webviewTag: false
      }
    })
    this.wc = this.view.webContents
    this.id = this.wc.id
    this.pinned = pinned
    this.wire()
  }

  get url(): string {
    return this.wc.isDestroyed() ? this.requestedUrl : this.wc.getURL() || this.requestedUrl
  }

  /** URL to save for session restore / reopen (the real site, not our warning page). */
  get persistUrl(): string {
    return effectiveUrl(this.url)
  }

  info(): TabInfo {
    return {
      id: this.id,
      title: this.title || this.url || 'New Tab',
      url: this.url,
      favicon: this.favicon,
      loading: this.loading,
      audible: this.audible,
      muted: !this.wc.isDestroyed() && this.wc.isAudioMuted(),
      pinned: this.pinned
    }
  }

  load(url: string): void {
    this.requestedUrl = url
    this.wc.loadURL(url).catch(() => {
      // Failed or aborted loads are reported through did-fail-load.
    })
  }

  /** Closes the tab, running the page's beforeunload handler first. */
  close(): void {
    if (!this.wc.isDestroyed()) this.wc.close({ waitForBeforeUnload: true })
  }

  destroyNow(): void {
    if (!this.wc.isDestroyed()) this.wc.close()
  }

  showCertWarning(problem: CertProblem): void {
    this.certProblem = problem
    this.load(certErrorUrl(problem.url, problem.error))
  }

  private wire(): void {
    const wc = this.wc
    const { history, zoom } = services()

    wc.on('page-title-updated', (_e, title) => {
      this.title = title
      history.setTitle(wc.getURL(), title)
      this.host.tabChanged(this)
    })
    wc.on('page-favicon-updated', (_e, favicons) => {
      this.favicon = favicons[0] ?? null
      if (this.favicon) history.setFavicon(wc.getURL(), this.favicon)
      this.host.tabChanged(this)
    })
    wc.on('did-start-loading', () => {
      this.loading = true
      this.host.tabChanged(this)
    })
    wc.on('did-stop-loading', () => {
      this.loading = false
      this.host.tabChanged(this)
    })
    wc.on('did-start-navigation', (details) => {
      if (details.isMainFrame && !details.isSameDocument) this.host.tabNavigating(this)
    })
    wc.on('did-navigate', (_e, url) => {
      this.favicon = null
      history.record(url, wc.getTitle())
      const percent = zoom.get(hostOf(url))
      wc.setZoomFactor(percent / 100)
      this.host.tabChanged(this)
    })
    wc.on('did-navigate-in-page', (_e, url, isMainFrame) => {
      if (isMainFrame) {
        history.record(url, wc.getTitle())
        this.host.tabChanged(this)
      }
    })
    wc.on('did-fail-load', (_e, code, _desc, url, isMainFrame) => {
      // Chromium's certificate errors are -200..-299.
      const problem = this.certProblem
      if (problem && isMainFrame && code <= -200 && code > -300 && problem.url === url) this.showCertWarning(problem)
    })
    wc.on('audio-state-changed', (e) => {
      this.audible = e.audible
      this.host.tabChanged(this)
    })
    wc.on('found-in-page', (_e, r) => this.host.findResult(this, r.activeMatchOrdinal, r.matches))
    wc.on('context-menu', (_e, params) => this.host.showContextMenu(this, params))
    wc.on('before-input-event', (e, input) => {
      if (this.host.runShortcut(input)) e.preventDefault()
    })
    wc.on('enter-html-full-screen', () => this.host.setHtmlFullscreen(this, true))
    wc.on('leave-html-full-screen', () => this.host.setHtmlFullscreen(this, false))

    wc.on('will-prevent-unload', (e) => {
      const choice = dialog.showMessageBoxSync(this.host.win, {
        type: 'question',
        buttons: ['Leave', 'Cancel'],
        defaultId: 0,
        cancelId: 1,
        title: 'Leave site?',
        message: 'Leave site?',
        detail: 'Changes that you made may not be saved.'
      })
      if (choice === 0) e.preventDefault()
      else this.host.unloadCancelled(this)
    })

    // Web pages must never reach claudium:// pages (they get the internal API).
    wc.on('will-frame-navigate', (details) => {
      if (isInternal(details.url) && (!details.isMainFrame || !isInternal(wc.getURL()))) details.preventDefault()
    })
    wc.on('will-redirect', (details) => {
      if (isInternal(details.url)) details.preventDefault()
    })

    // window.open and target=_blank become tabs.
    wc.setWindowOpenHandler(({ url, disposition }) => {
      if (!LOADABLE.test(url)) return { action: 'deny' }
      if (isInternal(url) && !isInternal(wc.getURL())) return { action: 'deny' }
      this.host.openTab(url, { background: disposition === 'background-tab', openerId: this.id })
      return { action: 'deny' }
    })

    wc.once('destroyed', () => this.host.tabDestroyed(this))
  }
}
