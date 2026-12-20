import { ENGINE_IDS, SEARCH_ENGINES } from '../../shared/search-engines'
import { permissionLabel } from '../../shared/permissions'
import { CLEAR_RANGES, type ClearRange, type CursorSiteRule, type Settings, type StartupMode } from '../../shared/types'
import { normaliseSiteInput } from '../../shared/url'
import { api, h, header, iconEl, modal, toggle } from './common'

const SECTIONS = [
  ['games', 'Games'],
  ['appearance', 'Appearance'],
  ['search', 'Search engine'],
  ['startup', 'On startup'],
  ['privacy', 'Privacy and security']
] as const

const main = h('div', { class: 'main' })
const sidebar = h('nav', { class: 'sidebar' })
for (const [id, label] of SECTIONS) sidebar.append(h('a', { href: `#${id}`, text: label }))
sidebar.append(h('a', { href: 'claudium://about/', text: 'About Claudium' }))
document.body.append(header('Settings'), h('div', { class: 'layout' }, sidebar, main))

let settings: Settings

const save = async (patch: Partial<Settings>): Promise<void> => {
  settings = await api.setSettings(patch)
}

function row(title: string, sub: string | null, control: Node): HTMLElement {
  return h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { text: title }), sub ? h('div', { class: 'sub', text: sub }) : null), control)
}

function urlInput(value: string, placeholder: string, onCommit: (v: string) => void): HTMLInputElement {
  const input = h('input', { class: 'text-input', value, placeholder, spellcheck: 'false', style: 'width:320px' })
  input.addEventListener('change', () => onCommit(input.value))
  return input
}

function ruleSelect(value: CursorSiteRule, onChange: (v: CursorSiteRule) => void): HTMLSelectElement {
  const select = h('select', { class: 'text-input' })
  select.append(h('option', { value: 'always', text: 'Always recentre', selected: value === 'always' }))
  select.append(h('option', { value: 'never', text: 'Never recentre', selected: value === 'never' }))
  select.addEventListener('change', () => onChange(select.value as CursorSiteRule))
  return select
}

function games(): HTMLElement {
  const card = h(
    'div',
    { class: 'card' },
    row(
      'Recentre cursor when a game releases the mouse',
      'When a game unlocks the mouse (for example pressing E for the inventory), the cursor moves to the centre of the page, like Minecraft Java.',
      toggle(settings.cursorRecentre, (v) => void save({ cursorRecentre: v }))
    )
  )
  const setSites = (sites: Record<string, CursorSiteRule>): void => void save({ cursorSites: sites }).then(render)
  for (const [site, rule] of Object.entries(settings.cursorSites).sort(([a], [b]) => a.localeCompare(b))) {
    card.append(
      h(
        'div',
        { class: 'row', style: 'padding-left:40px' },
        h('span', { class: 'grow ellipsis', text: site === 'file' ? 'Local files (file://)' : site }),
        ruleSelect(rule, (v) => setSites({ ...settings.cursorSites, [site]: v })),
        h('button', {
          class: 'icon-btn',
          title: 'Remove',
          onclick: () => {
            const next = { ...settings.cursorSites }
            delete next[site]
            setSites(next)
          }
        }, iconEl('delete', 18))
      )
    )
  }
  const input = h('input', { class: 'text-input', placeholder: 'Add a site, e.g. eaglercraft.com', spellcheck: 'false', style: 'flex:1' })
  let newRule: CursorSiteRule = 'always'
  const add = (): void => {
    const key = normaliseSiteInput(input.value)
    if (key) setSites({ ...settings.cursorSites, [key]: newRule })
  }
  input.addEventListener('keydown', (e) => e.key === 'Enter' && add())
  card.append(
    h(
      'div',
      { class: 'row', style: 'padding-left:40px' },
      input,
      ruleSelect(newRule, (v) => (newRule = v)),
      h('button', { class: 'btn', text: 'Add', onclick: add })
    )
  )
  return h('section', { id: 'games' }, h('div', { class: 'section-title', text: 'Games' }), card)
}

function appearance(): HTMLElement {
  return h(
    'section',
    { id: 'appearance' },
    h('div', { class: 'section-title', text: 'Appearance' }),
    h(
      'div',
      { class: 'card' },
      row('Show home button', settings.homepage ? settings.homepage : 'New Tab page', toggle(settings.showHomeButton, (v) => void save({ showHomeButton: v }))),
      row(
        'Home page',
        'Leave empty to use the New Tab page',
        urlInput(settings.homepage, 'New Tab page', (v) => void save({ homepage: v }).then(render))
      ),
      row('Show bookmarks bar', null, toggle(settings.showBookmarksBar, (v) => void save({ showBookmarksBar: v })))
    )
  )
}

function search(): HTMLElement {
  const select = h('select', { class: 'text-input' })
  for (const id of ENGINE_IDS) select.append(h('option', { value: id, text: SEARCH_ENGINES[id].name, selected: id === settings.searchEngine }))
  select.addEventListener('change', () => void save({ searchEngine: select.value as Settings['searchEngine'] }))
  return h(
    'section',
    { id: 'search' },
    h('div', { class: 'section-title', text: 'Search engine' }),
    h('div', { class: 'card' }, row('Search engine used in the address bar', null, select))
  )
}

function startup(): HTMLElement {
  const options: [StartupMode, string][] = [
    ['newtab', 'Open the New Tab page'],
    ['continue', 'Continue where you left off'],
    ['pages', 'Open a specific page or set of pages']
  ]
  const card = h('div', { class: 'card' })
  for (const [mode, label] of options) {
    const radio = h('input', { type: 'radio', name: 'startup', value: mode })
    radio.checked = settings.startup === mode
    radio.addEventListener('change', () => void save({ startup: mode }).then(render))
    card.append(h('label', { class: 'row', style: 'cursor:pointer' }, radio, h('span', { class: 'grow', text: label })))
  }
  if (settings.startup === 'pages') {
    settings.startupPages.forEach((url, i) => {
      card.append(
        h(
          'div',
          { class: 'row', style: 'padding-left:52px' },
          h('span', { class: 'grow ellipsis', text: url }),
          h('button', {
            class: 'icon-btn',
            title: 'Remove',
            html: '',
            onclick: () => void save({ startupPages: settings.startupPages.filter((_, j) => j !== i) }).then(render)
          }, iconEl('delete', 18))
        )
      )
    })
    const add = urlInput('', 'Add a new page (e.g. example.com)', (v) => {
      if (v.trim()) void save({ startupPages: [...settings.startupPages, v] }).then(render)
    })
    card.append(h('div', { class: 'row', style: 'padding-left:52px' }, add))
  }
  return h('section', { id: 'startup' }, h('div', { class: 'section-title', text: 'On startup' }), card)
}

async function privacy(): Promise<HTMLElement> {
  const perms = await api.getPermissions()
  const sites = h('div', { class: 'card' }, h('h2', { text: 'Site settings' }))
  const origins = Object.keys(perms).sort()
  if (!origins.length) sites.append(h('div', { class: 'row muted', text: 'No sites have asked for permissions yet.' }))
  for (const origin of origins) {
    for (const [key, decision] of Object.entries(perms[origin]!)) {
      const select = h('select', { class: 'text-input' })
      for (const [v, label] of [['allow', 'Allow'], ['block', 'Block'], ['ask', 'Ask (default)']] as const) {
        select.append(h('option', { value: v, text: label, selected: v === decision }))
      }
      select.addEventListener('change', () => {
        const v = select.value
        void api.setPermission(origin, key, v === 'ask' ? null : (v as 'allow' | 'block'))
      })
      sites.append(row(origin, permissionLabel(key), select))
    }
  }
  return h(
    'section',
    { id: 'privacy' },
    h('div', { class: 'section-title', text: 'Privacy and security' }),
    h('div', { class: 'card' }, row('Clear browsing data', 'Clear history, cookies, cache and more', h('button', { class: 'btn', text: 'Clear data', onclick: clearDialog }))),
    sites
  )
}

function clearDialog(): void {
  const range = h('select', { class: 'text-input' })
  const labels: Record<ClearRange, string> = { hour: 'Last hour', day: 'Last 24 hours', week: 'Last 7 days', month: 'Last 4 weeks', all: 'All time' }
  for (const r of CLEAR_RANGES) range.append(h('option', { value: r, text: labels[r], selected: r === 'all' }))
  const check = (label: string, on: boolean): [HTMLElement, HTMLInputElement] => {
    const input = h('input', { type: 'checkbox' })
    input.checked = on
    return [h('label', { class: 'check' }, input, label), input]
  }
  const [historyRow, history] = check('Browsing history', true)
  const [downloadsRow, downloads] = check('Download history', false)
  const [cookiesRow, cookies] = check('Cookies and other site data (all time; signs you out of most sites)', true)
  const [cacheRow, cache] = check('Cached images and files (all time)', true)
  modal((close) => [
    h('h2', { text: 'Clear browsing data' }),
    h('label', {}, 'Time range', range),
    historyRow,
    downloadsRow,
    cookiesRow,
    cacheRow,
    h(
      'div',
      { class: 'dialog-actions' },
      h('button', { class: 'btn', text: 'Cancel', onclick: close }),
      h('button', {
        class: 'btn primary',
        text: 'Clear data',
        onclick: async () => {
          await api.clearBrowsingData({
            range: range.value as ClearRange,
            history: history.checked,
            downloads: downloads.checked,
            cookies: cookies.checked,
            cache: cache.checked
          })
          close()
        }
      })
    )
  ])
}

async function render(): Promise<void> {
  settings = await api.getSettings()
  const y = window.scrollY
  main.replaceChildren(games(), appearance(), search(), startup(), await privacy())
  window.scrollTo(0, y)
}

void render().then(() => {
  if (location.hash === '#clear') clearDialog()
  else if (location.hash) document.querySelector(location.hash)?.scrollIntoView()
})
api.onChanged((topic) => (topic === 'settings' || topic === 'permissions') && void render())
