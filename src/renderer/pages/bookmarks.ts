import type { BookmarkFolder, BookmarkNode, BookmarkRoots } from '../../shared/types'
import { api, favicon, h, header, iconEl, modal } from './common'

let roots: BookmarkRoots
let currentId = 'bar'
let query = ''

const sidebar = h('nav', { class: 'sidebar' })
const main = h('div', { class: 'main' })
document.body.append(
  header('Bookmarks', {
    placeholder: 'Search bookmarks',
    onInput: (t) => {
      query = t.trim().toLowerCase()
      render()
    }
  }),
  h('div', { class: 'layout' }, sidebar, main)
)

function allFolders(): { folder: BookmarkFolder; depth: number }[] {
  const out: { folder: BookmarkFolder; depth: number }[] = []
  const walk = (f: BookmarkFolder, depth: number): void => {
    out.push({ folder: f, depth })
    for (const c of f.children) if (c.type === 'folder') walk(c, depth + 1)
  }
  walk(roots.bar, 0)
  walk(roots.other, 0)
  return out
}

function findFolder(id: string): BookmarkFolder | null {
  return allFolders().find((f) => f.folder.id === id)?.folder ?? null
}

function editDialog(node: BookmarkNode | null, kind: 'url' | 'folder'): void {
  const title = h('input', { class: 'text-input', value: node?.title ?? '', spellcheck: 'false' })
  const url = h('input', { class: 'text-input', value: node?.type === 'url' ? node.url : '', spellcheck: 'false' })
  const folder = h('select', { class: 'text-input' })
  for (const { folder: f, depth } of allFolders()) {
    if (node && f.id === node.id) continue
    folder.append(h('option', { value: f.id, text: `${'  '.repeat(depth * 2)}${f.title}`, selected: f.id === currentId }))
  }
  modal((close) => [
    h('h2', { text: node ? (kind === 'url' ? 'Edit bookmark' : 'Rename folder') : kind === 'url' ? 'Add bookmark' : 'Add folder' }),
    h('label', {}, 'Name', title),
    kind === 'url' ? h('label', {}, 'URL', url) : null,
    h('label', {}, 'Folder', folder),
    h(
      'div',
      { class: 'dialog-actions' },
      h('button', { class: 'btn', text: 'Cancel', onclick: close }),
      h('button', {
        class: 'btn primary',
        text: 'Save',
        onclick: async () => {
          if (node) {
            await api.updateBookmark(node.id, title.value, kind === 'url' ? url.value : null)
            const parent = allFolders().find((f) => f.folder.children.some((c) => c.id === node.id))?.folder
            if (parent && parent.id !== folder.value) await api.moveBookmark(node.id, folder.value, Number.MAX_SAFE_INTEGER)
          } else if (kind === 'url') {
            if (!url.value.trim()) return
            await api.addBookmark(folder.value, title.value, url.value)
          } else {
            await api.addFolder(folder.value, title.value)
          }
          close()
        }
      })
    )
  ])
  title.focus()
}

function nodeRow(node: BookmarkNode, parent: BookmarkFolder | null, index: number): HTMLElement {
  const isUrl = node.type === 'url'
  const label = isUrl
    ? h('a', { class: 'grow ellipsis', href: node.url, title: node.url, style: 'color:var(--text)' }, node.title || node.url)
    : h('a', { class: 'grow ellipsis', href: '#', style: 'color:var(--text)', onclick: (e: Event) => (e.preventDefault(), open(node.id)) }, node.title)
  const btn = (name: Parameters<typeof iconEl>[0], title: string, fn: () => void, disabled = false): HTMLElement => {
    const b = h('button', { class: 'icon-btn', title, onclick: fn }, iconEl(name, 18))
    if (disabled) b.setAttribute('disabled', '')
    return b
  }
  return h(
    'div',
    { class: 'row' },
    isUrl ? favicon(node.url) : iconEl('folder', 18),
    label,
    isUrl ? h('span', { class: 'sub ellipsis', style: 'max-width:280px', text: node.url }) : null,
    parent ? btn('up', 'Move up', () => void api.moveBookmark(node.id, parent.id, index - 1), index === 0) : null,
    parent ? btn('down', 'Move down', () => void api.moveBookmark(node.id, parent.id, index + 1), index === parent.children.length - 1) : null,
    btn('edit', 'Edit', () => editDialog(node, node.type)),
    btn('delete', 'Delete', () => void api.removeBookmark(node.id))
  )
}

function open(id: string): void {
  currentId = id
  render()
}

function render(): void {
  sidebar.replaceChildren(
    ...allFolders().map(({ folder, depth }) =>
      h('button', {
        class: `nav ellipsis${folder.id === currentId && !query ? ' active' : ''}`,
        style: `padding-left:${16 + depth * 16}px`,
        text: folder.title,
        onclick: () => {
          query = ''
          open(folder.id)
        }
      })
    )
  )
  const actions = h(
    'div',
    { style: 'display:flex;gap:8px;justify-content:flex-end;margin-bottom:12px' },
    h('button', { class: 'btn', text: 'Add bookmark', onclick: () => editDialog(null, 'url') }),
    h('button', { class: 'btn', text: 'Add folder', onclick: () => editDialog(null, 'folder') })
  )
  let rows: HTMLElement[]
  if (query) {
    const hits: BookmarkNode[] = []
    const walk = (f: BookmarkFolder): void => {
      for (const c of f.children) {
        if (c.title.toLowerCase().includes(query) || (c.type === 'url' && c.url.toLowerCase().includes(query))) hits.push(c)
        if (c.type === 'folder') walk(c)
      }
    }
    walk(roots.bar)
    walk(roots.other)
    rows = hits.map((n, i) => nodeRow(n, null, i))
  } else {
    const folder = findFolder(currentId) ?? roots.bar
    currentId = folder.id
    rows = folder.children.map((n, i) => nodeRow(n, folder, i))
  }
  main.replaceChildren(actions, rows.length ? h('div', { class: 'card' }, ...rows) : h('div', { class: 'empty', text: query ? 'No bookmarks found' : 'This folder is empty' }))
}

async function load(): Promise<void> {
  roots = await api.getBookmarks()
  render()
}

void load()
api.onChanged((topic) => topic === 'bookmarks' && void load())
