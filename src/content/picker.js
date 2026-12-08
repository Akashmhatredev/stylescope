// Inspect mode. While active, hovering highlights the element under the
// cursor, clicking adds it to the selection (never replacing earlier ones),
// and dragging over text adds the elements that hold the selected text.
// Page handlers never see these clicks, so links and buttons don't fire.

import { eventTarget, parentOf } from './dom-utils.js'

const SWALLOW = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'auxclick', 'touchstart', 'touchend']

export class Picker {
  /**
   * @param {object} opts
   * @param {import('./highlight-manager.js').HighlightManager} opts.overlay
   * @param {(node: Node) => boolean} opts.isOwn
   * @param {(el: Element) => object} opts.hoverInfo
   * @param {(el: Element) => void} opts.onPick
   * @param {(selection: Selection) => void} opts.onPickText
   * @param {() => void} opts.onStop
   * @param {() => void} [opts.onPageHover]  the pointer is over the page (not over StyleScope's own UI)
   * @param {() => boolean} [opts.isSuspended] true while the pointer is doing something else (dragging the inspector)
   */
  constructor({ overlay, isOwn, hoverInfo, onPick, onPickText, onStop, onPageHover, isSuspended }) {
    this.overlay = overlay
    this.isOwn = isOwn
    this.hoverInfo = hoverInfo
    this.onPick = onPick
    this.onPickText = onPickText
    this.onStop = onStop
    this.onPageHover = onPageHover
    this.isSuspended = isSuspended || (() => false)
    this.active = false
    this.hovered = null
    this.childTrail = []
    this.pending = null
    this.raf = 0
    this.down = null
    this.suppressClick = false

    this.handleMove = this.handleMove.bind(this)
    this.handleSwallow = this.handleSwallow.bind(this)
    this.handleKey = this.handleKey.bind(this)
    this.handleLeave = this.handleLeave.bind(this)
    this.handleOver = this.handleOver.bind(this)
  }

  start() {
    if (this.active) return
    this.active = true
    window.addEventListener('pointermove', this.handleMove, { capture: true, passive: true })
    document.addEventListener('mouseleave', this.handleLeave, true)
    window.addEventListener('pointerover', this.handleOver, { capture: true, passive: true })
    for (const type of SWALLOW) window.addEventListener(type, this.handleSwallow, { capture: true, passive: false })
    window.addEventListener('keydown', this.handleKey, true)
    this.overlay.setInspecting(true)
    this.overlay.setFrameCovers({ move: (frame, event) => this.handleFrameMove(frame, event), pick: (frame, event) => this.handleFramePick(frame, event) })
  }

  stop() {
    if (!this.active) return
    this.active = false
    window.removeEventListener('pointermove', this.handleMove, { capture: true })
    document.removeEventListener('mouseleave', this.handleLeave, true)
    window.removeEventListener('pointerover', this.handleOver, { capture: true })
    for (const type of SWALLOW) window.removeEventListener(type, this.handleSwallow, { capture: true })
    window.removeEventListener('keydown', this.handleKey, true)
    cancelAnimationFrame(this.raf)
    this.raf = 0
    this.hovered = null
    this.childTrail = []
    this.overlay.setFrameCovers(null)
    this.overlay.setInspecting(false)
  }

  toggle() {
    if (this.active) this.stop()
    else this.start()
    return this.active
  }

  setHovered(el) {
    this.hovered = el
    if (el) this.overlay.setHover(el, this.hoverInfo(el))
    else this.overlay.clearHover()
  }

  refreshHover() {
    if (this.hovered) this.overlay.setHover(this.hovered, this.hoverInfo(this.hovered))
  }

  handleLeave() {
    this.pending = null
    this.setHovered(null)
  }

  /**
   * What the user is pointing at when the pointer is over a frame's cover:
   * the frame, unless something on the page is drawn over it at that point.
   */
  frameTarget(frame, event) {
    for (const node of document.elementsFromPoint(event.clientX, event.clientY)) {
      if (this.isOwn(node)) continue
      return node === frame || node.contains(frame) ? frame : node
    }
    return frame
  }

  handleFrameMove(frame, event) {
    if (!this.active || this.isSuspended()) return
    this.onPageHover?.()
    const target = this.frameTarget(frame, event)
    this.pending = target
    if (target !== this.hovered) {
      this.childTrail = []
      this.setHovered(target)
    }
  }

  handleFramePick(frame, event) {
    if (!this.active || this.isSuspended()) return
    this.onPick(this.frameTarget(frame, event))
    this.refreshHover()
  }

  /** The pointer moved onto the floating inspector: stop highlighting the page under it. */
  handleOver(event) {
    const target = eventTarget(event)
    // (A frame cover is also one of our nodes; it reports its own hover right after.)
    if (target && this.isOwn(target) && this.hovered) {
      this.pending = null
      this.setHovered(null)
    }
  }

  handleMove(event) {
    if (this.isSuspended()) return
    const target = eventTarget(event)
    if (!target || this.isOwn(target)) return
    if (this.down && Math.abs(event.clientX - this.down.x) + Math.abs(event.clientY - this.down.y) > 4) this.down.dragged = true
    this.onPageHover?.()
    this.pending = target
    if (this.raf) return
    this.raf = requestAnimationFrame(() => {
      this.raf = 0
      if (this.pending && this.pending !== this.hovered) {
        this.childTrail = []
        this.setHovered(this.pending)
      }
    })
  }

  handleSwallow(event) {
    if (this.isSuspended()) return
    const target = eventTarget(event)
    if (!target || this.isOwn(target)) return
    // Keep the page from reacting. mousedown keeps its default so the user
    // can still drag to select text.
    event.stopImmediatePropagation()
    const type = event.type
    if (type === 'pointerdown' || type === 'mousedown') {
      if (event.button === 0 && type === 'mousedown') this.down = { x: event.clientX, y: event.clientY, dragged: false }
      if (event.button !== 0) event.preventDefault()
      return
    }
    if (type === 'touchstart' || type === 'touchend') return
    if (type === 'mouseup' && event.button === 0) {
      const selection = window.getSelection()
      const dragged = this.down?.dragged || event.detail >= 2
      this.down = null
      if (dragged && selection && !selection.isCollapsed && selection.toString().trim()) {
        this.suppressClick = true
        this.onPickText(selection)
        setTimeout(() => {
          this.suppressClick = false
        }, 0)
      }
      return
    }
    if (type === 'pointerup' || type === 'mouseup') return
    event.preventDefault()
    if (type !== 'click' || event.button !== 0) return
    if (this.suppressClick) {
      this.suppressClick = false
      return
    }
    this.onPick(target)
    this.refreshHover()
  }

  handleKey(event) {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopImmediatePropagation()
      this.stop()
      this.onStop?.()
      return
    }
    if (!this.hovered) return
    if (event.key === 'ArrowUp') {
      const parent = parentOf(this.hovered)
      if (parent && parent.nodeType === 1) {
        this.childTrail.push(this.hovered)
        this.setHovered(parent)
      }
    } else if (event.key === 'ArrowDown') {
      const child = this.childTrail.pop() || this.hovered.firstElementChild
      if (child) this.setHovered(child)
    } else if (event.key === 'Enter') {
      this.onPick(this.hovered)
      this.refreshHover()
    } else {
      return
    }
    event.preventDefault()
    event.stopImmediatePropagation()
  }
}
