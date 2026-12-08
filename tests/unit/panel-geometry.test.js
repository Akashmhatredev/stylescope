import { describe, expect, test } from 'vitest'
import { EDGE, MARGIN, anchorFor, chooseDock, clipToViewport, frameRect, overlapArea } from '../../src/content/panel-geometry.js'

const viewport = { width: 1280, height: 800 }
const size = { width: 360, height: 500 }
const right = { side: 'right', x: MARGIN, y: MARGIN }

describe('frameRect', () => {
  test('docks to the right or left edge', () => {
    expect(frameRect(right, size, viewport)).toEqual({ left: 1280 - 360 - 12, top: 12, width: 360, height: 500 })
    expect(frameRect({ side: 'left', x: 12, y: 40 }, size, viewport)).toEqual({ left: 12, top: 40, width: 360, height: 500 })
  })

  test('a panel on the right grows leftwards when it gets wider', () => {
    const narrow = frameRect(right, size, viewport)
    const wide = frameRect(right, { width: 460, height: 500 }, viewport)
    expect(wide.left + wide.width).toBe(narrow.left + narrow.width)
    expect(wide.left).toBe(narrow.left - 100)
  })

  test('never taller than the viewport allows; "max" fills it', () => {
    expect(frameRect(right, { width: 360, height: 5000 }, viewport).height).toBe(800 - MARGIN * 2)
    expect(frameRect(right, { width: 360, height: 'max' }, viewport).height).toBe(800 - MARGIN * 2)
  })

  test('stays inside the viewport when it grows or the window shrinks', () => {
    const low = frameRect({ side: 'right', x: 12, y: 700 }, size, viewport)
    expect(low.top + low.height).toBe(800 - EDGE)
    const small = frameRect(right, size, { width: 300, height: 400 })
    expect(small.left).toBeGreaterThanOrEqual(EDGE)
    expect(small.left + small.width).toBeLessThanOrEqual(300 - EDGE)
    expect(small.top + small.height).toBeLessThanOrEqual(400)
  })

  test('a far-off anchor is pulled back to the edge', () => {
    expect(frameRect({ side: 'left', x: -500, y: -500 }, size, viewport)).toMatchObject({ left: EDGE, top: EDGE })
    expect(frameRect({ side: 'right', x: -500, y: 9999 }, size, viewport)).toMatchObject({ left: 1280 - 360 - EDGE, top: 800 - 500 - EDGE })
  })
})

describe('anchorFor', () => {
  test('ties the panel to the nearer edge and round-trips through frameRect', () => {
    const dropped = { left: 100, top: 220, width: 360, height: 500 }
    const anchor = anchorFor(dropped, viewport)
    expect(anchor).toEqual({ side: 'left', x: 100, y: 220 })
    expect(frameRect(anchor, size, viewport)).toEqual(dropped)
    const onRight = { left: 800, top: 30, width: 360, height: 500 }
    expect(anchorFor(onRight, viewport)).toEqual({ side: 'right', x: 120, y: 30 })
    expect(frameRect(anchorFor(onRight, viewport), size, viewport)).toEqual(onRight)
  })
})

describe('overlap and clipping', () => {
  test('overlapArea', () => {
    expect(overlapArea({ left: 0, top: 0, width: 100, height: 100 }, { left: 50, top: 50, width: 100, height: 100 })).toBe(2500)
    expect(overlapArea({ left: 0, top: 0, width: 100, height: 100 }, { left: 100, top: 0, width: 50, height: 50 })).toBe(0)
  })
  test('clipToViewport', () => {
    expect(clipToViewport({ left: -50, top: 700, width: 200, height: 300 }, viewport)).toEqual({ left: 0, top: 700, width: 150, height: 100 })
    expect(clipToViewport({ left: 0, top: 900, width: 100, height: 100 }, viewport)).toBeNull()
  })
})

describe('chooseDock: keep the selected element visible', () => {
  test('stays put when the element is not covered', () => {
    expect(chooseDock(right, size, viewport, { left: 100, top: 100, width: 400, height: 60 })).toBeNull()
  })

  test('moves to the other side when the element is under the panel', () => {
    const next = chooseDock(right, size, viewport, { left: 1000, top: 60, width: 200, height: 40 })
    expect(next).toMatchObject({ side: 'left' })
    expect(overlapArea(frameRect(next, size, viewport), { left: 1000, top: 60, width: 200, height: 40 })).toBe(0)
  })

  test('for an element that spans the width, goes below it (or above)', () => {
    const banner = { left: 0, top: 20, width: 1280, height: 80 }
    const next = chooseDock(right, size, viewport, banner)
    expect(overlapArea(frameRect(next, size, viewport), banner)).toBe(0)
    expect(next.side).toBe('right')
    const footer = { left: 0, top: 700, width: 1280, height: 100 }
    const low = { side: 'right', x: 12, y: 290 }
    const moved = chooseDock(low, size, viewport, footer)
    expect(overlapArea(frameRect(moved, size, viewport), footer)).toBe(0)
  })

  test('when nothing clears it, picks the position covering least', () => {
    const huge = { left: 0, top: 0, width: 1280, height: 800 }
    // every candidate is fully inside the element: no improvement, so stay
    expect(chooseDock(right, size, viewport, huge)).toBeNull()
    const tall = { left: 700, top: 0, width: 580, height: 800 }
    const next = chooseDock(right, size, viewport, tall)
    expect(next.side).toBe('left')
  })

  test('ignores an element that is off screen', () => {
    expect(chooseDock(right, size, viewport, { left: 1000, top: 2000, width: 200, height: 40 })).toBeNull()
  })
})
