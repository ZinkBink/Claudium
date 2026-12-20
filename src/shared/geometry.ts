// Pure maths for the cursor-recentre feature (unit-tested in test/unit).

export interface Point {
  x: number
  y: number
}

export interface Rect extends Point {
  width: number
  height: number
}

export interface ViewCentre {
  /** Centre in screen DIP (feed this to screen.dipToScreenPoint). */
  screen: Point
  /** Centre relative to the view's top-left, in DIP (for webContents.sendInputEvent). */
  local: Point
}

/**
 * Centre of a WebContentsView.
 * @param content the window's content bounds in screen DIP (BaseWindow.getContentBounds())
 * @param view the view's bounds inside the content area (WebContentsView.getBounds())
 */
export function viewCentre(content: Rect, view: Rect): ViewCentre {
  const localX = Math.floor(view.width / 2)
  const localY = Math.floor(view.height / 2)
  return {
    screen: { x: content.x + view.x + localX, y: content.y + view.y + localY },
    local: { x: localX, y: localY }
  }
}

export function roundPoint(p: Point): Point {
  return { x: Math.round(p.x), y: Math.round(p.y) }
}

/** DIP -> physical pixels for a single display (what screen.dipToScreenPoint does per monitor). */
export function dipToPhysical(p: Point, display: { dipOrigin: Point; physicalOrigin: Point; scale: number }): Point {
  return roundPoint({
    x: display.physicalOrigin.x + (p.x - display.dipOrigin.x) * display.scale,
    y: display.physicalOrigin.y + (p.y - display.dipOrigin.y) * display.scale
  })
}

export function isNear(a: Point, b: Point, tolerance: number): boolean {
  return Math.abs(a.x - b.x) <= tolerance && Math.abs(a.y - b.y) <= tolerance
}
