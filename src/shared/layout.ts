/** Heights (DIP) of the browser chrome. Main uses them to place tab views; the UI uses them for CSS. */
export const TABSTRIP_H = 40
export const TOOLBAR_H = 44
export const BOOKMARKS_H = 32
/** Space reserved on the right of the tab strip for the native min/max/close buttons. */
export const WINDOW_CONTROLS_W = 140

export const FIND_W = 380
export const FIND_H = 52

export function chromeHeight(showBookmarksBar: boolean): number {
  return TABSTRIP_H + TOOLBAR_H + (showBookmarksBar ? BOOKMARKS_H : 0)
}
