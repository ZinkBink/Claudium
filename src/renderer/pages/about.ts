import { api, h, header, logoUrl } from './common'

const card = h('div', { class: 'card', style: 'padding:24px' })
document.body.append(header('About Claudium'), h('div', { class: 'layout', style: 'max-width:720px' }, h('div', { class: 'main' }, card)))

void api.getVersions().then((v) => {
  card.append(
    h(
      'div',
      { style: 'display:flex;align-items:center;gap:16px;margin-bottom:16px' },
      h('img', { src: logoUrl, alt: '', style: 'width:56px;height:56px' }),
      h('div', {}, h('div', { style: 'font-size:22px', text: 'Claudium' }), h('div', { class: 'muted', text: 'Claudium — built on Electron/Chromium' }))
    ),
    h('div', { class: 'row' }, h('span', { class: 'grow', text: 'Claudium' }), h('span', { class: 'muted', text: v.app })),
    h('div', { class: 'row' }, h('span', { class: 'grow', text: 'Electron' }), h('span', { class: 'muted', text: v.electron })),
    h('div', { class: 'row' }, h('span', { class: 'grow', text: 'Chromium' }), h('span', { class: 'muted', text: v.chrome })),
    h('div', { class: 'row' }, h('span', { class: 'grow', text: 'Node.js' }), h('span', { class: 'muted', text: v.node })),
    h('div', { class: 'row' }, h('span', { class: 'grow', text: 'V8' }), h('span', { class: 'muted', text: v.v8 }))
  )
})
