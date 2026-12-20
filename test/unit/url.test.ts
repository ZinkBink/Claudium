import { describe, expect, it } from 'vitest'
import { cursorSiteKey, normaliseSiteInput, toUrl } from '../../src/shared/url'

describe('toUrl', () => {
  it.each([
    ['eaglercraft.com', 'https://eaglercraft.com/'],
    ['localhost:8080', 'http://localhost:8080/'],
    ['C:\\Games\\test.html', 'file:///C:/Games/test.html'],
    ['javascript:alert(1)', null],
    ['minecraft cheats', null]
  ])('%s -> %s', (input, expected) => {
    expect(toUrl(input)).toBe(expected)
  })
})

describe('cursor site keys', () => {
  it('uses the host for web pages and "file" for local files', () => {
    expect(cursorSiteKey('https://play.eaglercraftranked.com/client/current/')).toBe('play.eaglercraftranked.com')
    expect(cursorSiteKey('file:///C:/Games/Claudium/test/pointerlock.html')).toBe('file')
  })
  it('normalises what the user types in settings', () => {
    expect(normaliseSiteInput('https://Eaglercraft.com/play')).toBe('eaglercraft.com')
    expect(normaliseSiteInput(' eaglercraft.com ')).toBe('eaglercraft.com')
    expect(normaliseSiteInput('file')).toBe('file')
    expect(normaliseSiteInput('')).toBeNull()
  })
})
