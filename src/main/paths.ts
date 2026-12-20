import { app, type WebContents } from 'electron'
import { join } from 'node:path'

/** Set by electron-vite while running `npm run dev`. */
export const devUrl: string | undefined = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL']

export const rendererDir = join(__dirname, '../renderer')

export function preloadPath(name: 'tab' | 'ui'): string {
  return join(__dirname, `../preload/${name}.js`)
}

/** Window icon. When installed, Windows uses the icon embedded in Claudium.exe instead. */
export const windowIcon: string | undefined = app.isPackaged ? undefined : join(app.getAppPath(), 'build', 'icon.ico')

/** Loads a file from the renderer bundle (e.g. 'ui/index.html') into a UI view. */
export function loadRendererPage(wc: WebContents, rel: string): Promise<void> {
  return devUrl ? wc.loadURL(`${devUrl}/${rel}`) : wc.loadFile(join(rendererDir, rel))
}

/** True if a URL is one of Claudium's own UI documents (not a claudium:// page). */
export function isUiDocument(url: string, rel: string): boolean {
  if (devUrl) return url.startsWith(`${devUrl}/${rel}`)
  return url.startsWith('file:') && decodeURIComponent(url).replace(/\\/g, '/').endsWith('/renderer/' + rel)
}
