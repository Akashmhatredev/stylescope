// The selection registry. Every selected element gets a stable id and a
// running number; selections are only ever added, removed by the user or
// marked detached, never replaced by a newer selection.

import { hueFor } from '../shared/constants/hues.js'
import { History } from './history.js'
import { ancestorsOf, describe, elementKind, hostChain, isInShadow, textPreview, uniqueSelector } from './dom-utils.js'

export class SelectionManager {
  constructor() {
    this.items = new Map()
    this.byElement = new WeakMap()
    this.counter = 0
  }

  get size() {
    return this.items.size
  }

  list() {
    return [...this.items.values()]
  }

  attached() {
    return this.list().filter((s) => s.el && !s.detached)
  }

  get(id) {
    return this.items.get(id) || null
  }

  findByElement(el) {
    if (!el) return null
    const id = this.byElement.get(el)
    return id ? this.items.get(id) || null : null
  }

  blank(index, id) {
    return {
      id,
      index,
      hue: hueFor(index),
      el: null,
      addedAt: Date.now(),
      textSelection: null,
      overrides: new Map(),
      original: new Map(),
      /** Properties outside the catalogue the user asked to see. */
      watch: new Set(),
      history: new History(),
      detached: false,
      reattached: false,
      previousPage: false,
      rev: 1,
      dirty: true,
      analysis: null,
      analysisStale: true,
      props: null,
      propsJson: '',
      rectJson: '',
      limits: [],
      rect: null,
      meta: null,
    }
  }

  create(el, { textSelection = null } = {}) {
    const index = ++this.counter
    const sel = this.blank(index, `ss-${index}`)
    sel.el = el
    sel.textSelection = textSelection
    this.refreshMeta(sel)
    this.items.set(sel.id, sel)
    this.byElement.set(el, sel.id)
    return sel
  }

  /** Rebuilds a selection from a stored snapshot (after a reload). */
  restore(data, el, { previousPage = false } = {}) {
    const sel = this.blank(data.index, data.id)
    sel.addedAt = data.addedAt || Date.now()
    sel.textSelection = data.textSelection || null
    sel.overrides = new Map(Object.entries(data.overrides || {}))
    sel.original = new Map(Object.entries(data.original || {}))
    sel.watch = new Set(data.watch || [])
    sel.history.load(data.history)
    sel.props = data.props || null
    sel.propsJson = sel.props ? JSON.stringify(sel.props) : ''
    sel.limits = data.limits || []
    sel.rect = data.rect || null
    sel.previousPage = previousPage
    sel.meta = {
      tag: data.tag,
      kind: data.kind || 'container',
      id: data.elId || '',
      classes: data.classes || [],
      label: data.label,
      selector: data.selector,
      hostChain: data.hostChain || [],
      text: data.text || '',
      childCount: data.childCount || 0,
      inShadow: !!data.hostChain?.length,
      ancestors: data.ancestors || [],
    }
    if (el) {
      sel.el = el
      this.byElement.set(el, sel.id)
      this.refreshMeta(sel)
    } else {
      sel.detached = true
    }
    this.items.set(sel.id, sel)
    this.counter = Math.max(this.counter, data.index)
    return sel
  }

  refreshMeta(sel) {
    const el = sel.el
    if (!el) return
    const d = describe(el)
    sel.meta = {
      tag: d.tag,
      kind: elementKind(el),
      id: d.id,
      classes: d.classes,
      label: d.label,
      selector: uniqueSelector(el),
      hostChain: hostChain(el),
      text: textPreview(el),
      childCount: el.childElementCount || 0,
      inShadow: isInShadow(el),
      ancestors: ancestorsOf(el),
    }
  }

  attach(sel, el) {
    if (sel.el && this.byElement.get(sel.el) === sel.id) this.byElement.delete(sel.el)
    sel.el = el
    sel.detached = false
    sel.previousPage = false
    sel.analysis = null
    sel.analysisStale = true
    sel.dirty = true
    this.byElement.set(el, sel.id)
    this.refreshMeta(sel)
  }

  remove(id) {
    const sel = this.items.get(id)
    if (!sel) return null
    this.items.delete(id)
    if (sel.el && this.byElement.get(sel.el) === id) this.byElement.delete(sel.el)
    return sel
  }
}
