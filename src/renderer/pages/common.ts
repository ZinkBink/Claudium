import './pages.css'
import { h } from '../shared/dom'
import { icon, type IconName } from '../shared/icons'
import logoUrl from '../shared/logo.svg'

export const api = window.claudium
export { logoUrl }

export function iconEl(name: IconName, size = 20): HTMLElement {
  return h('span', { html: icon(name, size), style: 'display:grid;place-items:center' })
}

export function header(title: string, search?: { placeholder: string; onInput: (text: string) => void }): HTMLElement {
  const bar = h('header', { class: 'page-header' }, h('img', { src: logoUrl, alt: '' }), h('h1', { text: title }))
  if (search) {
    const input = h('input', { placeholder: search.placeholder, spellcheck: 'false' })
    input.addEventListener('input', () => search.onInput(input.value))
    bar.append(h('label', { class: 'search' }, iconEl('search'), input))
  }
  return bar
}

export function favicon(url: string, src?: string | null): HTMLImageElement {
  let fallback = ''
  try {
    fallback = new URL(url).origin + '/favicon.ico'
  } catch {
    // no fallback
  }
  const img = h('img', { class: 'fav', alt: '', src: src || fallback || logoUrl })
  img.addEventListener('error', () => {
    if (img.src !== logoUrl) img.src = logoUrl
  })
  return img
}

export function toggle(checked: boolean, onChange: (value: boolean) => void): HTMLElement {
  const input = h('input', { type: 'checkbox' })
  input.checked = checked
  input.addEventListener('change', () => onChange(input.checked))
  return h('label', { class: 'switch' }, input, h('span'))
}

/** Shows a <dialog> built from `content` and resolves when it closes. */
export function modal(build: (close: () => void) => (Node | null)[]): HTMLDialogElement {
  const dlg = h('dialog')
  const close = (): void => {
    dlg.close()
    dlg.remove()
  }
  dlg.append(...build(close).filter((n): n is Node => n !== null))
  dlg.addEventListener('cancel', () => dlg.remove())
  document.body.append(dlg)
  dlg.showModal()
  return dlg
}

export function timeOfDay(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

export function dayLabel(ms: number): string {
  const d = new Date(ms)
  const today = new Date()
  const yesterday = new Date(Date.now() - 86_400_000)
  const same = (a: Date, b: Date): boolean => a.toDateString() === b.toDateString()
  const long = d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  if (same(d, today)) return `Today – ${long}`
  if (same(d, yesterday)) return `Yesterday – ${long}`
  return long
}

export { h }
