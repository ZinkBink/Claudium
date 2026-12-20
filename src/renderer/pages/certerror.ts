import { api, h, iconEl } from './common'

const params = new URLSearchParams(location.search)
const url = params.get('url') ?? ''
const error = params.get('error') ?? 'net::ERR_CERT_INVALID'
let host = url
try {
  host = new URL(url).host
} catch {
  // keep raw text
}

document.head.append(
  h('style', {
    text: `
  body { display: flex; justify-content: center; padding: 12vh 24px; }
  .box { max-width: 600px; }
  .warn { color: var(--danger); margin-bottom: 20px; }
  h1 { font-size: 26px; font-weight: 400; margin: 0 0 16px; }
  p { line-height: 1.6; color: var(--muted); }
  code { font-size: 12px; color: var(--muted); }
  .buttons { display: flex; justify-content: space-between; margin-top: 32px; }
  .advanced { margin-top: 24px; padding-top: 16px; border-top: 1px solid var(--border); }
`
  })
)

const advanced = h(
  'div',
  { class: 'advanced', hidden: true },
  h('p', { text: `This server could not prove that it is ${host}; its security certificate is not trusted by your computer's operating system. This may be caused by a misconfiguration or an attacker intercepting your connection.` }),
  h('a', {
    href: '#',
    text: `Proceed to ${host} (unsafe)`,
    onclick: (e: Event) => {
      e.preventDefault()
      void api.proceedCertError(url)
    }
  })
)

document.body.append(
  h(
    'div',
    { class: 'box' },
    h('div', { class: 'warn' }, iconEl('warning', 48)),
    h('h1', { text: 'Your connection is not private' }),
    h('p', { text: `Attackers might be trying to steal your information from ${host} (for example, passwords, messages or credit cards).` }),
    h('code', { text: error }),
    advanced,
    h(
      'div',
      { class: 'buttons' },
      h('button', { class: 'btn', text: 'Advanced', onclick: () => advanced.toggleAttribute('hidden') }),
      h('button', {
        class: 'btn primary',
        text: 'Back to safety',
        onclick: () => void api.navigate('claudium://newtab/')
      })
    )
  )
)
