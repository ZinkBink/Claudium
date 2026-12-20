import { api, favicon, h, iconEl, logoUrl } from './common'
import { SEARCH_ENGINES } from '../../shared/search-engines'
import { hostname } from '../shared/dom'

document.head.append(
  h('style', {
    text: `
  body { display: flex; flex-direction: column; align-items: center; padding-top: 18vh; }
  .brand { display: flex; align-items: center; gap: 14px; margin-bottom: 32px; }
  .brand img { width: 64px; height: 64px; }
  .brand span { font-size: 44px; font-weight: 500; letter-spacing: -0.5px; }
  form { width: min(584px, 90vw); height: 46px; display: flex; align-items: center; gap: 12px; padding: 0 18px;
    border-radius: 23px; background: var(--card); box-shadow: 0 1px 6px rgba(32, 33, 36, 0.28); color: var(--muted); }
  form input { flex: 1; border: 0; outline: none; background: none; font-size: 16px; color: var(--text); }
  .tiles { display: grid; grid-template-columns: repeat(4, 112px); gap: 8px; margin-top: 36px; }
  .tile { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 16px 8px; border-radius: 8px; color: var(--text); }
  .tile:hover { background: var(--hover); }
  .tile .circle { width: 48px; height: 48px; border-radius: 50%; background: var(--card); display: grid; place-items: center; box-shadow: 0 1px 2px rgba(0,0,0,.15); }
  .tile .circle img { width: 24px; height: 24px; }
  .tile span { font-size: 13px; max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
`
  })
)

const input = h('input', { spellcheck: 'false', autocomplete: 'off', placeholder: 'Search or type a URL' })
const form = h('form', {}, iconEl('search'), input)
form.addEventListener('submit', (e) => {
  e.preventDefault()
  if (input.value.trim()) void api.navigate(input.value)
})
const tiles = h('div', { class: 'tiles' })
document.body.append(h('div', { class: 'brand' }, h('img', { src: logoUrl, alt: '' }), h('span', { text: 'Claudium' })), form, tiles)

async function load(): Promise<void> {
  const [settings, top] = await Promise.all([api.getSettings(), api.topSites(8)])
  input.placeholder = `Search ${SEARCH_ENGINES[settings.searchEngine].name} or type a URL`
  tiles.replaceChildren(
    ...top.map((e) => {
      const fav = favicon(e.url, e.favicon)
      return h('a', { class: 'tile', href: e.url, title: e.title }, h('div', { class: 'circle' }, fav), h('span', { text: e.title || hostname(e.url) }))
    })
  )
}

void load()
api.onChanged((topic) => topic === 'settings' && void load())
