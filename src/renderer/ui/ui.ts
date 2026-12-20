// Browser chrome: tab strip, toolbar, omnibox, bookmarks bar and popups.
import './ui.css'
import { BOOKMARKS_H, TABSTRIP_H, TOOLBAR_H, WINDOW_CONTROLS_W } from '../../shared/layout'
import { permissionLabel } from '../../shared/permissions'
import type { AuthPrompt, BarItem, DownloadInfo, PermissionPrompt, Suggestion, TabInfo, UiCommand, UiState } from '../../shared/types'
import { byId, formatBytes, h, hostname } from '../shared/dom'
import { icon, type IconName } from '../shared/icons'
import logoUrl from '../shared/logo.svg'

const api = window.claudiumUi
const send = (cmd: UiCommand): void => api.send(cmd)

const root = document.documentElement.style
root.setProperty('--tabstrip-h', `${TABSTRIP_H}px`)
root.setProperty('--toolbar-h', `${TOOLBAR_H}px`)
root.setProperty('--bookmarks-h', `${BOOKMARKS_H}px`)
root.setProperty('--controls-w', `${WINDOW_CONTROLS_W}px`)

const el = {
  tabs: byId('tabs'),
  newTab: byId<HTMLButtonElement>('new-tab'),
  back: byId<HTMLButtonElement>('back'),
  forward: byId<HTMLButtonElement>('forward'),
  reload: byId<HTMLButtonElement>('reload'),
  home: byId<HTMLButtonElement>('home'),
  omnibox: byId('omnibox'),
  siteIcon: byId('site-icon'),
  siteLabel: byId('site-label'),
  address: byId<HTMLInputElement>('address'),
  zoom: byId<HTMLButtonElement>('zoom-chip'),
  star: byId<HTMLButtonElement>('star'),
  downloadsBtn: byId<HTMLButtonElement>('downloads-btn'),
  menu: byId<HTMLButtonElement>('menu'),
  bar: byId('bookmarks-bar'),
  catcher: byId('catcher'),
  suggestions: byId('suggestions'),
  starPopup: byId('star-popup'),
  starHeading: byId('star-heading'),
  starName: byId<HTMLInputElement>('star-name'),
  starFolder: byId<HTMLSelectElement>('star-folder'),
  starRemove: byId<HTMLButtonElement>('star-remove'),
  starDone: byId<HTMLButtonElement>('star-done'),
  permission: byId('permission-popup'),
  auth: byId('auth-popup'),
  downloads: byId('downloads-popup')
}

el.newTab.innerHTML = icon('add')
el.back.innerHTML = icon('back')
el.forward.innerHTML = icon('forward')
el.home.innerHTML = icon('home')
el.menu.innerHTML = icon('more')
el.downloadsBtn.innerHTML = icon('download')

let state: UiState | null = null

/** Favicon to show for a tab or bookmark. */
function faviconFor(url: string, favicon: string | null): string | null {
  if (favicon) return favicon
  if (url.startsWith('claudium:')) return logoUrl
  if (/^https?:/i.test(url)) {
    try {
      return new URL(url).origin + '/favicon.ico'
    } catch {
      return null
    }
  }
  return null
}

function setIcon(container: HTMLElement, src: string | null, fallback: IconName): void {
  const img = container.querySelector('img')
  if (src) {
    if (img && img.getAttribute('src') === src) return
    const next = h('img', { src, alt: '' })
    next.addEventListener('error', () => {
      next.remove()
      container.insertAdjacentHTML('beforeend', icon(fallback, 16))
    })
    container.querySelectorAll('img, svg').forEach((n) => n.remove())
    container.append(next)
  } else if (!container.querySelector('svg')) {
    img?.remove()
    container.insertAdjacentHTML('beforeend', icon(fallback, 16))
  }
}

// ============================================================================
// Popups. While one is open, main stretches this view over the page.
// ============================================================================

type PopupName = 'suggestions' | 'star' | 'permission' | 'auth' | 'downloads'
const popups: Record<PopupName, HTMLElement> = {
  suggestions: el.suggestions,
  star: el.starPopup,
  permission: el.permission,
  auth: el.auth,
  downloads: el.downloads
}
let openPopup: PopupName | null = null

function showPopup(name: PopupName, anchor: DOMRect, align: 'left' | 'right' | 'stretch'): void {
  for (const [n, p] of Object.entries(popups)) if (n !== name) p.hidden = true
  const p = popups[name]
  p.hidden = false
  p.style.top = `${anchor.bottom + 4}px`
  if (align === 'stretch') {
    p.style.left = `${anchor.left}px`
    p.style.width = `${anchor.width}px`
  } else if (align === 'left') {
    p.style.left = `${Math.max(8, anchor.left)}px`
  } else {
    p.style.left = `${Math.max(8, anchor.right - p.offsetWidth)}px`
  }
  el.catcher.hidden = false
  if (!openPopup) send({ t: 'setOverlay', open: true, focusPage: false })
  openPopup = name
}

function hidePopup(focusPage: boolean): void {
  if (!openPopup) return
  popups[openPopup].hidden = true
  openPopup = null
  el.catcher.hidden = true
  send({ t: 'setOverlay', open: false, focusPage })
}

/** Closing a popup by clicking elsewhere or pressing Escape. */
function dismissPopup(): void {
  if (openPopup === 'star') commitStar()
  if (openPopup === 'permission' && currentPermission) {
    send({ t: 'permission', id: currentPermission.id, decision: 'dismiss' })
    currentPermission = null
  }
  if (openPopup === 'auth' && currentAuth) {
    send({ t: 'authCancel', id: currentAuth.id })
    currentAuth = null
  }
  if (openPopup === 'suggestions') {
    hidePopup(false)
    return
  }
  hidePopup(true)
}

el.catcher.addEventListener('mousedown', (e) => {
  e.preventDefault()
  dismissPopup()
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && openPopup && openPopup !== 'suggestions') {
    e.preventDefault()
    dismissPopup()
  }
})

// ============================================================================
// Tabs
// ============================================================================

const tabEls = new Map<number, HTMLElement>()

interface Drag {
  id: number
  el: HTMLElement
  startX: number
  grab: number
  pointerId: number
  moved: boolean
}
let drag: Drag | null = null

function createTabEl(id: number): HTMLElement {
  const tab = h(
    'div',
    { class: 'tab', 'data-id': String(id) },
    h('div', { class: 'tab-icon' }, h('div', { class: 'spinner' })),
    h('span', { class: 'tab-title' }),
    h('button', { class: 'tab-audio', tabindex: '-1' }),
    h('button', { class: 'tab-close', tabindex: '-1', title: 'Close tab', html: icon('close', 14) })
  )
  const audio = tab.querySelector<HTMLButtonElement>('.tab-audio')!
  const close = tab.querySelector<HTMLButtonElement>('.tab-close')!

  for (const b of [audio, close]) b.addEventListener('pointerdown', (e) => e.stopPropagation())
  close.addEventListener('click', () => send({ t: 'closeTab', id }))
  audio.addEventListener('click', () => send({ t: 'muteTab', id }))

  tab.addEventListener('mousedown', (e) => {
    if (e.button === 1) e.preventDefault() // no autoscroll
  })
  tab.addEventListener('auxclick', (e) => {
    if (e.button === 1) send({ t: 'closeTab', id })
  })
  tab.addEventListener('contextmenu', (e) => {
    e.preventDefault()
    send({ t: 'tabMenu', id })
  })
  tab.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    send({ t: 'activateTab', id })
    drag = { id, el: tab, startX: e.clientX, grab: e.clientX - tab.getBoundingClientRect().left, pointerId: e.pointerId, moved: false }
    tab.setPointerCapture(e.pointerId)
  })
  tab.addEventListener('pointermove', (e) => onDragMove(e))
  tab.addEventListener('pointerup', () => onDragEnd())
  tab.addEventListener('pointercancel', () => onDragEnd())
  return tab
}

function onDragMove(e: PointerEvent): void {
  if (!drag || e.pointerId !== drag.pointerId) return
  if (!drag.moved && Math.abs(e.clientX - drag.startX) < 5) return
  drag.moved = true
  const d = drag
  d.el.classList.add('dragging')
  const pinned = d.el.classList.contains('pinned')
  const siblings = [...el.tabs.children].filter((c) => c !== d.el && c.classList.contains('pinned') === pinned) as HTMLElement[]
  const target = siblings.find((s) => {
    const r = s.getBoundingClientRect()
    return e.clientX < r.left + r.width / 2
  })
  if (target) {
    if (d.el.nextElementSibling !== target) el.tabs.insertBefore(d.el, target)
  } else {
    const last = siblings[siblings.length - 1]
    if (last && last.nextElementSibling !== d.el) last.after(d.el)
  }
  d.el.style.transform = ''
  const rest = d.el.getBoundingClientRect().left
  d.el.style.transform = `translateX(${e.clientX - d.grab - rest}px)`
}

function onDragEnd(): void {
  if (!drag) return
  const d = drag
  drag = null
  d.el.classList.remove('dragging')
  d.el.style.transform = ''
  if (d.moved) send({ t: 'moveTab', id: d.id, index: [...el.tabs.children].indexOf(d.el) })
  if (state) renderTabs(state)
}

function updateTabEl(tabEl: HTMLElement, t: TabInfo, active: boolean): void {
  tabEl.classList.toggle('active', active)
  tabEl.classList.toggle('pinned', t.pinned)
  tabEl.classList.toggle('loading', t.loading && !t.url.startsWith('claudium://newtab'))
  tabEl.title = t.title
  const title = tabEl.querySelector('.tab-title')!
  if (title.textContent !== t.title) title.textContent = t.title
  setIcon(tabEl.querySelector('.tab-icon')!, faviconFor(t.url, t.favicon), 'globe')
  const audio = tabEl.querySelector<HTMLButtonElement>('.tab-audio')!
  const showAudio = t.audible || t.muted
  audio.hidden = !showAudio
  if (showAudio) {
    const markup = icon(t.muted ? 'volumeOff' : 'volume', 14)
    if (audio.innerHTML !== markup) audio.innerHTML = markup
    audio.title = t.muted ? 'Unmute tab' : 'Mute tab'
  }
}

function renderTabs(s: UiState): void {
  if (drag?.moved) return // reordered locally until the drop
  const seen = new Set<number>()
  s.tabs.forEach((t, i) => {
    let tabEl = tabEls.get(t.id)
    if (!tabEl) {
      tabEl = createTabEl(t.id)
      tabEls.set(t.id, tabEl)
    }
    updateTabEl(tabEl, t, t.id === s.activeId)
    if (el.tabs.children[i] !== tabEl) el.tabs.insertBefore(tabEl, el.tabs.children[i] ?? null)
    seen.add(t.id)
  })
  for (const [id, tabEl] of tabEls) {
    if (!seen.has(id)) {
      tabEl.remove()
      tabEls.delete(id)
    }
  }
  // Hide close buttons on very narrow inactive tabs, like Chrome.
  requestAnimationFrame(() => {
    for (const tabEl of tabEls.values()) tabEl.classList.toggle('narrow', tabEl.offsetWidth < 72)
  })
}

el.newTab.addEventListener('click', () => send({ t: 'newTab' }))

// ============================================================================
// Toolbar & omnibox
// ============================================================================

let editing = false
let lastActiveId: number | null = null
let suggestions: Suggestion[] = []
let selected = -1
let suggestSeq = 0

function renderToolbar(s: UiState): void {
  const nav = s.nav
  el.back.disabled = !nav.canGoBack
  el.forward.disabled = !nav.canGoForward
  el.reload.innerHTML = icon(nav.loading ? 'close' : 'reload')
  el.reload.title = nav.loading ? 'Stop loading this page' : 'Reload'
  el.home.hidden = !s.showHomeButton

  if (s.activeId !== lastActiveId) {
    editing = false
    lastActiveId = s.activeId
  }
  if (!editing) el.address.value = nav.url

  const sec: Record<string, { icon: IconName; label: string }> = {
    secure: { icon: 'lock', label: '' },
    insecure: { icon: 'info', label: 'Not secure' },
    file: { icon: 'file', label: '' },
    internal: { icon: 'info', label: '' },
    none: { icon: 'search', label: '' }
  }
  const info = sec[nav.security] ?? sec.none!
  el.siteIcon.innerHTML = icon(info.icon, 16)
  el.siteLabel.textContent = info.label

  el.zoom.hidden = nav.zoomPercent === 100
  el.zoom.textContent = `${nav.zoomPercent}%`
  el.star.innerHTML = icon(nav.bookmarked ? 'starFilled' : 'star', 18)
  el.star.classList.toggle('starred', nav.bookmarked)
  el.star.hidden = nav.url === ''
  el.downloadsBtn.hidden = s.downloads.length === 0
}

el.back.addEventListener('click', () => send({ t: 'back' }))
el.forward.addEventListener('click', () => send({ t: 'forward' }))
el.reload.addEventListener('click', () => send({ t: state?.nav.loading ? 'stop' : 'reload' }))
el.home.addEventListener('click', () => send({ t: 'home' }))
el.zoom.addEventListener('click', () => send({ t: 'zoomReset' }))
el.menu.addEventListener('click', () => {
  const r = el.menu.getBoundingClientRect()
  send({ t: 'menu', x: r.right - 280, y: r.bottom })
})

el.address.addEventListener('focus', () => {
  el.omnibox.classList.add('focused')
  setTimeout(() => el.address.select(), 0)
})
el.address.addEventListener('blur', () => {
  el.omnibox.classList.remove('focused')
  if (openPopup === 'suggestions') hidePopup(false)
  if (!editing && state) el.address.value = state.nav.url
})
el.address.addEventListener('input', () => {
  editing = true
  void requestSuggestions()
})
el.address.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!suggestions.length) return
    e.preventDefault()
    selected = (selected + (e.key === 'ArrowDown' ? 1 : -1) + suggestions.length) % suggestions.length
    renderSuggestions()
  } else if (e.key === 'Enter') {
    e.preventDefault()
    const s = suggestions[selected]
    go(s && selected > 0 ? s.url : null)
  } else if (e.key === 'Escape') {
    e.preventDefault()
    if (openPopup === 'suggestions') {
      hidePopup(false)
    } else {
      editing = false
      el.address.value = state?.nav.url ?? ''
      el.address.blur()
      send({ t: 'setOverlay', open: false, focusPage: true })
    }
  }
})

/** Navigates to a chosen suggestion, or resolves the typed text in main. */
function go(url: string | null): void {
  const text = el.address.value
  editing = false
  suggestions = []
  if (openPopup === 'suggestions') hidePopup(false)
  el.address.blur()
  if (url) send({ t: 'openUrl', url, newTab: false })
  else if (text.trim()) send({ t: 'navigate', input: text })
}

async function requestSuggestions(): Promise<void> {
  const seq = ++suggestSeq
  const text = el.address.value
  if (!text.trim()) {
    suggestions = []
    if (openPopup === 'suggestions') hidePopup(false)
    return
  }
  const list = await api.suggest(text)
  if (seq !== suggestSeq || document.activeElement !== el.address) return
  suggestions = list
  selected = 0
  renderSuggestions()
  if (openPopup !== 'suggestions') showPopup('suggestions', el.omnibox.getBoundingClientRect(), 'stretch')
}

function renderSuggestions(): void {
  const kindIcon: Record<Suggestion['kind'], IconName> = { search: 'search', url: 'globe', history: 'history', bookmark: 'starFilled' }
  el.suggestions.replaceChildren(
    ...suggestions.map((s, i) => {
      const row = h(
        'div',
        { class: `sugg${i === selected ? ' selected' : ''}` },
        h('span', { html: icon(kindIcon[s.kind], 18) }),
        h('span', { class: 'title', text: s.title }),
        s.kind === 'history' || s.kind === 'bookmark' ? h('span', { class: 'url', text: `– ${s.url}` }) : null
      )
      row.addEventListener('mousedown', (e) => {
        e.preventDefault()
        go(i === 0 && s.kind === 'search' ? null : s.url)
      })
      return row
    })
  )
}

// ============================================================================
// Bookmarks bar
// ============================================================================

function renderBar(s: UiState): void {
  const show = s.showBookmarksBar && !s.fullscreen
  el.bar.hidden = !show
  document.body.classList.toggle('no-bar', !show)
  if (!show) return
  if (!s.bookmarksBar.length) {
    el.bar.replaceChildren(h('span', { class: 'bm-empty', text: 'For quick access, place your bookmarks here on the bookmarks bar.' }))
    return
  }
  el.bar.replaceChildren(...s.bookmarksBar.map(barButton))
}

function barButton(item: BarItem): HTMLElement {
  const btn = h('button', { class: 'bm', title: item.type === 'url' ? `${item.title}\n${item.url}` : item.title })
  const iconBox = h('span', { class: 'tab-icon' })
  btn.append(iconBox, h('span', { text: item.title || (item.type === 'url' ? hostname(item.url) : '') }))
  if (item.type === 'url') {
    setIcon(iconBox, faviconFor(item.url, item.favicon), 'globe')
    btn.addEventListener('click', (e) => send({ t: 'openUrl', url: item.url, newTab: e.ctrlKey }))
    btn.addEventListener('mousedown', (e) => e.button === 1 && e.preventDefault())
    btn.addEventListener('auxclick', (e) => e.button === 1 && send({ t: 'openUrl', url: item.url, newTab: true }))
  } else {
    iconBox.innerHTML = icon('folder', 16)
    btn.addEventListener('click', () => {
      const r = btn.getBoundingClientRect()
      send({ t: 'bookmarkFolderMenu', id: item.id, x: r.left, y: r.bottom })
    })
  }
  btn.addEventListener('contextmenu', (e) => {
    e.preventDefault()
    send({ t: 'bookmarkContextMenu', id: item.id, x: e.clientX, y: e.clientY })
  })
  return btn
}

// ============================================================================
// Star (bookmark) popup
// ============================================================================

let starId: string | null = null

async function openStar(): Promise<void> {
  const info = await api.star()
  if (!info) return
  starId = info.bookmark.id
  el.starHeading.textContent = info.created ? 'Bookmark added' : 'Edit bookmark'
  el.starName.value = info.bookmark.title
  el.starFolder.replaceChildren(
    ...info.folders.map((f) => h('option', { value: f.id, text: f.label, selected: f.id === info.parentId }))
  )
  showPopup('star', el.star.getBoundingClientRect(), 'right')
  el.starName.focus()
  el.starName.select()
}

function commitStar(): void {
  if (starId) send({ t: 'editBookmark', id: starId, title: el.starName.value.trim(), parentId: el.starFolder.value })
  starId = null
}

el.star.addEventListener('click', () => void openStar())
el.starDone.addEventListener('click', () => {
  commitStar()
  hidePopup(true)
})
el.starName.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') el.starDone.click()
})
el.starRemove.addEventListener('click', () => {
  if (starId) send({ t: 'removeBookmark', id: starId })
  starId = null
  hidePopup(true)
})

// ============================================================================
// Permission & sign-in prompts
// ============================================================================

let currentPermission: PermissionPrompt | null = null
let currentAuth: AuthPrompt | null = null

function showPermission(p: PermissionPrompt | null): void {
  currentPermission = p
  if (!p) {
    if (openPopup === 'permission') hidePopup(false)
    return
  }
  const decide = (decision: 'allow' | 'block'): void => {
    send({ t: 'permission', id: p.id, decision })
    currentPermission = null
    hidePopup(true)
  }
  el.permission.replaceChildren(
    h('button', { class: 'icon-btn small close-x', title: 'Close', html: icon('close', 16), onclick: () => dismissPopup() }),
    h('h3', { text: `${hostname(p.origin)} wants to` }),
    h('ul', { class: 'perm-list' }, ...p.keys.map((k) => h('li', { html: icon('info', 18) }, permissionLabel(k)))),
    h(
      'div',
      { class: 'actions' },
      h('button', { class: 'btn', text: 'Block', onclick: () => decide('block') }),
      h('button', { class: 'btn primary', text: 'Allow', onclick: () => decide('allow') })
    )
  )
  showPopup('permission', el.siteIcon.getBoundingClientRect(), 'left')
}

function showAuth(p: AuthPrompt | null): void {
  currentAuth = p
  if (!p) {
    if (openPopup === 'auth') hidePopup(false)
    return
  }
  const user = h('input', { spellcheck: 'false', autocomplete: 'off' })
  const pass = h('input', { type: 'password', autocomplete: 'off' })
  const submit = (): void => {
    send({ t: 'auth', id: p.id, username: user.value, password: pass.value })
    currentAuth = null
    hidePopup(true)
  }
  pass.addEventListener('keydown', (e) => e.key === 'Enter' && submit())
  user.addEventListener('keydown', (e) => e.key === 'Enter' && pass.focus())
  el.auth.replaceChildren(
    h('h3', { text: 'Sign in' }),
    h('p', { text: `${p.isProxy ? 'The proxy' : ''} ${p.host} requires a username and password.${p.realm ? ` (${p.realm})` : ''}`.trim() }),
    h('label', { class: 'field' }, 'Username', user),
    h('label', { class: 'field' }, 'Password', pass),
    h(
      'div',
      { class: 'actions' },
      h('button', { class: 'btn', text: 'Cancel', onclick: () => dismissPopup() }),
      h('button', { class: 'btn primary', text: 'Sign in', onclick: submit })
    )
  )
  const r = el.omnibox.getBoundingClientRect()
  showPopup('auth', new DOMRect(r.left + r.width / 2 - 170, r.top, 0, r.height), 'left')
  user.focus()
}

// ============================================================================
// Downloads panel
// ============================================================================

function downloadStatus(d: DownloadInfo): string {
  switch (d.state) {
    case 'progressing':
      return d.total ? `${formatBytes(d.received)} of ${formatBytes(d.total)}` : formatBytes(d.received)
    case 'paused':
      return `Paused – ${formatBytes(d.received)}${d.total ? ` of ${formatBytes(d.total)}` : ''}`
    case 'completed':
      return formatBytes(d.total || d.received)
    case 'cancelled':
      return 'Cancelled'
    case 'interrupted':
      return 'Failed'
  }
}

function renderDownloads(list: DownloadInfo[]): void {
  const action = (id: string, a: 'pause' | 'resume' | 'cancel' | 'show' | 'retry', ic: IconName, title: string): HTMLElement =>
    h('button', {
      class: 'icon-btn small',
      title,
      html: icon(ic, 18),
      onclick: (e: Event) => {
        e.stopPropagation()
        send({ t: 'download', id, action: a })
      }
    })
  const rows = list.map((d) => {
    const buttons: HTMLElement[] = []
    if (d.state === 'progressing') buttons.push(action(d.id, 'pause', 'pause', 'Pause'), action(d.id, 'cancel', 'close', 'Cancel'))
    else if (d.state === 'paused') buttons.push(action(d.id, 'resume', 'play', 'Resume'), action(d.id, 'cancel', 'close', 'Cancel'))
    else if (d.state === 'completed') buttons.push(action(d.id, 'show', 'folder', 'Show in folder'))
    else buttons.push(action(d.id, 'retry', 'reload', 'Retry'))
    const row = h(
      'div',
      { class: 'dl-row', title: d.path },
      h('span', { html: icon('file', 22) }),
      h('div', { class: 'dl-text' }, h('div', { class: 'dl-name', text: d.filename }), h('div', { class: 'dl-status', text: downloadStatus(d) })),
      ...buttons
    )
    if (d.state === 'completed') row.addEventListener('click', () => send({ t: 'download', id: d.id, action: 'open' }))
    return row
  })
  el.downloads.replaceChildren(
    h('h3', { text: 'Recent downloads' }),
    ...(rows.length ? rows : [h('div', { class: 'dl-empty', text: 'No downloads yet' })]),
    h('button', {
      class: 'link',
      text: 'Full download history',
      onclick: () => {
        hidePopup(false)
        send({ t: 'openPage', page: 'downloads' })
      }
    })
  )
}

el.downloadsBtn.addEventListener('click', () => {
  if (openPopup === 'downloads') return hidePopup(true)
  renderDownloads(state?.downloads ?? [])
  showPopup('downloads', el.downloadsBtn.getBoundingClientRect(), 'right')
})

// ============================================================================
// Events from main
// ============================================================================

function render(s: UiState): void {
  state = s
  document.getElementById('top')!.hidden = s.fullscreen
  renderTabs(s)
  renderToolbar(s)
  renderBar(s)
  if (openPopup === 'downloads') renderDownloads(s.downloads)
}

api.onEvent((ev) => {
  switch (ev.t) {
    case 'state':
      render(ev.state)
      break
    case 'focusOmnibox':
      el.address.focus()
      el.address.select()
      break
    case 'openStar':
      void openStar()
      break
    case 'closePopups':
      hidePopup(false)
      break
    case 'permissionPrompt':
      showPermission(ev.prompt)
      break
    case 'authPrompt':
      showAuth(ev.prompt)
      break
    default:
      break
  }
})
