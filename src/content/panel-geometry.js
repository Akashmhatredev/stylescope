// Where the floating inspector sits. Pure functions, unit-tested in
// tests/unit/panel-geometry.test.js.
//
// The panel is anchored to the left or right edge of the viewport: `x` is the
// gap to that edge and `y` the gap to the top. Anchoring to an edge means a
// panel on the right grows leftwards when it gets wider and stays put when
// the window is resized.

/** Gap to the viewport edge for a docked panel. */
export const MARGIN = 12
/** The least gap a dragged panel keeps to the viewport edge. */
export const EDGE = 4
export const MIN_WIDTH = 160
export const MIN_HEIGHT = 32

export const DEFAULT_ANCHOR = { side: 'right', x: MARGIN, y: MARGIN }

const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max))

/**
 * The frame's rectangle in the viewport.
 * @param {{side: 'left'|'right', x: number, y: number}} anchor
 * @param {{width: number, height: number|'max'}} size  what the panel asked for
 * @param {{width: number, height: number}} viewport
 */
export function frameRect(anchor, size, viewport) {
  const width = clamp(size.width, Math.min(MIN_WIDTH, viewport.width), viewport.width - EDGE * 2)
  const tallest = Math.max(MIN_HEIGHT, viewport.height - MARGIN * 2)
  const height = size.height === 'max' ? tallest : clamp(size.height, MIN_HEIGHT, tallest)
  const wanted = anchor.side === 'right' ? viewport.width - width - anchor.x : anchor.x
  const left = clamp(wanted, EDGE, viewport.width - width - EDGE)
  const top = clamp(anchor.y, EDGE, viewport.height - height - EDGE)
  return { left: Math.round(left), top: Math.round(top), width: Math.round(width), height: Math.round(height) }
}

/** The anchor that reproduces `rect`, tied to whichever edge it is nearer. */
export function anchorFor(rect, viewport) {
  const side = rect.left + rect.width / 2 > viewport.width / 2 ? 'right' : 'left'
  return {
    side,
    x: Math.max(EDGE, Math.round(side === 'right' ? viewport.width - rect.left - rect.width : rect.left)),
    y: Math.max(EDGE, Math.round(rect.top)),
  }
}

export function overlapArea(a, b) {
  const width = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)
  const height = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top)
  return width > 0 && height > 0 ? width * height : 0
}

/** The part of `rect` inside the viewport, or null when none of it is. */
export function clipToViewport(rect, viewport) {
  const left = Math.max(0, rect.left)
  const top = Math.max(0, rect.top)
  const right = Math.min(viewport.width, rect.left + rect.width)
  const bottom = Math.min(viewport.height, rect.top + rect.height)
  if (right <= left || bottom <= top) return null
  return { left, top, width: right - left, height: bottom - top }
}

/**
 * A new anchor that covers less of `target` (the selected element) than the
 * current one, or null when the panel is fine where it is. Tries the other
 * side first, then below or above the element, then the corners; the first
 * candidate that clears the element wins, otherwise the one covering least.
 */
export function chooseDock(anchor, size, viewport, target) {
  const visible = clipToViewport(target, viewport)
  if (!visible) return null
  const current = frameRect(anchor, size, viewport)
  const covered = overlapArea(current, visible)
  if (!covered) return null

  const other = anchor.side === 'right' ? 'left' : 'right'
  const bottom = viewport.height - current.height - MARGIN
  const candidates = [
    { side: other, x: MARGIN, y: anchor.y },
    { side: anchor.side, x: anchor.x, y: visible.top + visible.height + MARGIN },
    { side: anchor.side, x: anchor.x, y: visible.top - current.height - MARGIN },
    { side: other, x: MARGIN, y: MARGIN },
    { side: anchor.side, x: MARGIN, y: bottom },
    { side: other, x: MARGIN, y: bottom },
  ]
  let best = null
  let bestArea = covered
  for (const candidate of candidates) {
    const area = overlapArea(frameRect(candidate, size, viewport), visible)
    if (area < bestArea) {
      best = candidate
      bestArea = area
      if (!area) break
    }
  }
  return best
}
