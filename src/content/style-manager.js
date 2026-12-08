// Live CSS overrides. Edits are written into one extension-owned <style>
// element per tree (document or shadow root), never into the page's own
// stylesheets. Each edited element is tagged with data-stylescope-id and
// targeted with a high-specificity !important rule. If the page has an
// inline !important for the same property (the one thing a stylesheet rule
// cannot beat), the inline value is backed up and overridden, then restored.

import { LONGHANDS } from '../shared/constants/properties.js'
import { ID_ATTR, OWN_ATTR, markOwnStyleSheet } from './dom-utils.js'

// :not(#x) adds id-level specificity without matching anything real.
const BOOST = ':not(#stylescope-x):not(#stylescope-x):not(#stylescope-x)'
export const ruleSelector = (id) => `[${ID_ATTR}="${id}"]${BOOST}`

const rootOf = (el) => {
  const root = el.getRootNode?.()
  return root && root.nodeType === 11 ? root : document
}
const containerFor = (root) => (root === document ? document.documentElement : root)

function inlineImportant(style, prop) {
  if (style.getPropertyPriority(prop) === 'important') return true
  return (LONGHANDS[prop] || []).some((l) => style.getPropertyPriority(l) === 'important')
}

function snapshotInline(style, prop) {
  const props = [prop, ...(LONGHANDS[prop] || [])]
  const saved = []
  for (const p of props) {
    const value = style.getPropertyValue(p)
    if (value) saved.push([p, value, style.getPropertyPriority(p)])
  }
  return saved
}

export class StyleManager {
  constructor() {
    /** id -> { id, el, root, overrides } */
    this.entries = new Map()
    /** root -> { style, sheet } */
    this.targets = new Map()
    /** id -> Map(prop -> saved inline declarations) */
    this.inlineBackups = new Map()
  }

  /** Applies a selection's current overrides (or removes them all). */
  sync(sel) {
    const el = sel.el
    if (!el) return
    const root = rootOf(el)
    const previous = this.entries.get(sel.id)
    if (previous && previous.el !== el) this.detachEntry(previous)

    if (!sel.overrides.size) {
      this.entries.delete(sel.id)
      this.restoreInline(sel.id, el, null)
      if (el.getAttribute(ID_ATTR) === sel.id) el.removeAttribute(ID_ATTR)
      this.render(root)
      return
    }
    this.entries.set(sel.id, { id: sel.id, el, root, overrides: sel.overrides })
    if (el.getAttribute(ID_ATTR) !== sel.id) el.setAttribute(ID_ATTR, sel.id)
    this.syncInline(sel)
    this.render(root)
  }

  /** Re-applies after the page touched the element (attribute or inline style). */
  verify(sel) {
    if (!sel.el || !sel.overrides.size) return
    const el = sel.el
    let broken = el.getAttribute(ID_ATTR) !== sel.id
    const backups = this.inlineBackups.get(sel.id)
    if (backups) {
      for (const prop of backups.keys()) {
        const value = sel.overrides.get(prop)
        if (value != null && (el.style.getPropertyValue(prop) !== value || el.style.getPropertyPriority(prop) !== 'important')) broken = true
      }
    }
    for (const prop of sel.overrides.keys()) {
      if (!backups?.has(prop) && inlineImportant(el.style, prop)) broken = true
    }
    const target = this.targets.get(rootOf(el))
    if (target?.style && !target.style.isConnected) broken = true
    if (broken) this.sync(sel)
  }

  /** Removes a selection's overrides from the page but keeps its data. */
  drop(sel) {
    const entry = this.entries.get(sel.id)
    if (entry) this.detachEntry(entry)
  }

  detachEntry(entry) {
    this.entries.delete(entry.id)
    this.restoreInline(entry.id, entry.el, null)
    if (entry.el?.getAttribute?.(ID_ATTR) === entry.id) entry.el.removeAttribute(ID_ATTR)
    this.render(entry.root)
  }

  syncInline(sel) {
    const el = sel.el
    if (this.inlineBackups.has(sel.id)) this.restoreInline(sel.id, el, sel.overrides)
    let backups = this.inlineBackups.get(sel.id)
    for (const [prop, value] of sel.overrides) {
      const saved = backups?.get(prop)
      if (!saved && !inlineImportant(el.style, prop)) continue
      if (!backups) this.inlineBackups.set(sel.id, (backups = new Map()))
      if (!saved) backups.set(prop, snapshotInline(el.style, prop))
      el.style.setProperty(prop, value, 'important')
    }
  }

  /** Restores backed-up inline declarations no longer overridden (all when keep is null). */
  restoreInline(id, el, keep) {
    const backups = this.inlineBackups.get(id)
    if (!backups || !el) return
    for (const [prop, saved] of [...backups]) {
      if (keep && keep.has(prop)) continue
      el.style.removeProperty(prop)
      for (const [p, value, priority] of saved) el.style.setProperty(p, value, priority)
      backups.delete(prop)
    }
    if (!backups.size) this.inlineBackups.delete(id)
  }

  ownsInline(id, prop) {
    return !!this.inlineBackups.get(id)?.has(prop)
  }

  /** The page's own inline declaration for a property, ignoring StyleScope's. */
  pageInline(id, el, prop) {
    const saved = id ? this.inlineBackups.get(id)?.get(prop) : null
    if (saved) {
      const own = saved.find(([p]) => p === prop)
      if (own) return { val: own[1], imp: own[2] === 'important', part: false }
      if (saved.length) {
        const longhands = Object.fromEntries(saved.map(([p, v]) => [p, v]))
        return {
          val: saved.map(([p, v]) => `${p}: ${v}`).join('; '),
          imp: saved.some(([, , pr]) => pr === 'important'),
          part: true,
          longhands,
        }
      }
      return null
    }
    return null
  }

  render(root) {
    const blocks = []
    for (const entry of this.entries.values()) {
      if (entry.root !== root || !entry.overrides.size) continue
      const lines = [...entry.overrides].map(([p, v]) => `  ${p}: ${v} !important;`)
      blocks.push(`${ruleSelector(entry.id)} {\n${lines.join('\n')}\n}`)
    }
    let target = this.targets.get(root)
    if (!blocks.length) {
      if (target) {
        target.style?.remove()
        if (target.sheet) this.unadopt(root, target.sheet)
        this.targets.delete(root)
      }
      return
    }
    const text = `/* StyleScope live overrides (extension-managed; the page's stylesheets are untouched) */\n${blocks.join('\n')}`
    if (!target) {
      target = { style: null, sheet: null }
      this.targets.set(root, target)
    }
    if (target.sheet) {
      target.sheet.replaceSync(text)
      return
    }
    if (!target.style) {
      target.style = document.createElement('style')
      target.style.setAttribute(OWN_ATTR, 'overrides')
    }
    if (target.style.textContent !== text) target.style.textContent = text
    const container = containerFor(root)
    if (target.style.parentNode !== container) container.appendChild(target.style)
    // A strict style-src CSP can block <style> elements; fall back to a
    // constructed stylesheet, which CSP does not govern.
    if (!target.style.sheet) this.adoptFallback(root, target, text)
  }

  adoptFallback(root, target, text) {
    try {
      const sheet = new CSSStyleSheet()
      sheet.replaceSync(text)
      markOwnStyleSheet(sheet)
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet]
      target.style.remove()
      target.style = null
      target.sheet = sheet
    } catch {
      // keep the <style> element; nothing else to try
    }
  }

  unadopt(root, sheet) {
    try {
      root.adoptedStyleSheets = root.adoptedStyleSheets.filter((s) => s !== sheet)
    } catch {
      // ignore
    }
  }

  destroy() {
    for (const entry of [...this.entries.values()]) {
      this.restoreInline(entry.id, entry.el, null)
      if (entry.el?.getAttribute?.(ID_ATTR) === entry.id) entry.el.removeAttribute(ID_ATTR)
    }
    for (const [root, target] of this.targets) {
      target.style?.remove()
      if (target.sheet) this.unadopt(root, target.sheet)
    }
    this.entries.clear()
    this.targets.clear()
    this.inlineBackups.clear()
  }
}
