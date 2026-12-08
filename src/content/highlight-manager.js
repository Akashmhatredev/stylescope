// The on-page overlay: hover highlight (box model), tooltip, numbered
// markers for selected elements, the inspector-hover highlight, a focus flash
// and a small toast. Everything lives in a closed shadow root on one host
// element with pointer-events: none, so the page never receives our styles
// and our nodes never receive the page's. The floating inspector's frame is
// mounted in the same root (see panel-frame.js); it is the one node that
// takes pointer events.

import { OWN_ATTR, describe, isOwnNode } from './dom-utils.js'

const HOST_TAG = 'stylescope-overlay'
const ACCENT = '#3b82f6'

const HOST_STYLE = [
  'all: initial',
  'position: fixed',
  'inset: 0',
  'width: 100vw',
  'height: 100vh',
  'margin: 0',
  'padding: 0',
  'border: 0',
  'background: transparent',
  'pointer-events: none',
  'z-index: 2147483647',
  'display: block',
  'overflow: visible',
  'max-width: none',
  'max-height: none',
  'color-scheme: normal',
]
  .map((d) => `${d} !important`)
  .join('; ')

const CSS_TEXT = `
:host { all: initial; }
* { box-sizing: border-box; }
.box { position: fixed; left: 0; top: 0; pointer-events: none; display: none; will-change: transform; }
.box.on { display: block; }
.m { border-style: solid; border-color: rgba(246, 178, 107, 0.42); }
.b { border-style: solid; border-color: rgba(255, 229, 153, 0.5); }
.p { border-style: solid; border-color: rgba(147, 196, 125, 0.45); }
.c { background: rgba(111, 168, 220, 0.42); }
.outline { outline: 1.5px solid ${ACCENT}; outline-offset: 0; }
.tip {
  position: fixed; left: 0; top: 0; display: none; max-width: min(460px, calc(100vw - 16px));
  font: 500 11px/1.45 ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  color: #e7e8ea; background: #111214; border: 1px solid #2e3238; border-radius: 4px;
  padding: 5px 7px; box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35); white-space: nowrap;
}
.tip.on { display: block; }
.tip .row { display: flex; gap: 8px; align-items: baseline; overflow: hidden; text-overflow: ellipsis; }
.tip .tag { color: #f0a3ff; } .tip .id { color: #ffcb6b; } .tip .cls { color: #82aaff; }
.tip .dim { color: #a0a4ab; } .tip .hint { color: #93c5fd; font: 500 10.5px/1.4 system-ui, sans-serif; margin-top: 2px; }
.tip .warn { color: #fbbf24; }
.marker { border: 1.5px dashed var(--hue); border-radius: 2px; }
.badge {
  position: absolute; left: -1.5px; top: -17px; min-width: 16px; height: 16px; padding: 0 4px;
  background: var(--hue); color: #0b0c0e; border-radius: 3px 3px 3px 0;
  font: 700 10px/16px system-ui, -apple-system, sans-serif; text-align: center;
}
.marker.below .badge { top: auto; bottom: -17px; border-radius: 0 3px 3px 3px; }
.panel { border: 2px solid var(--hue); background: color-mix(in srgb, var(--hue) 16%, transparent); border-radius: 2px; }
.panel .badge { top: -18px; left: -2px; padding: 0 6px; }
.flash { border: 2px solid var(--hue); border-radius: 3px; animation: flash 1100ms cubic-bezier(0.2, 0.7, 0.2, 1) forwards; }
@keyframes flash {
  0% { box-shadow: 0 0 0 0 var(--hue), 0 0 0 100vmax rgba(0, 0, 0, 0.28); opacity: 1; }
  70% { box-shadow: 0 0 0 10px transparent, 0 0 0 100vmax rgba(0, 0, 0, 0.12); opacity: 1; }
  100% { box-shadow: 0 0 0 14px transparent, 0 0 0 100vmax transparent; opacity: 0; }
}
.toast {
  position: fixed; left: 50%; bottom: 18px; transform: translate(-50%, 8px); opacity: 0;
  font: 500 12px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; color: #e7e8ea;
  background: #111214; border: 1px solid #2e3238; border-left: 3px solid var(--hue, ${ACCENT});
  border-radius: 4px; padding: 7px 11px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
  transition: opacity 160ms ease-out, transform 160ms ease-out; max-width: min(80vw, 520px);
}
.toast.on { opacity: 1; transform: translate(-50%, 0); }
.mode {
  position: fixed; top: 10px; left: 50%; transform: translateX(-50%); display: none; align-items: center; gap: 7px;
  font: 600 11px/1 system-ui, -apple-system, "Segoe UI", sans-serif; color: #ffffff;
  background: #1d4ed8; border-radius: 4px; padding: 6px 9px; box-shadow: 0 6px 18px rgba(0, 0, 0, 0.3);
  white-space: nowrap;
}
.mode.on { display: flex; }
.mode kbd { font: 600 10px/1 ui-monospace, monospace; background: rgba(255,255,255,.2); border-radius: 3px; padding: 2px 4px; }
.probe { all: initial !important; display: none !important; }
.cover { pointer-events: auto; cursor: default; }
.frame {
  position: fixed; left: 0; top: 0; width: 360px; height: 260px; margin: 0; padding: 0; border: 0;
  display: none; pointer-events: auto; border-radius: 10px; background: #fafafa; color-scheme: light;
  box-shadow: 0 0 0 1px rgba(24, 24, 27, 0.1), 0 2px 6px rgba(24, 24, 27, 0.06), 0 12px 32px rgba(24, 24, 27, 0.16);
}
.frame.on { display: block; }
.frame.dark {
  background: #18191c; color-scheme: dark;
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.12), 0 12px 36px rgba(0, 0, 0, 0.6);
}
@media (prefers-reduced-motion: reduce) {
  .flash { animation-duration: 1ms; animation-iteration-count: 1; }
  .toast { transition: none; }
}
`

function el(tag, className, parent) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (parent) parent.appendChild(node)
  return node
}

function place(node, x, y, w, h) {
  node.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
  node.style.width = `${Math.max(0, Math.round(w))}px`
  node.style.height = `${Math.max(0, Math.round(h))}px`
}

const px = (v) => Math.max(0, parseFloat(v) || 0)

function sides(cs, prefix, suffix = '') {
  return {
    t: px(cs.getPropertyValue(`${prefix}-top${suffix}`)),
    r: px(cs.getPropertyValue(`${prefix}-right${suffix}`)),
    b: px(cs.getPropertyValue(`${prefix}-bottom${suffix}`)),
    l: px(cs.getPropertyValue(`${prefix}-left${suffix}`)),
  }
}

const borderWidths = (node, s) => {
  node.style.borderWidth = `${s.t}px ${s.r}px ${s.b}px ${s.l}px`
}

export class HighlightManager {
  constructor() {
    this.host = null
    this.root = null
    this.raf = 0
    this.hoverTarget = null
    this.hoverInfo = null
    this.panelTarget = null
    this.markers = new Map()
    this.markerData = []
    this.markersVisible = false
    this.flashes = new Set()
    this.toastTimer = 0
    this.refreshTimer = 0
    this.listening = false
    this.inspecting = false
    this.panelVisible = false
    this.probe = null
    /** frame element -> transparent cover, while inspecting (see setFrameCovers) */
    this.frameCovers = new Map()
    this.frameHandlers = null
    this.ticks = 0
    this.onViewport = () => this.schedule()
    this.onTick = () => {
      // New frames can appear at any time; look for them every couple of seconds.
      if (this.frameHandlers && ++this.ticks % 3 === 0) this.refreshFrameCovers()
      this.schedule()
    }
  }

  get hostElement() {
    return this.host
  }

  ensure() {
    if (!this.host) this.build()
    if (!this.host.isConnected) document.documentElement.appendChild(this.host)
    this.promoteToTopLayer()
  }

  build() {
    const host = document.createElement(HOST_TAG)
    host.setAttribute(OWN_ATTR, 'overlay')
    host.style.cssText = HOST_STYLE
    const root = host.attachShadow({ mode: 'closed' })
    try {
      const sheet = new CSSStyleSheet()
      sheet.replaceSync(CSS_TEXT)
      root.adoptedStyleSheets = [sheet]
    } catch {
      const style = el('style', '', root)
      style.textContent = CSS_TEXT
    }
    this.host = host
    this.root = root

    // Highlights are decoration: the inspector announces selections itself.
    const layer = el('div', '', root)
    layer.setAttribute('aria-hidden', 'true')
    this.layer = layer
    this.markerLayer = el('div', '', layer)
    this.hMargin = el('div', 'box m', layer)
    this.hBorder = el('div', 'box b', layer)
    this.hPadding = el('div', 'box p', layer)
    this.hContent = el('div', 'box c', layer)
    this.hOutline = el('div', 'box outline', layer)
    this.panel = el('div', 'box panel', layer)
    this.panelBadge = el('div', 'badge', this.panel)
    this.tip = el('div', 'tip', layer)
    this.toast = el('div', 'toast', layer)
    this.mode = el('div', 'mode', layer)
    this.mode.append('Inspecting · click to add · drag to select text')
    const kbd = el('kbd', '', this.mode)
    kbd.textContent = 'Esc'
  }

  /** Adds a node (the inspector's frame) above the highlight layer. */
  mount(node) {
    this.ensure()
    this.root.appendChild(node)
  }

  /**
   * The CSS initial value of a property, read from a hidden element that
   * resets everything. Used for properties outside the catalogue.
   */
  initialValue(prop) {
    try {
      this.ensure()
      this.probe ||= el('div', 'probe', this.layer)
      return getComputedStyle(this.probe).getPropertyValue(prop).trim()
    } catch {
      return null
    }
  }

  /** Above open modal dialogs / popovers / fullscreen, which sit in the top layer. */
  promoteToTopLayer() {
    try {
      if (!this.host.showPopover) return
      if (!document.querySelector('dialog[open], :modal, :popover-open:not(stylescope-overlay), :fullscreen')) return
      if (!this.host.hasAttribute('popover')) this.host.setAttribute('popover', 'manual')
      if (this.host.matches(':popover-open')) this.host.hidePopover()
      this.host.showPopover()
    } catch {
      // older Chrome or a page that blocks it: stay below the top layer
    }
  }

  listen(on) {
    if (on === this.listening) return
    this.listening = on
    const method = on ? 'addEventListener' : 'removeEventListener'
    window[method]('scroll', this.onViewport, { capture: true, passive: true })
    window[method]('resize', this.onViewport, { passive: true })
    clearInterval(this.refreshTimer)
    // Catch layout shifts that fire no scroll/resize event.
    if (on) this.refreshTimer = setInterval(this.onTick, 600)
  }

  updateListening() {
    const needed = !!(this.hoverTarget || this.panelTarget || (this.markersVisible && this.markerData.length) || this.flashes.size || this.frameHandlers)
    this.listen(needed)
  }

  /**
   * A frame (iframe, embed, object) takes the pointer's events into its own
   * document, so the page never learns that the pointer is over it and a
   * click would land inside it. While inspecting, each frame on the page
   * gets a transparent cover that reports the pointer instead, which lets the
   * frame element be hovered and picked like any other element and keeps the
   * click away from whatever is embedded.
   * @param {{move: (frame: Element, event: PointerEvent) => void, pick: (frame: Element, event: MouseEvent) => void} | null} handlers
   */
  setFrameCovers(handlers) {
    this.frameHandlers = handlers
    if (handlers) {
      this.ensure()
      this.refreshFrameCovers()
    } else {
      for (const cover of this.frameCovers.values()) cover.remove()
      this.frameCovers.clear()
    }
    this.updateListening()
    this.schedule()
  }

  refreshFrameCovers() {
    if (!this.frameHandlers || !this.layer) return
    const found = new Set(document.querySelectorAll('iframe, frame, embed, object'))
    for (const [frame, cover] of this.frameCovers) {
      if (found.has(frame) && frame.isConnected) continue
      cover.remove()
      this.frameCovers.delete(frame)
    }
    for (const frame of found) {
      if (this.frameCovers.has(frame) || isOwnNode(frame)) continue
      const cover = el('div', 'box cover', this.layer)
      cover.addEventListener('pointermove', (event) => this.frameHandlers?.move(frame, event))
      cover.addEventListener('click', (event) => {
        event.preventDefault()
        if (event.button === 0) this.frameHandlers?.pick(frame, event)
      })
      this.frameCovers.set(frame, cover)
    }
  }

  schedule() {
    if (this.raf) return
    this.raf = requestAnimationFrame(() => {
      this.raf = 0
      this.render()
    })
  }

  setInspecting(on) {
    this.ensure()
    this.inspecting = on
    this.updateMode()
    if (!on) this.clearHover()
  }

  /** The inspector shows inspect mode itself, so the on-page pill is only for when it is not there. */
  setPanelVisible(visible) {
    this.panelVisible = visible
    if (this.host) this.updateMode()
  }

  updateMode() {
    this.mode.classList.toggle('on', !!this.inspecting && !this.panelVisible)
  }

  setHover(target, info = {}) {
    this.ensure()
    this.hoverTarget = target
    this.hoverInfo = info
    this.renderTip()
    this.updateListening()
    this.schedule()
  }

  clearHover() {
    this.hoverTarget = null
    this.hoverInfo = null
    if (!this.host) return
    for (const n of [this.hMargin, this.hBorder, this.hPadding, this.hContent, this.hOutline]) n.classList.remove('on')
    this.tip.classList.remove('on')
    this.updateListening()
  }

  setPanelHighlight(target, hue, label) {
    if (!target) {
      this.panelTarget = null
      if (this.panel) this.panel.classList.remove('on')
      this.updateListening()
      return
    }
    this.ensure()
    this.panelTarget = target
    this.panel.style.setProperty('--hue', hue || ACCENT)
    this.panelBadge.textContent = label || ''
    this.updateListening()
    this.schedule()
  }

  setMarkers(list, visible) {
    this.markerData = list
    this.markersVisible = visible
    if (!this.host && !visible) return
    this.ensure()
    const ids = new Set(list.map((m) => m.id))
    for (const [id, node] of this.markers) {
      if (!ids.has(id) || !visible) {
        node.remove()
        this.markers.delete(id)
      }
    }
    if (visible) {
      for (const m of list) {
        let node = this.markers.get(m.id)
        if (!node) {
          node = el('div', 'box marker', this.markerLayer)
          el('div', 'badge', node)
          this.markers.set(m.id, node)
        }
        node.style.setProperty('--hue', m.hue)
        node.firstChild.textContent = String(m.index)
      }
    }
    this.updateListening()
    this.schedule()
  }

  flash(target, hue) {
    if (!target?.isConnected) return
    this.ensure()
    // In the highlight layer, so the flash and its dimmed surround stay under the inspector.
    const node = el('div', 'box flash on', this.layer)
    node.style.setProperty('--hue', hue || ACCENT)
    const item = { node, target }
    this.flashes.add(item)
    this.updateListening()
    this.positionBox(node, target.getBoundingClientRect(), 3)
    setTimeout(() => {
      node.remove()
      this.flashes.delete(item)
      this.updateListening()
    }, 1150)
  }

  notify(text, hue, duration = 1800) {
    this.ensure()
    this.toast.textContent = text
    this.toast.style.setProperty('--hue', hue || ACCENT)
    this.toast.classList.add('on')
    clearTimeout(this.toastTimer)
    this.toastTimer = setTimeout(() => this.toast.classList.remove('on'), duration)
  }

  positionBox(node, r, pad = 0) {
    place(node, r.left - pad, r.top - pad, r.width + pad * 2, r.height + pad * 2)
  }

  renderTip() {
    const target = this.hoverTarget
    if (!target) return
    const { tag, id, classes } = describe(target)
    const info = this.hoverInfo || {}
    this.tip.replaceChildren()
    const row = el('div', 'row', this.tip)
    const label = el('span', '', row)
    el('span', 'tag', label).textContent = tag
    if (id) el('span', 'id', label).textContent = `#${id}`
    if (classes.length) el('span', 'cls', label).textContent = classes.slice(0, 3).map((c) => `.${c}`).join('') + (classes.length > 3 ? '…' : '')
    this.tipSize = el('span', 'dim', row)
    const hint = el('div', 'hint', this.tip)
    if (info.selectedIndex) {
      hint.textContent = `Selected · #${info.selectedIndex}`
      hint.style.color = info.hue || ''
    } else if (tag === 'iframe') {
      hint.className = 'hint warn'
      hint.textContent = 'Frame content cannot be inspected from this page; click to inspect the <iframe> element'
    } else {
      hint.textContent = info.hint || 'Click to add · ↑↓ parent/child · Esc to stop'
    }
  }

  render() {
    const target = this.hoverTarget
    if (target && target.isConnected) {
      const r = target.getBoundingClientRect()
      const cs = getComputedStyle(target)
      const m = sides(cs, 'margin')
      const b = sides(cs, 'border', '-width')
      const p = sides(cs, 'padding')
      place(this.hMargin, r.left - m.l, r.top - m.t, r.width + m.l + m.r, r.height + m.t + m.b)
      borderWidths(this.hMargin, m)
      place(this.hBorder, r.left, r.top, r.width, r.height)
      borderWidths(this.hBorder, b)
      place(this.hPadding, r.left + b.l, r.top + b.t, r.width - b.l - b.r, r.height - b.t - b.b)
      borderWidths(this.hPadding, p)
      place(this.hContent, r.left + b.l + p.l, r.top + b.t + p.t, r.width - b.l - b.r - p.l - p.r, r.height - b.t - b.b - p.t - p.b)
      place(this.hOutline, r.left, r.top, r.width, r.height)
      for (const n of [this.hMargin, this.hBorder, this.hPadding, this.hContent, this.hOutline]) n.classList.add('on')
      if (this.tipSize) this.tipSize.textContent = `${Math.round(r.width * 10) / 10} × ${Math.round(r.height * 10) / 10}`
      this.tip.classList.add('on')
      const tw = this.tip.offsetWidth
      const th = this.tip.offsetHeight
      let x = Math.min(Math.max(4, r.left), window.innerWidth - tw - 4)
      let y = r.top - m.t - th - 6
      if (y < 4) y = Math.min(r.bottom + m.b + 6, window.innerHeight - th - 4)
      if (y < 4) y = 4
      this.tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
    } else if (target) {
      this.clearHover()
    }

    if (this.panelTarget?.isConnected) {
      this.positionBox(this.panel, this.panelTarget.getBoundingClientRect())
      this.panel.classList.add('on')
    } else if (this.panel) {
      this.panel.classList.remove('on')
    }

    if (this.markersVisible) {
      for (const m of this.markerData) {
        const node = this.markers.get(m.id)
        if (!node) continue
        if (!m.el?.isConnected) {
          node.classList.remove('on')
          continue
        }
        const r = m.el.getBoundingClientRect()
        const visible = r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth && (r.width || r.height)
        node.classList.toggle('on', !!visible)
        if (visible) {
          this.positionBox(node, r)
          node.classList.toggle('below', r.top < 18)
        }
      }
    }

    for (const item of this.flashes) {
      if (item.target.isConnected) this.positionBox(item.node, item.target.getBoundingClientRect(), 3)
    }

    for (const [frame, cover] of this.frameCovers) {
      const r = frame.isConnected ? frame.getBoundingClientRect() : null
      const visible = r && r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth
      cover.classList.toggle('on', !!visible)
      if (visible) this.positionBox(cover, r)
    }
  }

  destroy() {
    this.listen(false)
    cancelAnimationFrame(this.raf)
    clearTimeout(this.toastTimer)
    this.host?.remove()
    this.host = null
    this.root = null
    this.probe = null
    this.markers.clear()
    this.flashes.clear()
    this.frameCovers.clear()
    this.frameHandlers = null
    this.hoverTarget = null
    this.panelTarget = null
  }
}
