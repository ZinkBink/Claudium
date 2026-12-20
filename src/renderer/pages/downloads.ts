import type { DownloadAction, DownloadInfo } from '../../shared/types'
import { formatBytes, hostname } from '../shared/dom'
import { api, dayLabel, h, header, iconEl } from './common'

let query = ''
const list = h('div', { class: 'main' })

document.body.append(
  header('Downloads', {
    placeholder: 'Search downloads',
    onInput: (t) => {
      query = t.toLowerCase()
      void load()
    }
  }),
  h(
    'div',
    { class: 'layout', style: 'max-width:820px' },
    h(
      'div',
      { class: 'main' },
      h('div', { style: 'display:flex;justify-content:flex-end;margin-bottom:12px' }, h('button', { class: 'btn', text: 'Clear all', onclick: () => void api.clearDownloads() })),
      list
    )
  )
)

function status(d: DownloadInfo): string {
  switch (d.state) {
    case 'progressing':
      return d.total ? `${formatBytes(d.received)} of ${formatBytes(d.total)}` : `${formatBytes(d.received)}`
    case 'paused':
      return 'Paused'
    case 'completed':
      return formatBytes(d.total || d.received)
    case 'cancelled':
      return 'Cancelled'
    case 'interrupted':
      return 'Failed – interrupted'
  }
}

function action(id: string, a: DownloadAction, label: string): HTMLElement {
  return h('button', { class: 'btn', text: label, onclick: () => void api.downloadAction(id, a) })
}

async function load(): Promise<void> {
  const all = (await api.getDownloads()).filter((d) => !query || d.filename.toLowerCase().includes(query) || d.url.toLowerCase().includes(query))
  if (!all.length) {
    list.replaceChildren(h('div', { class: 'empty', text: query ? 'No downloads found' : 'Files you download appear here' }))
    return
  }
  const cards: HTMLElement[] = []
  let card: HTMLElement | null = null
  let day = ''
  for (const d of all) {
    const label = dayLabel(d.started)
    if (label !== day) {
      day = label
      card = h('div', { class: 'card' }, h('h2', { text: label }))
      cards.push(card)
    }
    const buttons: HTMLElement[] = []
    if (d.state === 'completed') buttons.push(action(d.id, 'show', 'Show in folder'))
    if (d.state === 'progressing') buttons.push(action(d.id, 'pause', 'Pause'), action(d.id, 'cancel', 'Cancel'))
    if (d.state === 'paused') buttons.push(action(d.id, 'resume', 'Resume'), action(d.id, 'cancel', 'Cancel'))
    if (d.state === 'cancelled' || d.state === 'interrupted') buttons.push(action(d.id, 'retry', 'Retry'))
    const name =
      d.state === 'completed'
        ? h('a', { href: '#', class: 'ellipsis', text: d.filename, onclick: (e: Event) => (e.preventDefault(), void api.downloadAction(d.id, 'open')) })
        : h('span', { class: 'ellipsis', text: d.filename, style: d.state === 'cancelled' ? 'text-decoration:line-through' : '' })
    card!.append(
      h(
        'div',
        { class: 'row' },
        iconEl('file', 28),
        h('div', { class: 'grow' }, name, h('div', { class: 'sub ellipsis', text: `${hostname(d.url)} · ${status(d)}` })),
        ...buttons,
        h('button', { class: 'icon-btn', title: 'Remove from list', onclick: () => void api.downloadAction(d.id, 'remove') }, iconEl('close', 18))
      )
    )
  }
  list.replaceChildren(...cards)
}

void load()
api.onChanged((topic) => topic === 'downloads' && void load())
