/** IPC channel names. Preloads reference these via `typeof CH` so they stay in sync without a runtime import. */
export const CH = {
  uiCmd: 'ui:cmd',
  uiEvent: 'ui:event',
  uiSuggest: 'ui:suggest',
  uiStar: 'ui:star',
  pageCall: 'page:call',
  pageChanged: 'page:changed',
  /** Tab preload -> main: 'locked' | 'unlocked' when pointer lock changes. */
  tabPointer: 'tab:pointer'
} as const

export type Channels = typeof CH
