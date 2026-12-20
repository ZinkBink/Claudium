import { describe, expect, it } from 'vitest'
import { dipToPhysical, isNear, viewCentre } from '../../src/shared/geometry'

describe('viewCentre', () => {
  it('adds the window content origin, the view offset and half the view size', () => {
    // Windowed: content area at (100, 50), toolbar 116 DIP tall, view 1280x700 below it.
    const c = viewCentre({ x: 100, y: 50, width: 1280, height: 816 }, { x: 0, y: 116, width: 1280, height: 700 })
    expect(c.local).toEqual({ x: 640, y: 350 })
    expect(c.screen).toEqual({ x: 740, y: 516 })
  })

  it('handles F11 fullscreen (view fills the window at 0,0)', () => {
    const c = viewCentre({ x: 0, y: 0, width: 1920, height: 1080 }, { x: 0, y: 0, width: 1920, height: 1080 })
    expect(c.screen).toEqual({ x: 960, y: 540 })
  })

  it('floors odd sizes so local and screen agree', () => {
    const c = viewCentre({ x: 10, y: 10, width: 801, height: 601 }, { x: 0, y: 0, width: 801, height: 601 })
    expect(c.local).toEqual({ x: 400, y: 300 })
    expect(c.screen).toEqual({ x: 410, y: 310 })
  })

  it('works on a monitor to the left of the primary (negative coordinates)', () => {
    const c = viewCentre({ x: -1600, y: 100, width: 1200, height: 800 }, { x: 0, y: 84, width: 1200, height: 716 })
    expect(c.screen).toEqual({ x: -1000, y: 542 })
  })
})

describe('dipToPhysical', () => {
  const primary = (scale: number) => ({ dipOrigin: { x: 0, y: 0 }, physicalOrigin: { x: 0, y: 0 }, scale })

  it('is unchanged at 100%', () => {
    expect(dipToPhysical({ x: 740, y: 516 }, primary(1))).toEqual({ x: 740, y: 516 })
  })
  it('scales at 125%', () => {
    expect(dipToPhysical({ x: 740, y: 516 }, primary(1.25))).toEqual({ x: 925, y: 645 })
  })
  it('scales and rounds at 150%', () => {
    expect(dipToPhysical({ x: 741, y: 517 }, primary(1.5))).toEqual({ x: 1112, y: 776 })
  })
  it('offsets from a second monitor origin', () => {
    // Second monitor at 150%: DIP origin 1920, physical origin 1920.
    const second = { dipOrigin: { x: 1920, y: 0 }, physicalOrigin: { x: 1920, y: 0 }, scale: 1.5 }
    expect(dipToPhysical({ x: 2560, y: 540 }, second)).toEqual({ x: 2880, y: 810 })
  })
})

describe('isNear', () => {
  it('uses an inclusive tolerance on both axes', () => {
    expect(isNear({ x: 10, y: 10 }, { x: 11, y: 9 }, 1)).toBe(true)
    expect(isNear({ x: 10, y: 10 }, { x: 12, y: 10 }, 1)).toBe(false)
  })
})
