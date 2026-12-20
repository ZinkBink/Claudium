// Preload for every tab. Ordinary web pages get NOTHING from here: no
// contextBridge API and no access to IPC. Only Claudium's own claudium://
// pages (checked here and again in main) get window.claudium.
//
// For the cursor fix it also watches pointer lock and sends one fixed
// message ('locked' / 'unlocked') to main. The page can't influence it.
import { contextBridge, ipcRenderer } from 'electron'
import type { Channels } from '../shared/ipc'
import type { PageApi, PageTopic } from '../shared/types'

const PAGE_CALL: Channels['pageCall'] = 'page:call'
const PAGE_CHANGED: Channels['pageChanged'] = 'page:changed'
const TAB_POINTER: Channels['tabPointer'] = 'tab:pointer'

document.addEventListener('pointerlockchange', () => {
  ipcRenderer.send(TAB_POINTER, document.pointerLockElement ? 'locked' : 'unlocked')
})

if (location.protocol === 'claudium:' && window.top === window) {
  // Listing every key here makes TypeScript fail if PageApi gains a method we forget.
  const methods: Record<keyof PageApi, true> = {
    getSettings: true,
    setSettings: true,
    queryHistory: true,
    removeHistory: true,
    topSites: true,
    getBookmarks: true,
    addBookmark: true,
    addFolder: true,
    updateBookmark: true,
    moveBookmark: true,
    removeBookmark: true,
    getDownloads: true,
    downloadAction: true,
    clearDownloads: true,
    getPermissions: true,
    setPermission: true,
    clearBrowsingData: true,
    getVersions: true,
    navigate: true,
    proceedCertError: true
  }
  const api: Record<string, unknown> = {}
  for (const name of Object.keys(methods)) {
    api[name] = (...args: unknown[]) => ipcRenderer.invoke(PAGE_CALL, name, ...args)
  }
  api.onChanged = (callback: (topic: PageTopic) => void) => {
    ipcRenderer.on(PAGE_CHANGED, (_e, topic: PageTopic) => callback(topic))
  }
  contextBridge.exposeInMainWorld('claudium', api)
}
