import { app } from 'electron'
import { CLEAR_RANGES, type DownloadAction, type PageApi, type PageTopic } from '../shared/types'
import { isInternal, isNavigable, resolveInput, toUrl } from '../shared/url'
import { CH } from '../shared/ipc'
import { registry } from './registry'
import { services } from './services'
import { sanitizeSettings } from './settings'
import { certExceptions, type Tab } from './tab'
import { isBool, isInt, isOneOf, isRecord, isStr, isStrArray } from './validate'

class BadArgs extends Error {}

function need(ok: boolean): void {
  if (!ok) throw new BadArgs('invalid arguments')
}

const DOWNLOAD_ACTIONS: readonly DownloadAction[] = ['open', 'show', 'pause', 'resume', 'cancel', 'remove', 'retry']
const RANGE_MS = { hour: 3_600_000, day: 86_400_000, week: 7 * 86_400_000, month: 28 * 86_400_000, all: Infinity }

type Handler = (tab: Tab, args: unknown[]) => unknown
type Handlers = { [K in keyof PageApi]: Handler }

/** Handlers for window.claudium.* calls from claudium:// pages. Each validates its own arguments. */
const handlers: Handlers = {
  getSettings: () => ({ ...services().settings.data }),
  setSettings: (_t, [patch]) => services().settings.update(sanitizeSettings(patch)),

  queryHistory: (_t, [text, limit, offset]) => {
    need(isStr(text, 1000) && isInt(limit, 1, 1000) && isInt(offset, 0))
    return services().history.query(text as string, limit as number, offset as number)
  },
  removeHistory: (_t, [urls]) => {
    need(isStrArray(urls, 10_000, 8192))
    services().history.remove(urls as string[])
  },
  topSites: (_t, [count]) => {
    need(isInt(count, 1, 50))
    return services().history.top(count as number)
  },

  getBookmarks: () => services().bookmarks.roots,
  addBookmark: (_t, [parentId, title, url]) => {
    need(isStr(parentId, 64) && isStr(title, 4096) && isStr(url, 8192))
    const u = toUrl(url as string)
    need(u !== null)
    services().bookmarks.add(parentId as string, title as string, u!)
  },
  addFolder: (_t, [parentId, title]) => {
    need(isStr(parentId, 64) && isStr(title, 4096))
    services().bookmarks.addFolder(parentId as string, title as string)
  },
  updateBookmark: (_t, [id, title, url]) => {
    need(isStr(id, 64) && isStr(title, 4096) && (url === null || isStr(url, 8192)))
    const u = url === null ? null : toUrl(url as string)
    need(url === null || u !== null)
    services().bookmarks.update(id as string, title as string, u)
  },
  moveBookmark: (_t, [id, parentId, index]) => {
    need(isStr(id, 64) && isStr(parentId, 64) && isInt(index, 0))
    services().bookmarks.move(id as string, parentId as string, index as number)
  },
  removeBookmark: (_t, [id]) => {
    need(isStr(id, 64))
    services().bookmarks.remove(id as string)
  },

  getDownloads: () => services().downloads.list(),
  downloadAction: (_t, [id, action]) => {
    need(isStr(id, 64) && isOneOf(action, DOWNLOAD_ACTIONS))
    services().downloads.action(id as string, action as DownloadAction)
  },
  clearDownloads: () => services().downloads.clear(),

  getPermissions: () => services().permissions.all(),
  setPermission: (_t, [origin, key, decision]) => {
    need(isStr(origin, 2048) && isStr(key, 64) && (decision === null || isOneOf(decision, ['allow', 'block'] as const)))
    services().permissions.set(origin as string, key as string, decision as 'allow' | 'block' | null)
  },

  clearBrowsingData: async (_t, [opts]) => {
    need(isRecord(opts) && isOneOf(opts.range, CLEAR_RANGES))
    const o = opts as Record<string, unknown>
    need(['history', 'downloads', 'cookies', 'cache'].every((k) => isBool(o[k])))
    const s = services()
    const range = RANGE_MS[o.range as keyof typeof RANGE_MS]
    const since = range === Infinity ? 0 : Date.now() - range
    if (o.history) s.history.clear(since)
    if (o.downloads) s.downloads.clear(since)
    if (o.cookies) {
      await s.session.clearStorageData({
        storages: ['cookies', 'filesystem', 'indexdb', 'localstorage', 'shadercache', 'websql', 'serviceworkers', 'cachestorage']
      })
    }
    if (o.cache) await s.session.clearCache()
  },

  getVersions: () => ({
    app: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    v8: process.versions.v8
  }),

  navigate: (tab, [input]) => {
    need(isStr(input, 8192))
    const url = resolveInput(input as string, services().settings.data.searchEngine)
    if (isNavigable(url)) tab.load(url)
  },

  proceedCertError: (tab, [url]) => {
    need(isStr(url, 8192))
    // Only the warning page for this exact URL may add the exception.
    need(tab.url.startsWith('claudium://certerror/') && tab.certProblem?.url === url)
    certExceptions.add(tab.certProblem!.key)
    tab.load(url as string)
  }
}

export const PAGE_METHODS = new Set(Object.keys(handlers))

export function callPageApi(tab: Tab, method: string, args: unknown[]): unknown {
  if (!PAGE_METHODS.has(method)) throw new BadArgs('unknown method')
  return handlers[method as keyof PageApi](tab, args)
}

/** Tell open claudium:// pages that some data changed so they can refresh. */
export function broadcastToPages(topic: PageTopic): void {
  for (const tab of registry.allTabs()) {
    if (!tab.wc.isDestroyed() && isInternal(tab.wc.getURL())) tab.wc.send(CH.pageChanged, topic)
  }
}

