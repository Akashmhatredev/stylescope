// The floating inspector's frame on the page.
//
// The inspector UI itself is an extension page (panel.html) shown in an
// iframe. That keeps it apart from the page in both directions: the page's
// CSS and scripts cannot reach into it, and what you type in it never reaches
// the page's own keyboard shortcuts. This module owns only the frame element:
// whether it is shown, where it sits, how big it is and dragging.
//
// The frame lives in the overlay's closed shadow root, so page selectors such
// as `iframe { ... }` do not match it.

import { DEFAULT_ANCHOR, anchorFor, chooseDock, frameRect } from './panel-geometry.js'

const DEFAULT_SIZE = { width: 360, height: 260 }
/** How long the panel page gets to load and say hello before we call it blocked. */
const LOAD_TIMEOUT = 8000

function randomToken() {
  const bytes = new Uint8Array(12)
  crypto.getRandomValues(bytes)
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const finite = (value, fallback) => (Number.isFinite(value) ? value : fallback)

/**
 * What must stay visible of an element: its contents. A heading's box is as
 * wide as its container, but only its text needs to stay clear of the panel.
 */
function contentRect(el) {
  try {
    const range = document.createRange()
    range.selectNodeContents(el)
    const rect = range.getBoundingClientRect()
    if (rect.width && rect.height) return rect
  } catch {
    // fall through to the element's own box
  }
  return el.getBoundingClientRect()
}

export class PanelFrame {
  /**
   * @param {object} opts
   * @param {import('./highlight-manager.js').HighlightManager} opts.overlay
   * @param {() => void} opts.onChange   open / minimized / position changed
   * @param {() => void} opts.onBlocked  the panel page never loaded (the page forbids the frame)
   */
  constructor({ overlay, onChange, onBlocked }) {
    this.overlay = overlay
    this.onChange = onChange
    this.onBlocked = onBlocked
    this.state = { open: false, minimized: false, manual: false, ...DEFAULT_ANCHOR }
    this.size = { ...DEFAULT_SIZE }
    this.rect = null
    this.frame = null
    this.ready = false
    this.blocked = false
    this.drag = null
    this.theme = 'light'
    this.loadTimer = 0
    /** Whether a text field in the panel has focus (reported by the panel page). */
    this.typing = false
    /** Proves to this content script that a panel page was created by it. */
    this.nonce = randomToken()
    this.handleMessage = this.handleMessage.bind(this)
    this.handlePagePointer = this.handlePagePointer.bind(this)
    // A press anywhere on the page: the panel closes its open menu, as it would for a press beside it.
    this.handlePageDown = () => {
      if (this.ready && !this.drag) this.post('page-pointerdown')
    }
    this.handleResize = () => this.layout()
  }

  get isOpen() {
    return this.state.open
  }

  get dragging() {
    return !!this.drag
  }

  viewport() {
    const root = document.documentElement
    return {
      // clientWidth leaves out the page's vertical scrollbar.
      width: Math.min(window.innerWidth, root.clientWidth || window.innerWidth),
      height: window.innerHeight,
    }
  }

  /** Shows the panel. Asking for it again also brings it back from its minimized pill. */
  show({ keepMinimized = false } = {}) {
    this.state.open = true
    this.blocked = false
    if (!keepMinimized) this.state.minimized = false
    this.mount()
    this.layout()
    this.onChange()
  }

  hide() {
    if (!this.state.open) return
    this.state.open = false
    this.unmount()
    this.onChange()
  }

  /**
   * @param {{minimized?: boolean, dock?: 'left'|'right'}} patch
   *   `dock` puts the panel back in a top corner: the way to move it without dragging.
   */
  set(patch) {
    let changed = false
    if (typeof patch.minimized === 'boolean' && patch.minimized !== this.state.minimized) {
      this.state.minimized = patch.minimized
      changed = true
    }
    if (patch.dock === 'left' || patch.dock === 'right') {
      Object.assign(this.state, DEFAULT_ANCHOR, { side: patch.dock, manual: true })
      this.layout()
      changed = true
    }
    if (changed) this.onChange()
  }

  mount() {
    this.overlay.ensure()
    if (!this.frame) {
      const frame = document.createElement('iframe')
      frame.className = 'frame'
      frame.title = 'StyleScope inspector'
      // Copy buttons use the async clipboard; nothing else is delegated.
      frame.setAttribute('allow', 'clipboard-write')
      frame.src = chrome.runtime.getURL(`panel.html#${this.nonce}`)
      this.frame = frame
      this.ready = false
      window.addEventListener('message', this.handleMessage)
      window.addEventListener('resize', this.handleResize, { passive: true })
      window.addEventListener('pointerdown', this.handlePageDown, { capture: true, passive: true })
    }
    this.frame.classList.toggle('dark', this.theme === 'dark')
    if (!this.frame.isConnected) {
      // (Re)attaching an iframe loads it again, so wait for a new hello.
      this.ready = false
      this.overlay.mount(this.frame)
      clearTimeout(this.loadTimer)
      this.loadTimer = setTimeout(() => this.handleLoadTimeout(), LOAD_TIMEOUT)
    }
    this.frame.classList.add('on')
  }

  unmount() {
    clearTimeout(this.loadTimer)
    window.removeEventListener('message', this.handleMessage)
    window.removeEventListener('resize', this.handleResize)
    window.removeEventListener('pointerdown', this.handlePageDown, { capture: true })
    if (this.drag) for (const type of ['pointermove', 'pointerup', 'pointercancel']) window.removeEventListener(type, this.handlePagePointer, true)
    this.frame?.remove()
    this.frame = null
    this.ready = false
    this.drag = null
    this.rect = null
    this.typing = false
    this.size = { ...DEFAULT_SIZE }
  }

  handleLoadTimeout() {
    if (this.ready || !this.state.open) return
    this.blocked = true
    this.state.open = false
    this.unmount()
    this.onBlocked?.()
    this.onChange()
  }

  /** The panel page's hello: true when it is the page this instance created. */
  accept(nonce) {
    if (!this.state.open || !this.frame || nonce !== this.nonce) return false
    this.ready = true
    clearTimeout(this.loadTimer)
    return true
  }

  setTheme(theme) {
    this.theme = theme === 'dark' ? 'dark' : 'light'
    this.frame?.classList.toggle('dark', this.theme === 'dark')
  }

  layout() {
    if (!this.frame || this.drag) return
    this.apply(frameRect(this.state, this.size, this.viewport()))
  }

  apply(rect) {
    this.rect = rect
    const style = this.frame.style
    style.left = `${rect.left}px`
    style.top = `${rect.top}px`
    style.width = `${rect.width}px`
    style.height = `${rect.height}px`
  }

  /**
   * Geometry messages posted by the panel page. Only messages whose source is
   * our own frame are read, so the page cannot move or resize the panel.
   */
  handleMessage(event) {
    if (!this.frame || event.source !== this.frame.contentWindow) return
    const data = event.data
    if (!data || data.__stylescope !== this.nonce) return
    switch (data.type) {
      case 'layout': {
        const width = Math.round(Math.min(Math.max(finite(data.width, DEFAULT_SIZE.width), 120), 760))
        const height = data.height === 'max' ? 'max' : Math.round(Math.min(Math.max(finite(data.height, DEFAULT_SIZE.height), 24), 4000))
        if (width === this.size.width && height === this.size.height) return
        this.size = { width, height }
        this.layout()
        break
      }
      case 'focus':
        this.typing = !!data.typing
        break
      case 'drag-start':
        this.beginDrag(finite(data.gx, 0), finite(data.gy, 0))
        break
      case 'drag':
        this.dragTo(finite(data.dx, 0), finite(data.dy, 0))
        break
      case 'drag-end':
        this.endDrag(false)
        break
      default:
        break
    }
  }

  /**
   * A drag starts in the panel (the pointer went down on its header) and is
   * normally driven by the movement the panel reports. But the frame trails
   * the pointer by a frame or two, and once the pointer is no longer over it
   * the browser may send the pointer's events to the page instead. So while
   * a drag is on, pointer events arriving here continue it: `gx, gy` is where
   * in the frame the pointer went down, which gives its position in the page.
   */
  beginDrag(gx, gy) {
    if (!this.rect || this.drag) return
    this.drag = { left: this.rect.left, top: this.rect.top, px: this.rect.left + gx, py: this.rect.top + gy }
    this.frame.classList.add('dragging')
    for (const type of ['pointermove', 'pointerup', 'pointercancel']) window.addEventListener(type, this.handlePagePointer, true)
  }

  /** Moves the frame to where it was when the drag began plus (dx, dy), clamped like any other layout. */
  dragTo(dx, dy) {
    if (!this.drag) return
    const viewport = this.viewport()
    const { width, height } = this.rect
    const moved = { left: this.drag.left + dx, top: this.drag.top + dy, width, height }
    this.apply(frameRect(anchorFor(moved, viewport), { width, height }, viewport))
  }

  endDrag(fromPage) {
    if (!this.drag) return
    this.drag = null
    for (const type of ['pointermove', 'pointerup', 'pointercancel']) window.removeEventListener(type, this.handlePagePointer, true)
    this.frame?.classList.remove('dragging')
    if (this.rect) Object.assign(this.state, anchorFor(this.rect, this.viewport()), { manual: true })
    // The panel never saw the pointer come up; tell it the drag is over.
    if (fromPage) this.post('drag-cancel')
    this.layout()
    this.onChange()
  }

  handlePagePointer(event) {
    if (!this.drag) return
    // The page should not react to a drag of the inspector.
    event.stopImmediatePropagation()
    if (event.type === 'pointermove' && event.buttons !== 0) {
      this.dragTo(event.clientX - this.drag.px, event.clientY - this.drag.py)
      return
    }
    if (event.type === 'pointerup') this.dragTo(event.clientX - this.drag.px, event.clientY - this.drag.py)
    this.endDrag(true)
  }

  /** A message to the panel page. Only ever sent to the extension's own origin. */
  post(type, payload = {}) {
    try {
      this.frame?.contentWindow?.postMessage({ __stylescope: this.nonce, type, ...payload }, new URL(chrome.runtime.getURL('')).origin)
    } catch {
      // the frame is gone
    }
  }

  /**
   * Moves a panel the user has not placed themselves out of the way of an
   * element they just selected. A panel that was dragged stays where it was put.
   */
  avoid(el) {
    if (!this.state.open || this.state.manual || this.drag || !this.frame || !el?.isConnected) return
    const r = contentRect(el)
    const next = chooseDock(this.state, this.size, this.viewport(), { left: r.left, top: r.top, width: r.width, height: r.height })
    if (!next) return
    Object.assign(this.state, next)
    this.layout()
    this.onChange()
  }

  /**
   * Hands keyboard focus back to the page. While inspecting, the arrow keys,
   * Enter and Esc drive the picker, and they only reach the page if the page
   * has focus; after a click in the panel it does not. Skipped while the user
   * is typing in one of the panel's fields.
   */
  releaseFocus() {
    if (!this.frame || this.typing || document.activeElement !== this.overlay.hostElement) return
    this.frame.blur()
    window.focus()
  }

  serialize() {
    const { open, minimized, manual, side, x, y } = this.state
    return { open, minimized, manual, side, x, y, blocked: this.blocked }
  }

  /** Puts the panel back the way a stored snapshot had it (after a reload). */
  restore(data) {
    if (!data || typeof data !== 'object') return
    this.state.minimized = !!data.minimized
    this.state.manual = !!data.manual
    this.state.side = data.side === 'left' ? 'left' : 'right'
    this.state.x = Math.max(0, finite(data.x, DEFAULT_ANCHOR.x))
    this.state.y = Math.max(0, finite(data.y, DEFAULT_ANCHOR.y))
    if (data.open) this.show({ keepMinimized: true })
  }

  destroy() {
    this.state.open = false
    this.unmount()
  }
}
