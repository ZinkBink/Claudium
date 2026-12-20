import type { SearchEngineId } from './types'

export const SEARCH_ENGINES: Record<SearchEngineId, { name: string; url: string }> = {
  google: { name: 'Google', url: 'https://www.google.com/search?q=%s' },
  bing: { name: 'Bing', url: 'https://www.bing.com/search?q=%s' },
  duckduckgo: { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=%s' },
  ecosia: { name: 'Ecosia', url: 'https://www.ecosia.org/search?q=%s' },
  yahoo: { name: 'Yahoo!', url: 'https://search.yahoo.com/search?p=%s' }
}

export const ENGINE_IDS = Object.keys(SEARCH_ENGINES) as SearchEngineId[]

export function searchUrl(engine: SearchEngineId, query: string): string {
  return SEARCH_ENGINES[engine].url.replace('%s', encodeURIComponent(query))
}
