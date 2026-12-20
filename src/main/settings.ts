import { ENGINE_IDS } from '../shared/search-engines'
import { CURSOR_SITE_RULES, STARTUP_MODES, type CursorSiteRule, type Settings } from '../shared/types'
import { normaliseSiteInput, toUrl } from '../shared/url'
import { Signal } from './signal'
import { JsonFile } from './store'
import { isBool, isOneOf, isRecord, isStr, isStrArray } from './validate'

export const START_PAGE = 'https://play.eaglercraftranked.com/client/current/'

export const DEFAULT_SETTINGS: Settings = {
  searchEngine: 'google',
  startup: 'pages',
  startupPages: [START_PAGE],
  homepage: START_PAGE,
  showHomeButton: false,
  showBookmarksBar: true,
  cursorRecentre: true,
  cursorSites: {}
}

/** Keeps only valid fields; URLs typed in settings are normalised like the omnibox does. */
export function sanitizeSettings(raw: unknown): Partial<Settings> {
  if (!isRecord(raw)) return {}
  const out: Partial<Settings> = {}
  if (isOneOf(raw.searchEngine, ENGINE_IDS)) out.searchEngine = raw.searchEngine
  if (isOneOf(raw.startup, STARTUP_MODES)) out.startup = raw.startup
  if (isStrArray(raw.startupPages, 50, 4096)) {
    out.startupPages = raw.startupPages.map((p) => toUrl(p)).filter((u): u is string => u !== null)
  }
  if (isStr(raw.homepage, 4096)) {
    const u = raw.homepage.trim() === '' ? '' : toUrl(raw.homepage)
    if (u !== null) out.homepage = u
  }
  if (isBool(raw.showHomeButton)) out.showHomeButton = raw.showHomeButton
  if (isBool(raw.showBookmarksBar)) out.showBookmarksBar = raw.showBookmarksBar
  if (isBool(raw.cursorRecentre)) out.cursorRecentre = raw.cursorRecentre
  if (isRecord(raw.cursorSites)) {
    const sites: Record<string, CursorSiteRule> = {}
    for (const [site, rule] of Object.entries(raw.cursorSites).slice(0, 500)) {
      const key = isStr(site, 300) ? normaliseSiteInput(site) : null
      if (key && isOneOf(rule, CURSOR_SITE_RULES)) sites[key] = rule
    }
    out.cursorSites = sites
  }
  return out
}

export class SettingsStore {
  private readonly file = new JsonFile('settings.json')
  private current: Settings
  readonly changed = new Signal()

  constructor() {
    this.current = { ...DEFAULT_SETTINGS, ...sanitizeSettings(this.file.read()) }
  }

  get data(): Readonly<Settings> {
    return this.current
  }

  update(patch: Partial<Settings>): Settings {
    this.current = { ...this.current, ...patch }
    this.file.write(() => this.current)
    this.changed.emit()
    return { ...this.current }
  }
}
