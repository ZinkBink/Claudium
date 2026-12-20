import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'

/** Internal claudium:// pages. Each one is src/renderer/pages/<name>.html. */
const PAGES = ['newtab', 'settings', 'history', 'bookmarks', 'downloads', 'about', 'certerror']

export default defineConfig({
  main: {
    build: {
      rollupOptions: {
        input: { index: resolve('src/main/index.ts') },
        // Native FFI module: loaded from node_modules at runtime, never bundled.
        external: ['koffi']
      }
    }
  },
  preload: {
    // Both preloads only `import type` from shared code, so each bundles to a
    // single self-contained file, which sandboxed preloads require.
    build: {
      rollupOptions: {
        input: { tab: resolve('src/preload/tab.ts'), ui: resolve('src/preload/ui.ts') }
      }
    }
  },
  renderer: {
    root: resolve('src/renderer'),
    base: './',
    // Internal pages are served through claudium:// in dev too, so tell the
    // HMR client where the dev server really is.
    server: { hmr: { host: 'localhost', protocol: 'ws' } },
    build: {
      rollupOptions: {
        input: {
          ui: resolve('src/renderer/ui/index.html'),
          find: resolve('src/renderer/ui/find.html'),
          ...Object.fromEntries(PAGES.map((p) => [p, resolve(`src/renderer/pages/${p}.html`)]))
        }
      }
    }
  }
})
