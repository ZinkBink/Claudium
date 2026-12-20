import { Menu, app, session } from 'electron'
import { join } from 'node:path'
import { isNavigable, toUrl } from '../shared/url'
import { BookmarkStore } from './bookmarks'
import { openWindow } from './browser-window'
import { DownloadManager } from './downloads'
import { HistoryStore } from './history'
import { registerIpc } from './ipc'
import { broadcastToPages } from './page-api'
import { PermissionManager } from './permissions'
import { handleClaudiumProtocol, registerSchemes } from './protocol'
import { registry } from './registry'
import { initServices } from './services'
import { sessionStore, startupWindows } from './session-restore'
import { SettingsStore } from './settings'
import { flushAllStores } from './store'
import { certExceptions } from './tab'
import { ZoomStore } from './zoom'

// All data lives in %APPDATA%\Claudium (the web session in Partitions\main).
app.setPath('userData', join(app.getPath('appData'), 'Claudium'))
app.setName('Claudium')
// Must match appId in electron-builder.yml so the taskbar groups windows under the Claudium shortcut.
app.setAppUserModelId('com.claudium.browser')
registerSchemes()

/** URLs or files passed on the command line (e.g. `Claudium.exe test\pointerlock.html`). */
function urlsFromArgs(argv: string[]): string[] {
  return argv
    .slice(app.isPackaged ? 1 : 2)
    .filter((a) => !a.startsWith('-'))
    .map((a) => toUrl(a))
    .filter((u): u is string => u !== null && isNavigable(u))
}

/** Removes "Electron/x" and the app token so sites see a normal Chrome user agent. */
function chromeUserAgent(ua: string): string {
  return ua.replace(/\s(Electron|claudium|Claudium)\/\S+/g, '')
}

function setupServices(): void {
  const ses = session.fromPartition('persist:main')
  const s = {
    session: ses,
    settings: new SettingsStore(),
    history: new HistoryStore(),
    bookmarks: new BookmarkStore(),
    downloads: new DownloadManager(),
    permissions: new PermissionManager(),
    zoom: new ZoomStore(),
    startedAt: Date.now()
  }
  initServices(s)

  ses.setUserAgent(chromeUserAgent(ses.getUserAgent()))
  app.userAgentFallback = chromeUserAgent(app.userAgentFallback)
  handleClaudiumProtocol(ses)
  s.downloads.attach(ses)
  s.permissions.attach(ses)
  s.permissions.setPrompter((wc, origin, keys) => {
    const owner = registry.tabFor(wc)
    return owner ? owner.owner.requestPermission(owner.tab, origin, keys) : Promise.resolve('dismiss')
  })

  s.settings.changed.on(() => broadcastToPages('settings'))
  s.history.changed.on(() => broadcastToPages('history'))
  s.bookmarks.changed.on(() => broadcastToPages('bookmarks'))
  s.downloads.changed.on(() => broadcastToPages('downloads'))
  s.permissions.changed.on(() => broadcastToPages('permissions'))
}

function setupAppEvents(): void {
  // HTTP auth (basic/digest/proxy): ask in the tab's window.
  app.on('login', (event, wc, details, authInfo, callback) => {
    const owner = registry.tabFor(wc)
    if (!owner) return
    event.preventDefault()
    owner.owner.requestAuth(
      owner.tab,
      { host: authInfo.host || new URL(details.url).host, realm: authInfo.realm ?? '', isProxy: authInfo.isProxy },
      callback
    )
  })

  // Certificate errors are never silently allowed: show the warning page.
  app.on('certificate-error', (event, wc, url, error, certificate, callback, isMainFrame) => {
    const owner = registry.tabFor(wc)
    let host = ''
    try {
      host = new URL(url).host
    } catch {
      // keep empty
    }
    const key = `${host}|${certificate.fingerprint}`
    if (owner && certExceptions.has(key)) {
      event.preventDefault()
      callback(true)
      return
    }
    callback(false)
    if (owner && isMainFrame) owner.tab.certProblem = { url, error, key }
  })
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', (_e, argv) => {
    const urls = urlsFromArgs(argv)
    const w = registry.lastFocused()
    if (!w) {
      openWindow({ tabs: urls.map((url) => ({ url, pinned: false })) })
      return
    }
    for (const url of urls) w.createTab(url)
    if (w.win.isMinimized()) w.win.restore()
    w.win.focus()
  })

  void app.whenReady().then(() => {
    // No application menu: its default accelerators would act as shortcuts.
    Menu.setApplicationMenu(null)
    setupServices()
    setupAppEvents()
    registerIpc()
    for (const init of startupWindows(urlsFromArgs(process.argv))) openWindow(init)
  })

  app.on('window-all-closed', () => app.quit())
  app.on('before-quit', () => sessionStore.freeze())
  app.on('will-quit', () => flushAllStores())
}
