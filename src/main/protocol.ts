import { net, protocol, type Session } from 'electron'
import { extname, join, normalize, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { devUrl, rendererDir } from './paths'

export const PAGES = new Set(['newtab', 'settings', 'history', 'bookmarks', 'downloads', 'about', 'certerror'])

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.json': 'application/json'
}

const CSP = [
  "default-src 'self'",
  "img-src 'self' data: https: http:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self'",
  "frame-ancestors 'none'"
].join('; ')

/** Must run before app 'ready'. */
export function registerSchemes(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: 'claudium', privileges: { standard: true, secure: true, supportFetchAPI: true } }
  ])
}

/**
 * claudium://<page>/ serves out/renderer/pages/<page>.html; any other path
 * serves that file from the renderer bundle (scripts, styles, images).
 * In dev the same paths are proxied to the Vite dev server.
 */
export function handleClaudiumProtocol(session: Session): void {
  session.protocol.handle('claudium', async (request) => {
    const url = new URL(request.url)
    if (!PAGES.has(url.hostname)) return new Response('Not found', { status: 404 })
    const rel = url.pathname === '/' ? `pages/${url.hostname}.html` : decodeURIComponent(url.pathname.slice(1))

    if (devUrl) return net.fetch(`${devUrl}/${rel}${url.pathname === '/' ? '' : url.search}`)

    const file = normalize(join(rendererDir, rel))
    if (!file.startsWith(normalize(rendererDir) + sep)) return new Response('Forbidden', { status: 403 })
    const res = await net.fetch(pathToFileURL(file).href)
    if (!res.ok) return new Response('Not found', { status: 404 })
    const headers = new Headers({ 'Content-Type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream' })
    if (rel.endsWith('.html')) headers.set('Content-Security-Policy', CSP)
    return new Response(res.body, { status: 200, headers })
  })
}
