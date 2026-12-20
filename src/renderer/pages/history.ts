import type { HistoryEntry } from '../../shared/types'
import { hostname } from '../shared/dom'
import { api, dayLabel, favicon, h, header, iconEl, timeOfDay } from './common'

const PAGE = 150
let query = ''
let entries: HistoryEntry[] = []
let done = false
const selected = new Set<string>()

const list = h('div', { class: 'main' })
const toolbar = h('div', { style: 'display:flex;gap:8px;justify-content:flex-end;margin-bottom:12px' })
const more = h('button', { class: 'btn', text: 'Show more', onclick: () => void load(false) })

document.body.append(
  header('History', {
    placeholder: 'Search history',
    onInput: (t) => {
      query = t
      void load(true)
    }
  }),
  h('div', { class: 'layout', style: 'max-width:960px' }, h('div', { class: 'main' }, toolbar, list, h('div', { style: 'text-align:center;margin:16px' }, more)))
)

function renderToolbar(): void {
  toolbar.replaceChildren(
    selected.size
      ? h('button', {
          class: 'btn danger',
          text: `Delete ${selected.size} selected`,
          onclick: async () => {
            await api.removeHistory([...selected])
            selected.clear()
            await load(true)
          }
        })
      : h('span'),
    h('a', { class: 'btn', href: 'claudium://settings/#clear', text: 'Clear browsing data' })
  )
}

function render(): void {
  renderToolbar()
  more.hidden = done
  if (!entries.length) {
    list.replaceChildren(h('div', { class: 'empty', text: query ? 'No search results found' : 'Your browsing history appears here' }))
    return
  }
  const cards: HTMLElement[] = []
  let card: HTMLElement | null = null
  let day = ''
  for (const e of entries) {
    const label = dayLabel(e.lastVisit)
    if (label !== day) {
      day = label
      card = h('div', { class: 'card' }, h('h2', { text: label }))
      cards.push(card)
    }
    const box = h('input', { type: 'checkbox' })
    box.checked = selected.has(e.url)
    box.addEventListener('change', () => {
      if (box.checked) selected.add(e.url)
      else selected.delete(e.url)
      renderToolbar()
    })
    card!.append(
      h(
        'div',
        { class: 'row' },
        box,
        h('span', { class: 'time', text: timeOfDay(e.lastVisit) }),
        favicon(e.url, e.favicon),
        h('a', { class: 'grow ellipsis', href: e.url, title: e.url, style: 'color:var(--text)' }, e.title || e.url),
        h('span', { class: 'sub ellipsis', style: 'max-width:200px', text: hostname(e.url) }),
        h('button', {
          class: 'icon-btn',
          title: 'Remove from history',
          onclick: async () => {
            await api.removeHistory([e.url])
            await load(true)
          }
        }, iconEl('close', 18))
      )
    )
  }
  list.replaceChildren(...cards)
}

async function load(reset: boolean): Promise<void> {
  const offset = reset ? 0 : entries.length
  const batch = await api.queryHistory(query, PAGE, offset)
  entries = reset ? batch : [...entries, ...batch]
  done = batch.length < PAGE
  render()
}

void load(true)
let timer: ReturnType<typeof setTimeout> | undefined
api.onChanged((topic) => {
  if (topic !== 'history') return
  clearTimeout(timer)
  timer = setTimeout(() => void load(true), 500)
})
