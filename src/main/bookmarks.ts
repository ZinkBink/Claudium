import { randomUUID } from 'node:crypto'
import type { BookmarkFolder, BookmarkNode, BookmarkRoots, BookmarkUrl, FolderChoice } from '../shared/types'
import { isNavigable } from '../shared/url'
import { Signal } from './signal'
import { JsonFile } from './store'
import { isInt, isRecord, isStr } from './validate'

const ROOT_IDS = new Set(['bar', 'other'])

function emptyRoots(): BookmarkRoots {
  const now = Date.now()
  return {
    bar: { id: 'bar', type: 'folder', title: 'Bookmarks bar', added: now, children: [] },
    other: { id: 'other', type: 'folder', title: 'Other bookmarks', added: now, children: [] }
  }
}

/** Validates a node read from disk; drops anything malformed. */
function reviveNode(v: unknown, depth: number): BookmarkNode | null {
  if (!isRecord(v) || depth > 64 || !isStr(v.id, 64) || !isStr(v.title, 4096)) return null
  const added = isInt(v.added, 0) ? v.added : Date.now()
  if (v.type === 'url' && isStr(v.url, 8192) && isNavigable(v.url)) {
    return { id: v.id, type: 'url', title: v.title, url: v.url, added }
  }
  if (v.type === 'folder' && Array.isArray(v.children)) {
    const children = v.children.map((c) => reviveNode(c, depth + 1)).filter((c): c is BookmarkNode => c !== null)
    return { id: v.id, type: 'folder', title: v.title, added, children }
  }
  return null
}

interface Located {
  node: BookmarkNode
  parent: BookmarkFolder | null
  index: number
}

export class BookmarkStore {
  private readonly file = new JsonFile('bookmarks.json')
  readonly roots: BookmarkRoots
  readonly changed = new Signal()

  constructor() {
    this.roots = emptyRoots()
    const raw = this.file.read()
    if (isRecord(raw)) {
      for (const key of ['bar', 'other'] as const) {
        const node = reviveNode(raw[key], 0)
        if (node?.type === 'folder') this.roots[key].children = node.children
      }
    }
  }

  private persist(): void {
    this.file.write(() => this.roots)
    this.changed.emit()
  }

  private locate(id: string): Located | null {
    const walk = (folder: BookmarkFolder): Located | null => {
      for (let i = 0; i < folder.children.length; i++) {
        const c = folder.children[i]!
        if (c.id === id) return { node: c, parent: folder, index: i }
        if (c.type === 'folder') {
          const found = walk(c)
          if (found) return found
        }
      }
      return null
    }
    if (id === 'bar') return { node: this.roots.bar, parent: null, index: 0 }
    if (id === 'other') return { node: this.roots.other, parent: null, index: 1 }
    return walk(this.roots.bar) ?? walk(this.roots.other)
  }

  get(id: string): BookmarkNode | null {
    return this.locate(id)?.node ?? null
  }

  folder(id: string): BookmarkFolder | null {
    const n = this.get(id)
    return n?.type === 'folder' ? n : null
  }

  parentOf(id: string): string | null {
    return this.locate(id)?.parent?.id ?? null
  }

  findByUrl(url: string): BookmarkUrl | null {
    const walk = (folder: BookmarkFolder): BookmarkUrl | null => {
      for (const c of folder.children) {
        if (c.type === 'url' && c.url === url) return c
        if (c.type === 'folder') {
          const f = walk(c)
          if (f) return f
        }
      }
      return null
    }
    return walk(this.roots.bar) ?? walk(this.roots.other)
  }

  /** All url bookmarks, depth-first. */
  allUrls(): BookmarkUrl[] {
    const out: BookmarkUrl[] = []
    const walk = (f: BookmarkFolder): void => {
      for (const c of f.children) c.type === 'url' ? out.push(c) : walk(c)
    }
    walk(this.roots.bar)
    walk(this.roots.other)
    return out
  }

  folderChoices(): FolderChoice[] {
    const out: FolderChoice[] = []
    const walk = (f: BookmarkFolder, path: string): void => {
      const label = path ? `${path} / ${f.title}` : f.title
      out.push({ id: f.id, label })
      for (const c of f.children) if (c.type === 'folder') walk(c, label)
    }
    walk(this.roots.bar, '')
    walk(this.roots.other, '')
    return out
  }

  add(parentId: string, title: string, url: string, index?: number): BookmarkUrl | null {
    const parent = this.folder(parentId)
    if (!parent || !isNavigable(url)) return null
    const node: BookmarkUrl = { id: randomUUID(), type: 'url', title: title || url, url, added: Date.now() }
    parent.children.splice(index ?? parent.children.length, 0, node)
    this.persist()
    return node
  }

  addFolder(parentId: string, title: string): BookmarkFolder | null {
    const parent = this.folder(parentId)
    if (!parent) return null
    const node: BookmarkFolder = { id: randomUUID(), type: 'folder', title: title || 'New folder', added: Date.now(), children: [] }
    parent.children.push(node)
    this.persist()
    return node
  }

  update(id: string, title: string, url: string | null): boolean {
    if (ROOT_IDS.has(id)) return false
    const node = this.get(id)
    if (!node) return false
    node.title = title
    if (node.type === 'url' && url !== null) {
      if (!isNavigable(url)) return false
      node.url = url
    }
    this.persist()
    return true
  }

  move(id: string, parentId: string, index: number): boolean {
    if (ROOT_IDS.has(id)) return false
    const from = this.locate(id)
    const to = this.folder(parentId)
    if (!from?.parent || !to) return false
    // A folder can't move into itself or its own descendants.
    if (from.node.type === 'folder') {
      for (let cur: string | null = parentId; cur; cur = this.parentOf(cur)) if (cur === id) return false
    }
    from.parent.children.splice(from.index, 1)
    const at = Math.max(0, Math.min(index, to.children.length))
    to.children.splice(at, 0, from.node)
    this.persist()
    return true
  }

  remove(id: string): boolean {
    if (ROOT_IDS.has(id)) return false
    const loc = this.locate(id)
    if (!loc?.parent) return false
    loc.parent.children.splice(loc.index, 1)
    this.persist()
    return true
  }
}
