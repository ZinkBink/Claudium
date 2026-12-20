// Preload for Claudium's own UI views (tab strip/toolbar and find bar).
// These views only ever load our bundled UI documents.
import { contextBridge, ipcRenderer } from 'electron'
import type { Channels } from '../shared/ipc'
import type { StarInfo, Suggestion, UiCommand, UiEvent } from '../shared/types'

// Literal channel names, type-checked against shared/ipc.ts (no runtime import keeps this file self-contained).
const UI_CMD: Channels['uiCmd'] = 'ui:cmd'
const UI_EVENT: Channels['uiEvent'] = 'ui:event'
const UI_SUGGEST: Channels['uiSuggest'] = 'ui:suggest'
const UI_STAR: Channels['uiStar'] = 'ui:star'

const api = {
  send(cmd: UiCommand): void {
    ipcRenderer.send(UI_CMD, cmd)
  },
  suggest(text: string): Promise<Suggestion[]> {
    return ipcRenderer.invoke(UI_SUGGEST, text) as Promise<Suggestion[]>
  },
  star(): Promise<StarInfo | null> {
    return ipcRenderer.invoke(UI_STAR) as Promise<StarInfo | null>
  },
  onEvent(callback: (event: UiEvent) => void): void {
    ipcRenderer.on(UI_EVENT, (_e, event: UiEvent) => callback(event))
  }
}

export type UiApi = typeof api

contextBridge.exposeInMainWorld('claudiumUi', api)
