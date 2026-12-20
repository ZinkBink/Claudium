import type { HistoryEntry } from '../shared/types'
import { Signal } from './signal'
import { JsonFile } from './store'
import { isInt, isRecord, isStr } from './validate'

const RECORDABLE = /^(https?|file):/i

function isEntry(v: unknown): v is HistoryEntry {
  return (
    isRecord(v) &&
    isStr(v.url, 8192) &&
    isStr(v.title, 4096) &&
    isInt(v.lastVisit, 0) &&
    isInt(v.visitCount, 0) &&
    (v.favicon === undefined || isStr(v.favicon, 4096))
  )
}

export class HistoryStore {
  private readonly file = new JsonFile('history.json')
  private readonly entries = new Map<string, HistoryEntry>()
  readonly changed = new Signal()

  constructor() {
    const raw = this.file.read()
    if (Array.isArray(raw)) for (const e of raw) if (isEntry(e)) this.entries.set(e.url, e)
  }

  private persist(): void {
    this.file.write(() => [...this.entries.values()])
    this.changed.emit()
  }

  record(url: string, title: string): void {
    if (!RECORDABLE.test(url)) return
    const e = this.entries.get(url)
    if (e) {
      e.visitCount++
      e.lastVisit = Date.now()
      if (title && title !== url) e.title = title
    } else {
      this.entries.set(url, { url, title: title || url, lastVisit: Date.now(), visitCount: 1 })
    }
    this.persist()
  }

  setTitle(url: string, title: string): void {
    const e = this.entries.get(url)
    if (e && title && e.title !== title) {
      e.title = title
      this.persist()
    }
  }

  setFavicon(url: string, favicon: string): void {
    const e = this.entries.get(url)
    if (e && /^https?:/i.test(favicon) && favicon.length < 4096 && e.favicon !== favicon) {
      e.favicon = favicon
      this.persist()
    }
  }

  faviconFor(url: string): string | null {
    const exact = this.entries.get(url)?.favicon
    if (exact) return exact
    // Fall back to any page on the same origin.
    let origin: string
    try {
      origin = new URL(url).origin
    } catch {
      return null
    }
    for (const e of this.entries.values()) if (e.favicon && e.url.startsWith(origin + '/')) return e.favicon
    return null
  }

  query(text: string, limit: number, offset: number): HistoryEntry[] {
    const q = text.trim().toLowerCase()
    const list = [...this.entries.values()]
      .filter((e) => !q || e.url.toLowerCase().includes(q) || e.title.toLowerCase().includes(q))
      .sort((a, b) => b.lastVisit - a.lastVisit)
    return list.slice(offset, offset + limit)
  }

  /** Ranked matches for the omnibox. */
  suggest(text: string, count: number): HistoryEntry[] {
    const q = text.trim().toLowerCase()
    if (!q) return []
    const now = Date.now()
    const scored: { e: HistoryEntry; score: number }[] = []
    for (const e of this.entries.values()) {
      const bare = e.url.toLowerCase().replace(/^https?:\/\/(www\.)?/, '')
      const prefix = bare.startsWith(q)
      if (!prefix && !bare.includes(q) && !e.title.toLowerCase().includes(q)) continue
      const ageDays = (now - e.lastVisit) / 86_400_000
      scored.push({ e, score: (prefix ? 100 : 0) + Math.min(e.visitCount, 50) * 2 - Math.min(ageDays, 60) })
    }
    return scored.sort((a, b) => b.score - a.score).slice(0, count).map((s) => s.e)
  }

  top(count: number): HistoryEntry[] {
    return [...this.entries.values()]
      .filter((e) => /^https?:/i.test(e.url))
      .sort((a, b) => b.visitCount - a.visitCount || b.lastVisit - a.lastVisit)
      .slice(0, count)
  }

  remove(urls: string[]): void {
    for (const u of urls) this.entries.delete(u)
    this.persist()
  }

  /** Removes entries visited at or after `since` (0 = everything). */
  clear(since: number): void {
    for (const [url, e] of this.entries) if (e.lastVisit >= since) this.entries.delete(url)
    this.persist()
  }
}
