import { app, shell, type DownloadItem, type Session, type WebContents } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import type { DownloadAction, DownloadInfo } from '../shared/types'
import { Signal } from './signal'
import { JsonFile } from './store'
import { isInt, isOneOf, isRecord, isStr } from './validate'

const STATES = ['progressing', 'paused', 'completed', 'cancelled', 'interrupted'] as const

function isInfo(v: unknown): v is DownloadInfo {
  return (
    isRecord(v) &&
    isStr(v.id, 64) &&
    isStr(v.url, 8192) &&
    isStr(v.filename, 1024) &&
    isStr(v.path, 4096) &&
    isOneOf(v.state, STATES) &&
    isInt(v.received, 0) &&
    isInt(v.total, 0) &&
    isInt(v.started, 0)
  )
}

/** "file.zip" -> "file (1).zip" until the name is free. */
function uniquePath(dir: string, filename: string): string {
  const ext = extname(filename)
  const stem = filename.slice(0, filename.length - ext.length) || 'download'
  let candidate = join(dir, filename || 'download')
  for (let i = 1; existsSync(candidate); i++) candidate = join(dir, `${stem} (${i})${ext}`)
  return candidate
}

interface Entry {
  info: DownloadInfo
  item: DownloadItem | null
}

export class DownloadManager {
  private readonly file = new JsonFile('downloads.json')
  private readonly entries = new Map<string, Entry>()
  private session: Session | null = null
  readonly changed = new Signal()
  /** Fired when a new download starts, with the tab that started it (if any). */
  readonly started = new Signal<{ info: DownloadInfo; source: WebContents | null }>()

  constructor() {
    const raw = this.file.read()
    if (Array.isArray(raw)) {
      for (const v of raw) {
        if (!isInfo(v)) continue
        // Anything unfinished when Claudium last closed is now interrupted.
        if (v.state === 'progressing' || v.state === 'paused') v.state = 'interrupted'
        this.entries.set(v.id, { info: v, item: null })
      }
    }
  }

  attach(session: Session): void {
    this.session = session
    session.on('will-download', (_event, item, source) => {
      const path = uniquePath(app.getPath('downloads'), item.getFilename())
      item.setSavePath(path)
      const info: DownloadInfo = {
        id: randomUUID(),
        url: item.getURL(),
        filename: basename(path),
        path,
        state: 'progressing',
        received: 0,
        total: item.getTotalBytes(),
        started: Date.now()
      }
      const entry: Entry = { info, item }
      this.entries.set(info.id, entry)

      item.on('updated', (_e, state) => {
        info.state = state === 'interrupted' ? 'interrupted' : item.isPaused() ? 'paused' : 'progressing'
        info.received = item.getReceivedBytes()
        info.total = item.getTotalBytes()
        this.changed.emit()
      })
      item.once('done', (_e, state) => {
        info.state = state
        info.received = item.getReceivedBytes()
        entry.item = null
        this.persist()
      })
      this.persist()
      this.started.emit({ info, source: source ?? null })
    })
  }

  private persist(): void {
    this.file.write(() => [...this.entries.values()].map((e) => e.info))
    this.changed.emit()
  }

  list(): DownloadInfo[] {
    return [...this.entries.values()].map((e) => ({ ...e.info })).sort((a, b) => b.started - a.started)
  }

  /** Downloads started since `since` (for the toolbar panel). */
  recent(since: number): DownloadInfo[] {
    return this.list().filter((d) => d.started >= since).slice(0, 10)
  }

  action(id: string, action: DownloadAction): void {
    const entry = this.entries.get(id)
    if (!entry) return
    const { info, item } = entry
    switch (action) {
      case 'open':
        if (info.state === 'completed') void shell.openPath(info.path)
        break
      case 'show':
        shell.showItemInFolder(info.path)
        break
      case 'pause':
        item?.pause()
        break
      case 'resume':
        if (item?.canResume()) item.resume()
        break
      case 'cancel':
        item?.cancel()
        break
      case 'retry':
        if (info.state !== 'progressing' && info.state !== 'paused') {
          this.entries.delete(id)
          this.session?.downloadURL(info.url)
          this.persist()
        }
        break
      case 'remove':
        if (!item) {
          this.entries.delete(id)
          this.persist()
        }
        break
    }
  }

  /** Removes finished downloads (optionally only those started since `since`). */
  clear(since = 0): void {
    for (const [id, e] of this.entries) if (!e.item && e.info.started >= since) this.entries.delete(id)
    this.persist()
  }
}
