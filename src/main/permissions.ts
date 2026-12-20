import type { PermissionRequest, Session, WebContents } from 'electron'
import type { PermissionDecision, SitePermissions } from '../shared/types'
import { isInternal, originOf } from '../shared/url'
import { Signal } from './signal'
import { JsonFile } from './store'
import { isOneOf, isRecord } from './validate'

/** Needed by games (and harmless), so allowed without asking. */
const AUTO_ALLOW = new Set(['pointerLock', 'fullscreen', 'clipboard-sanitized-write', 'mediaKeySystem'])

export type PromptResult = PermissionDecision | 'dismiss'
export type Prompter = (wc: WebContents, origin: string, keys: string[]) => Promise<PromptResult>

/** Maps Electron's permission names to the keys we store and show. */
function keysForRequest(permission: string, details: PermissionRequest): string[] {
  if (permission === 'media') {
    const types = 'mediaTypes' in details ? (details.mediaTypes ?? []) : []
    const keys: string[] = []
    if (types.includes('video')) keys.push('camera')
    if (types.includes('audio')) keys.push('microphone')
    return keys.length ? keys : ['camera', 'microphone']
  }
  return [normalise(permission)]
}

function normalise(permission: string): string {
  if (permission === 'midiSysex') return 'midi'
  if (permission === 'top-level-storage-access') return 'storage-access'
  return permission
}

export class PermissionManager {
  private readonly file = new JsonFile('permissions.json')
  private readonly sites = new Map<string, Map<string, PermissionDecision>>()
  private prompter: Prompter | null = null
  readonly changed = new Signal()

  constructor() {
    const raw = this.file.read()
    if (!isRecord(raw)) return
    for (const [origin, perms] of Object.entries(raw)) {
      if (!isRecord(perms)) continue
      const m = new Map<string, PermissionDecision>()
      for (const [k, v] of Object.entries(perms)) if (isOneOf(v, ['allow', 'block'] as const)) m.set(k, v)
      if (m.size) this.sites.set(origin, m)
    }
  }

  setPrompter(p: Prompter): void {
    this.prompter = p
  }

  get(origin: string, key: string): PermissionDecision | undefined {
    return this.sites.get(origin)?.get(key)
  }

  set(origin: string, key: string, decision: PermissionDecision | null): void {
    let m = this.sites.get(origin)
    if (decision === null) {
      m?.delete(key)
      if (m && m.size === 0) this.sites.delete(origin)
    } else {
      if (!m) this.sites.set(origin, (m = new Map()))
      m.set(key, decision)
    }
    this.file.write(() => this.all())
    this.changed.emit()
  }

  all(): SitePermissions {
    const out: SitePermissions = {}
    for (const [origin, m] of this.sites) out[origin] = Object.fromEntries(m)
    return out
  }

  attach(session: Session): void {
    session.setPermissionRequestHandler((wc, permission, callback, details) => {
      if (AUTO_ALLOW.has(permission)) return callback(true)
      const url = details.requestingUrl || wc.getURL()
      const origin = originOf(url)
      if (!origin || isInternal(url)) return callback(false)

      const keys = keysForRequest(permission, details)
      const decisions = keys.map((k) => this.get(origin, k))
      if (decisions.some((d) => d === 'block')) return callback(false)
      if (decisions.every((d) => d === 'allow')) return callback(true)
      if (!this.prompter) return callback(false)

      void this.prompter(wc, origin, keys).then((result) => {
        if (result !== 'dismiss') for (const k of keys) this.set(origin, k, result)
        callback(result === 'allow')
      })
    })

    session.setPermissionCheckHandler((_wc, permission, requestingOrigin, details) => {
      if (AUTO_ALLOW.has(permission)) return true
      const origin = originOf(requestingOrigin)
      if (!origin) return false
      let keys: string[]
      if (permission === 'media') {
        const t = details.mediaType
        keys = t === 'video' ? ['camera'] : t === 'audio' ? ['microphone'] : ['camera', 'microphone']
      } else {
        keys = [normalise(permission)]
      }
      return keys.every((k) => this.get(origin, k) === 'allow')
    })
  }
}
