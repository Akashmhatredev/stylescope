// Copy and export formats. All functions are pure and work on the snapshot
// the content script publishes, so they also work for detached selections.

import { CATEGORIES, ALL_PROPERTIES, LONGHANDS } from '../constants/properties.js'
import { formatColorsIn } from './color.js'

export const CSS_MODES = {
  modified: 'Modified properties',
  declared: 'Declaration block (authored + modified)',
  computed: 'All computed properties',
}

export function propertyLine(prop, value) {
  return `${prop}: ${value};`
}

export function block(selector, entries, { comment } = {}) {
  const lines = entries.map(([prop, value]) => `  ${propertyLine(prop, value)}`)
  const head = comment ? `/* ${comment} */\n` : ''
  if (!lines.length) return `${head}${selector} {\n  /* no properties */\n}`
  return `${head}${selector} {\n${lines.join('\n')}\n}`
}

export function selectorFor(sel) {
  return sel.selector || sel.label || sel.tag || '*'
}

export function modifiedEntries(sel) {
  return Object.entries(sel.overrides || {})
}

export function computedEntries(sel, { colorFormat = 'hex', hidden = [] } = {}) {
  const entries = []
  const props = sel.props || {}
  for (const category of CATEGORIES) {
    if (hidden.includes(category.id)) continue
    for (const prop of category.props) {
      const info = props[prop]
      const value = sel.overrides?.[prop] ?? info?.v
      if (value) entries.push([prop, formatColorsIn(value, colorFormat)])
    }
  }
  for (const [prop, value] of Object.entries(sel.overrides || {})) {
    if (!ALL_PROPERTIES.includes(prop)) entries.push([prop, value])
  }
  return entries
}

/**
 * The element's authored CSS: winning author declarations (rules + inline
 * style) with StyleScope edits on top. Partial shorthands export the
 * longhands that were actually declared.
 */
export function declaredEntries(sel, { colorFormat = 'hex' } = {}) {
  const out = new Map()
  const props = sel.props || {}
  // The CSSOM hands colours back as rgb(); write them the way the user chose to see them.
  const authored = (value) => formatColorsIn(value, colorFormat)
  for (const prop of ALL_PROPERTIES) {
    const info = props[prop]
    if (!info) continue
    if (sel.overrides?.[prop] != null) {
      out.set(prop, sel.overrides[prop])
      for (const l of LONGHANDS[prop] || []) out.delete(l)
      continue
    }
    if ((info.s === 'declared' || info.s === 'inline') && info.src) {
      if (info.src.part && info.src.longhands) {
        for (const [l, v] of Object.entries(info.src.longhands)) if (!out.has(prop)) out.set(l, authored(v))
      } else {
        out.set(prop, authored(info.src.val))
        for (const l of LONGHANDS[prop] || []) out.delete(l)
      }
    }
  }
  for (const [prop, value] of Object.entries(sel.overrides || {})) out.set(prop, value)
  return [...out.entries()]
}

export function entriesFor(sel, mode, opts) {
  if (mode === 'computed') return computedEntries(sel, opts)
  if (mode === 'declared') return declaredEntries(sel, opts)
  return modifiedEntries(sel)
}

export function elementCss(sel, mode = 'modified', opts = {}) {
  const comment = opts.comment ? describe(sel) : undefined
  return block(selectorFor(sel), entriesFor(sel, mode, opts), { comment })
}

function describe(sel) {
  const parts = [`#${sel.index} ${sel.label}`]
  if (sel.hostChain?.length) parts.push(`inside shadow root of ${sel.hostChain.join(' > ')}`)
  if (sel.detached) parts.push('detached')
  return parts.join(' · ')
}

export function exportCss(snapshot, mode = 'modified', opts = {}) {
  const selections = (snapshot?.selections || []).filter((s) => mode !== 'modified' || Object.keys(s.overrides || {}).length)
  const header = `/* StyleScope export: ${CSS_MODES[mode] || mode}\n * ${snapshot?.url || ''}\n * ${new Date(opts.now ?? Date.now()).toISOString()} */`
  if (!selections.length) return `${header}\n\n/* No ${mode === 'modified' ? 'modified ' : ''}elements */\n`
  return `${header}\n\n${selections.map((s) => elementCss(s, mode, { ...opts, comment: true })).join('\n\n')}\n`
}

export function exportJson(snapshot, opts = {}) {
  return {
    tool: 'StyleScope',
    version: opts.version || '1.0.0',
    exportedAt: new Date(opts.now ?? Date.now()).toISOString(),
    page: { url: snapshot?.url || '', title: snapshot?.title || '' },
    stylesheets: snapshot?.sheets || null,
    elements: (snapshot?.selections || []).map((s) => ({
      index: s.index,
      id: s.id,
      label: s.label,
      selector: s.selector,
      shadowHosts: s.hostChain || [],
      tag: s.tag,
      elementId: s.elId || null,
      classes: s.classes || [],
      text: s.text,
      textSelection: s.textSelection || null,
      rect: s.rect,
      detached: !!s.detached,
      modified: s.overrides || {},
      original: s.original || {},
      history: s.history || { undo: [], redo: [] },
      properties: Object.fromEntries(
        Object.entries(s.props || {}).map(([prop, info]) => [
          prop,
          {
            computed: info.v,
            status: info.s,
            ...(info.src ? { source: info.src } : {}),
            ...(info.ov?.length ? { overridden: info.ov } : {}),
            ...(info.inh ? { inheritedFrom: info.inh } : {}),
          },
        ]),
      ),
      limits: s.limits || [],
    })),
  }
}

export function fileStamp(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 19).replace(/[:T]/g, '-')
}
