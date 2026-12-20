import { JsonFile } from './store'
import { isInt, isRecord } from './validate'

/** Chrome's zoom steps, in percent. */
export const ZOOM_STEPS = [25, 33, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300, 400, 500]

export function nextZoom(current: number, direction: 1 | -1): number {
  if (direction > 0) return ZOOM_STEPS.find((z) => z > current + 0.5) ?? ZOOM_STEPS[ZOOM_STEPS.length - 1]!
  return [...ZOOM_STEPS].reverse().find((z) => z < current - 0.5) ?? ZOOM_STEPS[0]!
}

/** Per-site (per host) zoom, persisted across restarts. */
export class ZoomStore {
  private readonly file = new JsonFile('zoom.json')
  private readonly levels = new Map<string, number>()

  constructor() {
    const raw = this.file.read()
    if (isRecord(raw)) for (const [host, v] of Object.entries(raw)) if (isInt(v, 25, 500)) this.levels.set(host, v)
  }

  get(host: string): number {
    return this.levels.get(host) ?? 100
  }

  set(host: string, percent: number): void {
    if (percent === 100) this.levels.delete(host)
    else this.levels.set(host, percent)
    this.file.write(() => Object.fromEntries(this.levels))
  }
}
