// Native context menus: page, tab, app (⋮) and bookmarks.
import { Menu, clipboard, type ContextMenuParams, type MenuItemConstructorOptions } from 'electron'
import { searchUrl, SEARCH_ENGINES } from '../shared/search-engines'
import type { BookmarkFolder } from '../shared/types'
import { openWindow, type BrowserWindowCtl } from './browser-window'
import { closedTabs } from './closed-tabs'
import { services } from './services'
import { quitApp } from './session-restore'
import type { Tab } from './tab'

const sep: MenuItemConstructorOptions = { type: 'separator' }

/** Shows an accelerator hint without registering it (shortcuts are handled in shortcuts.ts). */
const hint = (accelerator: string): Partial<MenuItemConstructorOptions> => ({ accelerator, registerAccelerator: false })

function popup(w: BrowserWindowCtl, template: MenuItemConstructorOptions[], x?: number, y?: number): void {
  // Drop leading/trailing/double separators.
  const items = template.filter((item, i, all) => item.type !== 'separator' || (i > 0 && i < all.length - 1 && all[i - 1]?.type !== 'separator'))
  Menu.buildFromTemplate(items).popup(x === undefined ? { window: w.win } : { window: w.win, x: Math.round(x), y: Math.round(y ?? 0) })
}

export function showPageMenu(w: BrowserWindowCtl, tab: Tab, p: ContextMenuParams): void {
  const wc = tab.wc
  const t: MenuItemConstructorOptions[] = []
  const engine = services().settings.data.searchEngine

  if (p.linkURL) {
    t.push(
      { label: 'Open link in new tab', click: () => w.createTab(p.linkURL, { background: true, openerId: tab.id }) },
      { label: 'Copy link address', click: () => clipboard.writeText(p.linkURL) },
      sep
    )
  }
  if (p.mediaType === 'image' && p.srcURL) {
    t.push(
      { label: 'Open image in new tab', click: () => w.createTab(p.srcURL, { background: true, openerId: tab.id }) },
      { label: 'Save image as…', click: () => wc.downloadURL(p.srcURL) },
      { label: 'Copy image', click: () => wc.copyImageAt(p.x, p.y) },
      { label: 'Copy image address', click: () => clipboard.writeText(p.srcURL) },
      sep
    )
  }
  if (p.isEditable) {
    const f = p.editFlags
    t.push(
      { label: 'Undo', enabled: f.canUndo, click: () => wc.undo() },
      { label: 'Redo', enabled: f.canRedo, click: () => wc.redo() },
      sep,
      { label: 'Cut', enabled: f.canCut, click: () => wc.cut() },
      { label: 'Copy', enabled: f.canCopy, click: () => wc.copy() },
      { label: 'Paste', enabled: f.canPaste, click: () => wc.paste() },
      { label: 'Select all', enabled: f.canSelectAll, click: () => wc.selectAll() },
      sep
    )
  } else if (p.selectionText.trim()) {
    const text = p.selectionText.trim()
    const short = text.length > 24 ? text.slice(0, 24) + '…' : text
    t.push(
      { label: 'Copy', click: () => wc.copy() },
      {
        label: `Search ${SEARCH_ENGINES[engine].name} for “${short}”`,
        click: () => w.createTab(searchUrl(engine, text), { openerId: tab.id })
      },
      sep
    )
  }
  if (!p.linkURL && !p.isEditable && !p.selectionText.trim() && p.mediaType === 'none') {
    t.push(
      { label: 'Back', enabled: wc.navigationHistory.canGoBack(), click: () => wc.navigationHistory.goBack() },
      { label: 'Forward', enabled: wc.navigationHistory.canGoForward(), click: () => wc.navigationHistory.goForward() },
      { label: 'Reload', click: () => wc.reload() },
      sep,
      { label: 'Print…', click: () => wc.print() },
      sep
    )
  }
  t.push({ label: 'Inspect', click: () => wc.inspectElement(p.x, p.y) })
  popup(w, t)
}

export function showTabMenu(w: BrowserWindowCtl, tab: Tab): void {
  const index = w.tabs.indexOf(tab)
  const muted = tab.wc.isAudioMuted()
  popup(w, [
    { label: 'New tab to the right', click: () => w.createTab('claudium://newtab/', { index: index + 1 }) },
    sep,
    { label: 'Reload', click: () => tab.wc.reload() },
    { label: 'Duplicate', click: () => w.createTab(tab.persistUrl, { index: index + 1 }) },
    { label: tab.pinned ? 'Unpin' : 'Pin', click: () => w.setPinned(tab, !tab.pinned) },
    { label: muted ? 'Unmute tab' : 'Mute tab', click: () => w.handleCommand({ t: 'muteTab', id: tab.id }) },
    sep,
    { label: 'Close', click: () => tab.close() },
    { label: 'Close other tabs', click: () => w.closeTabs(w.tabs.filter((t) => t !== tab && !t.pinned)) },
    { label: 'Close tabs to the right', click: () => w.closeTabs(w.tabs.slice(index + 1)) },
    sep,
    { label: 'Reopen closed tab', enabled: closedTabs.size > 0, click: () => w.reopenClosed() }
  ])
}

export function showAppMenu(w: BrowserWindowCtl, x: number, y: number): void {
  const { settings } = services()
  const tab = w.activeTab()
  const zoom = tab ? Math.round(tab.wc.getZoomFactor() * 100) : 100
  popup(
    w,
    [
      { label: 'New tab', click: () => w.runAction('newTab') },
      { label: 'New window', click: () => w.runAction('newWindow') },
      sep,
      { label: 'History', click: () => w.runAction('history') },
      { label: 'Downloads', click: () => w.runAction('downloads') },
      {
        label: 'Bookmarks',
        submenu: [
          { label: 'Bookmark this tab…', click: () => w.runAction('bookmarkPage') },
          {
            label: 'Show bookmarks bar',
            type: 'checkbox',
            checked: settings.data.showBookmarksBar,
            click: () => w.runAction('toggleBookmarksBar')
          },
          { label: 'Bookmark manager', click: () => w.runAction('bookmarkManager') }
        ]
      },
      sep,
      {
        label: `Zoom (${zoom}%)`,
        submenu: [
          { label: 'Zoom in', click: () => w.runAction('zoomIn') },
          { label: 'Zoom out', click: () => w.runAction('zoomOut') },
          { label: 'Reset to 100%', click: () => w.runAction('zoomReset') }
        ]
      },
      { label: 'Full screen', click: () => w.runAction('fullscreen'), ...hint('F11') },
      sep,
      { label: 'Print…', click: () => w.runAction('print') },
      { label: 'Find…', click: () => w.runAction('find') },
      {
        label: 'More tools',
        submenu: [
          { label: 'Clear browsing data…', click: () => w.runAction('clearData') },
          { label: 'Developer tools', click: () => w.runAction('devtools') }
        ]
      },
      sep,
      { label: 'Settings', click: () => w.openInternal('settings') },
      { label: 'About Claudium', click: () => w.openInternal('about') },
      sep,
      { label: 'Exit', click: () => quitApp() }
    ],
    x,
    y
  )
}

function folderItems(w: BrowserWindowCtl, folder: BookmarkFolder): MenuItemConstructorOptions[] {
  if (folder.children.length === 0) return [{ label: '(empty)', enabled: false }]
  return folder.children.map((n) =>
    n.type === 'url'
      ? { label: n.title.replace(/&/g, '&&') || n.url, click: () => w.handleCommand({ t: 'openUrl', url: n.url, newTab: false }) }
      : { label: n.title.replace(/&/g, '&&'), submenu: folderItems(w, n) }
  )
}

export function showBookmarkFolderMenu(w: BrowserWindowCtl, id: string, x: number, y: number): void {
  const folder = services().bookmarks.folder(id)
  if (folder) popup(w, folderItems(w, folder), x, y)
}

export function showBookmarkItemMenu(w: BrowserWindowCtl, id: string, x: number, y: number): void {
  const { bookmarks } = services()
  const node = bookmarks.get(id)
  if (!node) return
  const t: MenuItemConstructorOptions[] = []
  if (node.type === 'url') {
    t.push(
      { label: 'Open in new tab', click: () => w.createTab(node.url, { background: true }) },
      { label: 'Open in new window', click: () => openWindow({ tabs: [{ url: node.url, pinned: false }] }) },
      sep,
      { label: 'Copy link address', click: () => clipboard.writeText(node.url) }
    )
  }
  t.push(
    sep,
    { label: 'Edit…', click: () => w.openInternal('bookmarks') },
    { label: 'Delete', click: () => bookmarks.remove(id) },
    sep,
    { label: 'Bookmark manager', click: () => w.openInternal('bookmarks') }
  )
  popup(w, t, x, y)
}

