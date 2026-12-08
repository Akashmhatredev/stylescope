import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'

// The same inspector runs in three places:
//   page    floating over the page it inspects, inside the frame the content
//           script creates (panel.html)
//   side    docked in Chrome's side panel (workspace.html)
//   window  in its own window, pinned to one tab (workspace.html?tabId=)

function detect() {
  let framed = true
  try {
    framed = window.top !== window
  } catch {
    framed = true
  }
  const pinned = new URLSearchParams(location.search).get('tabId')
  return {
    kind: framed ? 'page' : pinned ? 'window' : 'side',
    floating: framed,
    /** Handed to the frame by the content script; proves this page was opened by it. */
    nonce: framed ? location.hash.slice(1) : null,
  }
}

export const HOST = detect()

/** Width the floating inspector asks for, per view. */
export const PANEL_WIDTH = { inspect: 360, compare: 460, history: 360, settings: 360, minimized: 236 }

/** Geometry messages to the content script that owns the frame (no-op when docked). */
export function postToPage(type, payload = {}) {
  if (!HOST.floating) return
  window.parent.postMessage({ __stylescope: HOST.nonce, type, ...payload }, '*')
}

/**
 * Fired on this window when the user presses on the inspected page. The
 * page is another document, so a menu here would otherwise never learn that
 * the user clicked away from it.
 */
export const OUTSIDE_EVENT = 'stylescope:outside'

if (HOST.floating) {
  window.addEventListener('message', (event) => {
    if (event.source !== window.parent || event.data?.__stylescope !== HOST.nonce) return
    if (event.data.type === 'page-pointerdown') window.dispatchEvent(new Event(OUTSIDE_EVENT))
  })
}

/**
 * Lets a popover (menu, dialog) ask the floating inspector to be at least so
 * tall while it is open, so it is not cut off by a short frame.
 */
export const LayoutContext = createContext({ reserve: () => () => {} })
export const useLayout = () => useContext(LayoutContext)

/**
 * Sizes the floating inspector to its content: the height of the fixed top
 * and bottom areas plus the natural height of the scrolling content. The
 * content script clamps the result to the viewport, at which point the
 * content scrolls.
 * @param {object} opts
 * @param {number} opts.width
 * @param {boolean} [opts.fill]  take all the height the viewport allows
 */
export function usePanelLayout({ width, fill = false }) {
  const topRef = useRef(null)
  const contentRef = useRef(null)
  const bottomRef = useRef(null)
  const reservations = useRef(new Map())
  const frame = useRef(0)
  const last = useRef('')
  const params = useRef({ width, fill })
  params.current = { width, fill }

  const measure = useCallback(() => {
    if (!HOST.floating) return
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => {
      const natural = (topRef.current?.offsetHeight || 0) + (contentRef.current?.offsetHeight || 0) + (bottomRef.current?.offsetHeight || 0)
      if (!natural) return
      const reserved = Math.max(0, ...reservations.current.values())
      const height = params.current.fill ? 'max' : Math.ceil(Math.max(natural, reserved))
      const key = `${params.current.width}x${height}`
      if (key === last.current) return
      last.current = key
      postToPage('layout', { width: params.current.width, height })
    })
  }, [])

  useLayoutEffect(() => {
    if (!HOST.floating) return
    const observer = new ResizeObserver(measure)
    for (const ref of [topRef, contentRef, bottomRef]) if (ref.current) observer.observe(ref.current)
    measure()
    return () => observer.disconnect()
  })

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  const reserve = useCallback(
    (height) => {
      const id = Symbol('reservation')
      reservations.current.set(id, height)
      measure()
      return () => {
        reservations.current.delete(id)
        measure()
      }
    },
    [measure],
  )

  const layout = useRef({ reserve }).current
  return { topRef, contentRef, bottomRef, layout }
}

/** Keeps the floating inspector at least `height` tall while `active` is true. */
export function useReserve(active, height) {
  const { reserve } = useLayout()
  useLayoutEffect(() => {
    if (!active || !height) return
    return reserve(height)
  }, [active, height, reserve])
}

/** How far the pointer must travel before a press on the header becomes a drag. */
const DRAG_THRESHOLD = 4

/**
 * Dragging the floating inspector by its header.
 *
 * The whole header is the handle, buttons included: a press that moves more
 * than a few pixels is a drag (and the click it would have ended in is
 * dropped), a press that does not is an ordinary click. The header is full of
 * controls, so a handle limited to the gaps between them would be too small
 * to grab.
 *
 * Once dragging, the pointer is captured in this frame and movement is
 * reported in screen coordinates, which do not change as the frame moves
 * under the pointer. Screen coordinates ignore page zoom while the frame is
 * positioned in CSS pixels, so deltas are divided by the tab's zoom factor.
 *
 * The frame follows the pointer a moment late. If the pointer gets ahead of
 * it, the browser can start sending the pointer's events to the page; the
 * content script then carries the drag on from there (see PanelFrame) and
 * tells this frame when it ended ("drag-cancel").
 */
export function usePanelDrag(tabId) {
  const zoom = useRef(1)
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    if (!HOST.floating || tabId == null) return
    let alive = true
    chrome.tabs.getZoom(tabId).then(
      (factor) => alive && (zoom.current = factor || 1),
      () => {},
    )
    const onZoom = (info) => {
      if (info.tabId === tabId) zoom.current = info.newZoomFactor || 1
    }
    chrome.tabs.onZoomChange?.addListener(onZoom)
    return () => {
      alive = false
      chrome.tabs.onZoomChange?.removeListener(onZoom)
    }
  }, [tabId])

  // The drag in progress, so a message from the content script can end it.
  const current = useRef(null)
  useEffect(() => {
    if (!HOST.floating) return
    const onMessage = (event) => {
      if (event.source !== window.parent || event.data?.__stylescope !== HOST.nonce) return
      if (event.data.type === 'drag-cancel') current.current?.cancel()
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  const onPointerDown = useCallback((event) => {
    if (event.button !== 0 || current.current) return
    // Text fields and open menus keep their own pointer behaviour.
    if (event.target.closest('input, select, textarea, [role="menu"], [data-nodrag]')) return
    const handle = event.currentTarget
    const start = { x: event.screenX, y: event.screenY }
    let active = false
    let frame = 0
    let latest = null

    const send = () => {
      frame = 0
      if (latest) postToPage('drag', { dx: (latest.screenX - start.x) / zoom.current, dy: (latest.screenY - start.y) / zoom.current })
    }
    const swallowClick = (ev) => {
      ev.stopPropagation()
      ev.preventDefault()
    }
    const stop = () => {
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('pointerup', end, true)
      window.removeEventListener('pointercancel', end, true)
      cancelAnimationFrame(frame)
      current.current = null
      if (!active) return false
      try {
        handle.releasePointerCapture(event.pointerId)
      } catch {
        // capture already gone
      }
      setDragging(false)
      return true
    }
    function move(ev) {
      // The button came up somewhere this frame did not see.
      if (ev.buttons === 0) return end(ev)
      if (!active) {
        if (Math.abs(ev.screenX - start.x) + Math.abs(ev.screenY - start.y) < DRAG_THRESHOLD) return
        active = true
        try {
          handle.setPointerCapture(event.pointerId)
        } catch {
          // the content script takes over if the pointer leaves the frame
        }
        setDragging(true)
        // Where in the frame the pointer went down, so the page can follow the same pointer.
        postToPage('drag-start', { gx: event.clientX, gy: event.clientY })
      }
      latest = ev
      if (!frame) frame = requestAnimationFrame(send)
    }
    function end(ev) {
      const wasDragging = active
      if (!stop()) return
      if (ev.type === 'pointerup') latest = ev
      send()
      if (wasDragging && ev.type === 'pointerup') {
        // The press ended a drag, not a click on whatever was under it.
        window.addEventListener('click', swallowClick, { capture: true, once: true })
        setTimeout(() => window.removeEventListener('click', swallowClick, { capture: true }), 250)
      }
      postToPage('drag-end')
    }
    current.current = { cancel: stop }
    window.addEventListener('pointermove', move, true)
    window.addEventListener('pointerup', end, true)
    window.addEventListener('pointercancel', end, true)
  }, [])

  if (!HOST.floating) return {}
  return { onPointerDown, 'data-dragging': dragging ? 'true' : undefined }
}
