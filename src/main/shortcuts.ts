import type { Input } from 'electron'

/** Actions the browser can run (from menus and buttons; only F11 is a keyboard shortcut). */
export type ShortcutAction =
  | 'newTab'
  | 'newWindow'
  | 'closeTab'
  | 'closeWindow'
  | 'reopenClosed'
  | 'nextTab'
  | 'prevTab'
  | 'lastTab'
  | 'focusOmnibox'
  | 'reload'
  | 'hardReload'
  | 'find'
  | 'findNext'
  | 'findPrev'
  | 'back'
  | 'forward'
  | 'home'
  | 'bookmarkPage'
  | 'toggleBookmarksBar'
  | 'bookmarkManager'
  | 'history'
  | 'downloads'
  | 'print'
  | 'zoomIn'
  | 'zoomOut'
  | 'zoomReset'
  | 'fullscreen'
  | 'devtools'
  | 'clearData'
  | { tab: number }

/**
 * Claudium deliberately has no keyboard shortcuts except F11, so games get
 * every other key (Ctrl+W to sprint forward, Ctrl+R, F5, Alt+Left, ...).
 * Returns null for every key the page should receive.
 */
export function matchShortcut(input: Input): ShortcutAction | null {
  if (input.type !== 'keyDown') return null
  if (input.key === 'F11' && !input.control && !input.alt && !input.shift && !input.meta) return 'fullscreen'
  return null
}
