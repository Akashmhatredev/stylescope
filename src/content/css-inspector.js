// CSS inspection. getComputedStyle() gives the value; the CSSOM gives the
// source. Readable stylesheets are flattened into a rule index (following
// @media, @supports, @layer, @import and nesting), matched against the
// element, and ordered by the cascade. Anything that cannot be traced to a
// readable rule is labelled honestly instead of guessed.

import { ALL_PROPERTIES, LONGHANDS, RESOLVED, isInherited, isInitialValue } from '../shared/constants/properties.js'
import { compareSpecificity, resolveNested, specificity, splitSelectorList } from './specificity.js'
import { compareDeclarations, overrideReason } from './cascade.js'
import { describe, isOwnStyleSheet, parentOf } from './dom-utils.js'

const ALL_SET = new Set(ALL_PROPERTIES)

// ---------------------------------------------------------------- helpers

const specCache = new Map()
function specOf(selector) {
  let value = specCache.get(selector)
  if (!value) {
    value = specificity(selector)
    if (specCache.size > 20000) specCache.clear()
    specCache.set(selector, value)
  }
  return value
}

/** Highest specificity among the list items that match, or null. */
function matchSpecificity(el, selector, parts) {
  try {
    if (!el.matches(selector)) return null
  } catch {
    return null
  }
  if (parts.length === 1) return specOf(parts[0])
  let best = null
  for (const part of parts) {
    try {
      if (el.matches(part)) {
        const sp = specOf(part)
        if (!best || compareSpecificity(sp, best) > 0) best = sp
      }
    } catch {
      // unsupported selector in the list
    }
  }
  return best || [0, 0, 0]
}

function safeMatchMedia(text) {
  if (!text || text === 'all') return true
  try {
    return window.matchMedia(text).matches
  } catch {
    return true
  }
}

function safeSupports(text) {
  if (!text) return true
  try {
    return CSS.supports(text)
  } catch {
    return true
  }
}

function fileName(href) {
  try {
    const u = new URL(href)
    return decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || u.host)
  } catch {
    return href
  }
}

function sheetLabel(sheet, index) {
  if (sheet.href) return { label: fileName(sheet.href), href: sheet.href }
  const owner = sheet.ownerNode
  if (owner?.localName === 'style') return { label: `<style>${index != null ? ` #${index + 1}` : ''}`, href: null }
  return { label: 'constructed stylesheet', href: null }
}

function collectSheets(root) {
  const list = []
  try {
    for (const sheet of root.styleSheets || []) list.push(sheet)
  } catch {
    // ignore
  }
  try {
    for (const sheet of root.adoptedStyleSheets || []) list.push(sheet)
  } catch {
    // ignore
  }
  return list
}

function signatureOf(root) {
  const sheets = collectSheets(root)
  let sig = `${window.innerWidth}x${window.innerHeight}:${sheets.length}`
  for (const sheet of sheets) {
    let length = -1
    try {
      length = sheet.cssRules.length
    } catch {
      // cross-origin
    }
    sig += `|${length}${sheet.disabled ? 'd' : ''}`
  }
  return sig
}

function ruleKind(rule) {
  const has = (name) => typeof globalThis[name] === 'function' && rule instanceof globalThis[name]
  if (has('CSSStyleRule')) return 'style'
  if (has('CSSNestedDeclarations')) return 'nested-decls'
  if (has('CSSMediaRule')) return 'media'
  if (has('CSSSupportsRule')) return 'supports'
  if (has('CSSContainerRule')) return 'container'
  if (has('CSSLayerBlockRule')) return 'layer-block'
  if (has('CSSLayerStatementRule')) return 'layer-statement'
  if (has('CSSImportRule')) return 'import'
  if (has('CSSScopeRule')) return 'scope'
  if (has('CSSStartingStyleRule')) return 'starting-style'
  // Fallbacks for wrappers without constructors in this world.
  if (rule.selectorText != null && rule.style) return 'style'
  if (rule.style && rule.selectorText == null) return 'nested-decls'
  if (rule.media && rule.cssRules) return 'media'
  return 'other'
}

/**
 * Reads one property from a CSSStyleDeclaration. A shorthand that a rule
 * only partly sets is reported as partial with the longhands it does set.
 */
export function readDeclaration(style, prop) {
  if (!style) return null
  const value = style.getPropertyValue(prop)
  if (value) return { val: value.trim(), imp: style.getPropertyPriority(prop) === 'important', part: false }
  const longs = LONGHANDS[prop]
  if (!longs) return null
  const longhands = {}
  let imp = false
  let any = false
  for (const l of longs) {
    const v = style.getPropertyValue(l)
    if (v) {
      longhands[l] = v.trim()
      any = true
      if (style.getPropertyPriority(l) === 'important') imp = true
    }
  }
  if (!any) return null
  return {
    val: Object.entries(longhands)
      .map(([k, v]) => `${k}: ${v}`)
      .join('; '),
    imp,
    part: true,
    longhands,
  }
}

const isInheritKeyword = (decl, prop) => decl && (decl.val === 'inherit' || (decl.val === 'unset' && isInherited(prop)))

/** The serialisable form of a declaration, as the UI shows it. */
function publicDecl(d) {
  const out = { sel: d.sel, val: d.val, sheet: d.sheet }
  if (d.imp) out.imp = true
  if (d.href) out.href = d.href
  if (d.media) out.media = d.media
  if (d.layer != null) out.layer = d.layer
  if (d.spec) out.spec = d.spec
  if (d.inline) out.inline = true
  if (d.cond) out.cond = true
  if (d.part) {
    out.part = true
    out.longhands = d.longhands
  }
  if (d.mod) out.mod = true
  return out
}

// ------------------------------------------------------------- rule index

class RuleIndex {
  constructor(root, signature) {
    this.root = root
    this.signature = signature
    this.records = []
    this.byName = new Map()
    this.children = new Map([['', []]])
    this.layerRank = new Map()
    this.unreadable = []
    this.sheetCount = 0
    this.order = 0
    this.anonymous = 0
    this.build()
  }

  build() {
    collectSheets(this.root).forEach((sheet, i) => this.addSheet(sheet, sheetLabel(sheet, i), null, []))
    let rank = 0
    const visit = (key) => {
      for (const child of this.children.get(key) || []) {
        visit(child)
        this.layerRank.set(child, rank++)
      }
    }
    visit('')
  }

  registerLayer(parent, name) {
    const segments = name === '' ? [`<anonymous ${++this.anonymous}>`] : name.split('.')
    let key = parent || ''
    for (const seg of segments) {
      const next = key ? `${key}.${seg}` : seg
      if (!this.children.has(next)) {
        this.children.set(next, [])
        this.children.get(key).push(next)
      }
      key = next
    }
    return key
  }

  addSheet(sheet, label, layer, conds) {
    if (!sheet || sheet.disabled || isOwnStyleSheet(sheet)) return
    this.sheetCount++
    const media = sheet.media?.mediaText
    if (media && !safeMatchMedia(media)) return
    let rules
    try {
      rules = sheet.cssRules
    } catch {
      rules = null
    }
    if (!rules) {
      this.unreadable.push(sheet.href || label.label)
      return
    }
    this.walk(rules, { sheet: label, layer, conds, parent: null, cond: false })
  }

  walk(rules, ctx) {
    for (const rule of rules) {
      switch (ruleKind(rule)) {
        case 'style': {
          const resolved = ctx.parent ? resolveNested(rule.selectorText, ctx.parent) : rule.selectorText
          this.addRecord(resolved, rule.style, ctx)
          if (rule.cssRules?.length) this.walk(rule.cssRules, { ...ctx, parent: resolved })
          break
        }
        case 'nested-decls':
          if (ctx.parent) this.addRecord(ctx.parent, rule.style, ctx)
          break
        case 'media':
          if (safeMatchMedia(rule.media.mediaText)) {
            this.walk(rule.cssRules, { ...ctx, conds: [...ctx.conds, `@media ${rule.media.mediaText}`] })
          }
          break
        case 'supports':
          if (safeSupports(rule.conditionText)) {
            this.walk(rule.cssRules, { ...ctx, conds: [...ctx.conds, `@supports ${rule.conditionText}`] })
          }
          break
        case 'container':
          this.walk(rule.cssRules, { ...ctx, cond: true, conds: [...ctx.conds, `@container ${rule.conditionText}`] })
          break
        case 'scope': {
          const start = rule.start || null
          this.walk(rule.cssRules, {
            ...ctx,
            cond: true,
            parent: start ? (ctx.parent ? resolveNested(start, ctx.parent) : start) : ctx.parent,
            conds: [...ctx.conds, `@scope${start ? ` (${start})` : ''}`],
          })
          break
        }
        case 'layer-block': {
          const layer = this.registerLayer(ctx.layer, rule.name || '')
          this.walk(rule.cssRules, { ...ctx, layer })
          break
        }
        case 'layer-statement':
          for (const name of rule.nameList || []) this.registerLayer(ctx.layer, name)
          break
        case 'import': {
          const media = rule.media?.mediaText
          if (media && !safeMatchMedia(media)) break
          if (rule.supportsText && !safeSupports(rule.supportsText)) break
          const layer = rule.layerName != null ? this.registerLayer(ctx.layer, rule.layerName) : ctx.layer
          if (rule.styleSheet) this.addSheet(rule.styleSheet, sheetLabel(rule.styleSheet), layer, ctx.conds)
          break
        }
        default:
          break // @font-face, @keyframes, @starting-style, @property, ...
      }
    }
  }

  addRecord(selector, style, ctx) {
    const record = {
      selector,
      parts: splitSelectorList(selector),
      style,
      layer: ctx.layer,
      conds: ctx.conds,
      cond: ctx.cond,
      sheet: ctx.sheet,
      order: this.order++,
    }
    this.records.push(record)
    for (let i = 0; i < style.length; i++) {
      const name = style[i]
      let list = this.byName.get(name)
      if (!list) this.byName.set(name, (list = []))
      list.push(record)
    }
  }

  candidates(prop) {
    const set = new Set()
    for (const name of [prop, ...(LONGHANDS[prop] || [])]) {
      for (const record of this.byName.get(name) || []) set.add(record)
    }
    return set
  }
}

function makeDecl(record, spec, read) {
  return {
    sel: record.selector,
    val: read.val,
    imp: read.imp,
    part: read.part,
    longhands: read.longhands,
    sheet: record.sheet.label,
    href: record.sheet.href,
    media: record.conds.length ? record.conds.join(' ') : undefined,
    layer: record.layer ?? undefined,
    spec,
    cond: record.cond || undefined,
    order: record.order,
  }
}

function inlineDecl(read) {
  return { ...read, sel: 'element.style', sheet: 'style attribute', inline: true, spec: [0, 0, 0], order: Infinity }
}

/** Per-emit cache so ancestors shared by several selections are read once. */
export function createPass() {
  const computed = new Map()
  return {
    indexes: new Map(),
    top: new Map(),
    cs(el) {
      let value = computed.get(el)
      if (!value) {
        value = getComputedStyle(el)
        computed.set(el, value)
      }
      return value
    },
  }
}

// -------------------------------------------------------------- inspector

export class CssInspector {
  /**
   * @param {object} hooks
   * @param {(el: Element, prop: string) => object|null} hooks.inlineFor  page's own inline declaration (without StyleScope's)
   * @param {(el: Element, prop: string) => string|null} hooks.overrideFor StyleScope override on any selected element
   * @param {(prop: string) => string|null} [hooks.initialFor] CSS initial value of a property outside the catalogue
   */
  constructor({ inlineFor, overrideFor, initialFor }) {
    this.inlineFor = inlineFor
    this.overrideFor = overrideFor
    this.initialFor = initialFor
    this.indexes = new WeakMap()
  }

  invalidate() {
    this.indexes = new WeakMap()
  }

  indexFor(root, pass) {
    if (pass?.indexes.has(root)) return pass.indexes.get(root)
    const signature = signatureOf(root)
    let index = this.indexes.get(root)
    if (!index || index.signature !== signature) {
      index = new RuleIndex(root, signature)
      this.indexes.set(root, index)
    }
    pass?.indexes.set(root, index)
    return index
  }

  summary(root = document, pass) {
    const index = this.indexFor(root, pass)
    const origins = [...new Set(index.unreadable.map((h) => {
      try {
        return new URL(h).origin
      } catch {
        return h
      }
    }))]
    return { total: index.sheetCount, unreadable: index.unreadable.length, origins, rules: index.records.length }
  }

  analyze(el, pass) {
    const index = this.indexFor(el.getRootNode(), pass)
    const matched = []
    for (const record of index.records) {
      const spec = matchSpecificity(el, record.selector, record.parts)
      if (spec) matched.push({ record, spec })
    }
    return { index, matched, ruleDecls: new Map() }
  }

  /** All declarations of `prop` that apply to the element, winner first. */
  declarations(el, analysis, prop) {
    let ruleDecls = analysis.ruleDecls.get(prop)
    if (!ruleDecls) {
      ruleDecls = []
      for (const { record, spec } of analysis.matched) {
        const read = readDeclaration(record.style, prop)
        if (read) ruleDecls.push(makeDecl(record, spec, read))
      }
      analysis.ruleDecls.set(prop, ruleDecls)
    }
    const inline = this.inlineFor(el, prop)
    const list = inline ? [...ruleDecls, inlineDecl(inline)] : [...ruleDecls]
    list.sort((x, y) => compareDeclarations(x, y, analysis.index.layerRank))
    return list
  }

  /** Winning declaration of `prop` on an ancestor (StyleScope edits included). */
  topDeclaration(node, prop, pass) {
    let cache = pass.top.get(node)
    if (!cache) pass.top.set(node, (cache = new Map()))
    if (cache.has(prop)) return cache.get(prop)

    let winner = null
    const override = this.overrideFor(node, prop)
    if (override != null) {
      winner = { sel: 'StyleScope edit', val: override, sheet: 'StyleScope', mod: true }
    } else {
      const index = this.indexFor(node.getRootNode(), pass)
      const decls = []
      for (const record of index.candidates(prop)) {
        const spec = matchSpecificity(node, record.selector, record.parts)
        if (!spec) continue
        const read = readDeclaration(record.style, prop)
        if (read) decls.push(makeDecl(record, spec, read))
      }
      const inline = this.inlineFor(node, prop)
      if (inline) decls.push(inlineDecl(inline))
      decls.sort((x, y) => compareDeclarations(x, y, index.layerRank))
      winner = decls[0] || null
    }
    cache.set(prop, winner)
    return winner
  }

  /** Walks up the flattened tree to the ancestor an inherited value comes from. */
  inheritanceSource(parent, prop, pass) {
    let node = parent
    let depth = 1
    while (node && depth < 80) {
      const winner = this.topDeclaration(node, prop, pass)
      if (winner && !isInheritKeyword(winner, prop)) {
        return { depth, label: describe(node).label, kind: winner.mod ? 'modified' : 'declared', decl: publicDecl(winner) }
      }
      const grand = parentOf(node)
      if (!grand) return { depth, label: describe(node).label, kind: 'default' }
      if (!winner && pass.cs(node).getPropertyValue(prop).trim() !== pass.cs(grand).getPropertyValue(prop).trim()) {
        return { depth, label: describe(node).label, kind: 'ua' }
      }
      node = grand
      depth++
    }
    return null
  }

  limitsFor(el, index) {
    const limits = []
    if (index.unreadable.length) {
      const hosts = [...new Set(index.unreadable.map((h) => {
        try {
          return new URL(h).host
        } catch {
          return h
        }
      }))]
      limits.push(
        `${index.unreadable.length} stylesheet${index.unreadable.length > 1 ? 's' : ''} could not be read (cross-origin: ${hosts.slice(0, 3).join(', ')}${hosts.length > 3 ? ', …' : ''}).`,
      )
    }
    const root = el.getRootNode()
    if (root.nodeType === 11) limits.push("Inside a shadow root: only that shadow tree's stylesheets are analysed; ::part() rules from outside are not.")
    if (el.shadowRoot) limits.push(':host rules inside this element\'s shadow root are not analysed.')
    return limits
  }

  /**
   * Inspects one selection: computed value plus status and sources for every
   * catalogue property, every property StyleScope overrides on it and every
   * extra property the user asked to see.
   */
  inspect(sel, pass) {
    const el = sel.el
    const index = this.indexFor(el.getRootNode(), pass)
    if (!sel.analysis || sel.analysis.index !== index || sel.analysisStale) {
      sel.analysis = this.analyze(el, pass)
      sel.analysisStale = false
    }
    const analysis = sel.analysis
    const cs = pass.cs(el)
    const parent = parentOf(el)
    const pcs = parent ? pass.cs(parent) : null
    const limits = this.limitsFor(el, index)
    const uncertain = limits.length > 0
    const layerRank = index.layerRank

    const keys = [...ALL_PROPERTIES]
    for (const prop of sel.overrides.keys()) if (!ALL_SET.has(prop)) keys.push(prop)
    for (const prop of sel.watch || []) if (!ALL_SET.has(prop) && !sel.overrides.has(prop)) keys.push(prop)

    const props = {}
    for (const prop of keys) {
      const value = cs.getPropertyValue(prop).trim()
      const decls = this.declarations(el, analysis, prop)
      const info = { v: value }
      if (!value && LONGHANDS[prop]) info.mixed = true
      const winner = decls[0]

      if (sel.overrides.has(prop)) {
        info.s = 'modified'
        if (winner) {
          info.src = publicDecl(winner)
          info.ov = decls.map((d) => ({ ...publicDecl(d), why: 'Overridden by your StyleScope edit' }))
        }
      } else if (winner && !isInheritKeyword(winner, prop)) {
        info.s = winner.inline ? 'inline' : 'declared'
        info.src = publicDecl(winner)
        if (winner.part) info.part = true
        if (decls.length > 1) info.ov = decls.slice(1).map((d) => ({ ...publicDecl(d), why: overrideReason(winner, d, layerRank) }))
      } else if (isInherited(prop) || isInheritKeyword(winner, prop)) {
        if (winner) {
          info.src = publicDecl(winner)
          if (decls.length > 1) info.ov = decls.slice(1).map((d) => ({ ...publicDecl(d), why: overrideReason(winner, d, layerRank) }))
        }
        if (!parent) {
          info.s = uncertain ? 'unknown' : 'ua'
        } else if (winner || value === pcs.getPropertyValue(prop).trim()) {
          info.s = 'inherited'
          const source = this.inheritanceSource(parent, prop, pass)
          if (source) info.inh = source
        } else {
          info.s = uncertain ? 'unknown' : 'ua'
        }
      } else if (RESOLVED.has(prop)) {
        info.s = uncertain ? 'unknown' : 'computed'
      } else if (isInitialValue(prop, value, cs) || (!ALL_SET.has(prop) && this.initialFor && value === this.initialFor(prop))) {
        info.s = 'initial'
      } else {
        info.s = uncertain ? 'unknown' : 'ua'
      }
      props[prop] = info
    }
    return { props, limits }
  }
}
