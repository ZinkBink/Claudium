// Recentre the cursor when a page releases pointer lock (like Minecraft Java opening a GUI).
import { screen } from 'electron'
import { isNear, roundPoint, viewCentre, type Point } from '../../shared/geometry'
import { cursorSiteKey } from '../../shared/url'
import type { BrowserWindowCtl } from '../browser-window'
import { services } from '../services'
import type { Tab } from '../tab'
import { user32 } from './user32'

/** How long to wait before checking that Chromium didn't move the cursor back. */
const VERIFY_DELAY_MS = 16

/** webContents id of the tab that currently holds pointer lock. */
let holder: number | null = null

export function recentreEnabledFor(url: string): boolean {
  const { cursorRecentre, cursorSites } = services().settings.data
  const rule = cursorSites[cursorSiteKey(url)]
  return rule ? rule === 'always' : cursorRecentre
}

export function onPointerLocked(tab: Tab): void {
  holder = tab.id
}

export function onPointerUnlocked(owner: BrowserWindowCtl, tab: Tab): void {
  const wasHolder = holder === tab.id
  if (wasHolder) holder = null
  if (!wasHolder || !shouldRecentre(owner, tab)) return
  const api = user32()
  if (!api) return

  const target = moveToCentre(owner, tab)
  // Chromium puts the cursor back where it was when the lock started. If that
  // landed after our move, correct it once (no loop).
  setTimeout(() => {
    if (!shouldRecentre(owner, tab)) return
    const now = api.getCursorPos()
    if (now && !isNear(now, target, 1)) moveToCentre(owner, tab)
  }, VERIFY_DELAY_MS)
}

/**
 * Only when the lock ended inside Claudium (E, Esc, a chest...), not because
 * the user alt-tabbed, minimised or switched tabs.
 */
function shouldRecentre(owner: BrowserWindowCtl, tab: Tab): boolean {
  return isForegroundTab(owner, tab) && recentreEnabledFor(tab.url)
}

/** The tab is the visible tab of the focused Claudium window. */
export function isForegroundTab(owner: BrowserWindowCtl, tab: Tab): boolean {
  return (
    !owner.win.isDestroyed() &&
    !tab.wc.isDestroyed() &&
    owner.win.isFocused() &&
    !owner.win.isMinimized() &&
    owner.activeId === tab.id
  )
}

/** Moves the real cursor and tells the page, so hover state is right immediately. Returns the physical target. */
function moveToCentre(owner: BrowserWindowCtl, tab: Tab): Point {
  const centre = viewCentre(owner.win.getContentBounds(), tab.view.getBounds())
  // Per-monitor DPI aware: correct at 100/125/150% and on a second display.
  const physical = roundPoint(screen.dipToScreenPoint(centre.screen))
  user32()?.setCursorPos(physical.x, physical.y)
  // Also keeps Chromium's "last mouse position" in sync, so the first
  // movementX/Y after re-locking doesn't jump.
  tab.wc.sendInputEvent({ type: 'mouseMove', x: centre.local.x, y: centre.local.y })
  return physical
}
