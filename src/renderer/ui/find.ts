// Find-in-page bar (its own small view over the top-right of the page).
import './find.css'
import { byId } from '../shared/dom'
import { icon } from '../shared/icons'

const api = window.claudiumUi
const q = byId<HTMLInputElement>('q')
const count = byId('count')
const prev = byId<HTMLButtonElement>('prev')
const next = byId<HTMLButtonElement>('next')
const close = byId<HTMLButtonElement>('close')

prev.innerHTML = icon('up')
next.innerHTML = icon('down')
close.innerHTML = icon('close')

/** Electron starts a new search session when the text changes; Enter moves within it. */
let newSession = true

function find(forward: boolean): void {
  api.send({ t: 'find', text: q.value, forward, newSession })
  newSession = false
}

q.addEventListener('input', () => {
  newSession = true
  find(true)
})
q.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault()
    find(!e.shiftKey)
  } else if (e.key === 'Escape') {
    e.preventDefault()
    api.send({ t: 'findClose' })
  }
})
prev.addEventListener('click', () => find(false))
next.addEventListener('click', () => find(true))
close.addEventListener('click', () => api.send({ t: 'findClose' }))

api.onEvent((ev) => {
  if (ev.t === 'findFocus') {
    q.focus()
    q.select()
    if (q.value) {
      newSession = true
      find(true)
    }
  } else if (ev.t === 'findAgain') {
    if (q.value) find(ev.forward)
  } else if (ev.t === 'findResult') {
    count.textContent = q.value ? `${ev.active}/${ev.matches}` : ''
    document.body.classList.toggle('none', !!q.value && ev.matches === 0)
  }
})
