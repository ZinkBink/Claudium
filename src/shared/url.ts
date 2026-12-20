// Pure URL helpers (no Node / Electron imports) so they can be unit-tested.
import { searchUrl } from './search-engines'
import type { SearchEngineId, Security } from './types'

export const NEWTAB_URL = 'claudium://newtab/'

/** Schemes Claudium will load from the omnibox, bookmarks and settings. */
const ALLOWED_SCHEMES = new Set(['http', 'https', 'file', 'claudium'])

export function isInternal(url: string): boolean {
  return url.toLowerCase().startsWith('claudium:')
}

export function isNavigable(url: string): boolean {
  if (url === 'about:blank') return true
  try {
    return ALLOWED_SCHEMES.has(new URL(url).protocol.slice(0, -1))
  } catch {
    return false
  }
}

function tryUrl(s: string): string | null {
  try {
    return new URL(s).href
  } catch {
    return null
  }
}

/**
 * Turns omnibox text into a URL, or returns null if it should be a search.
 * Mirrors Chrome's main heuristics: explicit schemes, localhost / IPs,
 * domain-looking text, and Windows paths.
 */
export function toUrl(input: string): string | null {
  const s = input.trim()
  if (!s) return null

  // Windows path, e.g. C:\games\test.html
  if (/^[a-z]:[\\/]/i.test(s)) return tryUrl('file:///' + encodeURI(s.replace(/\\/g, '/')))

  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(s)
  // "localhost:8080" also matches the scheme pattern; a digit after the colon means host:port.
  if (scheme && !/^\d/.test(s.slice(scheme[0].length))) {
    const name = scheme[1]!.toLowerCase()
    if (name === 'chrome') return tryUrl('claudium:' + s.slice(scheme[0].length))
    if (name === 'about') return s.toLowerCase() === 'about:blank' ? 'about:blank' : null
    if (!ALLOWED_SCHEMES.has(name)) return null
    return tryUrl(s)
  }

  if (/\s/.test(s)) return null
  const host = s.split(/[/?#]/)[0]!
  if (
    /^localhost(:\d+)?$/i.test(host) ||
    /^\d{1,3}(\.\d{1,3}){3}(:\d+)?$/.test(host) ||
    /^\[[0-9a-f:.]+\](:\d+)?$/i.test(host)
  ) {
    return tryUrl('http://' + s)
  }
  if (/^([a-z0-9-]+\.)+[a-z][a-z0-9-]+\.?(:\d+)?$/i.test(host)) return tryUrl('https://' + s)
  return null
}

export function resolveInput(input: string, engine: SearchEngineId): string {
  return toUrl(input) ?? searchUrl(engine, input.trim())
}

export function certErrorUrl(url: string, error: string): string {
  return `claudium://certerror/?url=${encodeURIComponent(url)}&error=${encodeURIComponent(error)}`
}

/** The URL a tab "really" shows: the blocked site for a certificate warning page. */
export function effectiveUrl(url: string): string {
  if (url.startsWith('claudium://certerror/')) {
    try {
      return new URL(url).searchParams.get('url') ?? url
    } catch {
      return url
    }
  }
  return url
}

/** Text for the omnibox. */
export function displayUrl(url: string): string {
  if (url === '' || url === 'about:blank' || url.startsWith(NEWTAB_URL)) return ''
  return effectiveUrl(url)
}

export function securityOf(url: string): Security {
  if (url.startsWith('claudium://certerror/')) return 'insecure'
  if (url.startsWith(NEWTAB_URL) || url === '') return 'none'
  if (url.startsWith('https:')) return 'secure'
  if (url.startsWith('http:')) return 'insecure'
  if (url.startsWith('file:')) return 'file'
  if (isInternal(url)) return 'internal'
  return 'none'
}

export function originOf(url: string): string | null {
  try {
    const o = new URL(url).origin
    return o === 'null' ? null : o
  } catch {
    return null
  }
}

/** Key for per-site cursor settings: the host (with port), or "file" for local files. */
export function cursorSiteKey(url: string): string {
  if (url.toLowerCase().startsWith('file:')) return 'file'
  return hostOf(effectiveUrl(url)).toLowerCase()
}

/** Turns what the user typed in settings ("eaglercraft.com", a full URL, "file") into a site key. */
export function normaliseSiteInput(input: string): string | null {
  const s = input.trim().toLowerCase()
  if (!s) return null
  if (s === 'file' || s.startsWith('file:')) return 'file'
  try {
    const host = new URL(s.includes('://') ? s : `https://${s}`).host
    return host || null
  } catch {
    return null
  }
}

export function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return ''
  }
}
