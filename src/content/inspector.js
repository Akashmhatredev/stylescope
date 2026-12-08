// The content-script controller: one per tab (top frame). It owns the live
// element references, the overrides and the edit history, applies commands
// from the inspector and the popup, and publishes a snapshot of everything
// after each change. The background stores that snapshot in
// chrome.storage.session, which is what every extension page renders from,
// including the floating inspector this script shows over the page.

import { BACKGROUND_TARGET, CONTENT_TARGET, MAX_SELECTIONS, MAX_WATCHED, MSG, STATE_VERSION, UI_PORT } from '../shared/constants/messages.js'
import { PROPERTY_NAME_RE } from '../shared/constants/properties.js'
import { DEFAULT_SETTINGS, SETTINGS_KEY } from '../shared/constants/settings.js'
import { validateDeclaration } from '../shared/utils/css-value.js'
import { samePage } from '../shared/utils/url.js'
import { CssInspector, createPass, readDeclaration } from './css-inspector.js'
import { ancestorAt, elementsFromRange, isOwnNode, pageRect, resolveSelector } from './dom-utils.js'
import { HighlightManager } from './highlight-manager.js'
import { entryId, pickGlobal } from './history.js'
import { PanelFrame } from './panel-frame.js'
import { Picker } from './picker.js'
import { SelectionManager } from './selection-manager.js'
import { StyleManager } from './style-manager.js'

const CHECK_INTERVAL = 500

export function createInspector() {
  const instance = Math.random().toString(36).slice(2)
  const overlay = new HighlightManager()
  const styles = new StyleManager()
  const selections = new SelectionManager()
  const css = new CssInspector({
    inlineFor(el, prop) {
      const sel = selections.findByElement(el)
      if (sel && styles.ownsInline(sel.id, prop)) return styles.pageInline(sel.id, el, prop)
      return el.style ? readDeclaration(el.style, prop) : null
    },
    overrideFor(el, prop) {
      const sel = selections.findByElement(el)
      return sel && !sel.detached ? sel.overrides.get(prop) ?? null : null
    },
    initialFor: (prop) => overlay.initialValue(prop),
  })
  const panel = new PanelFrame({
    overlay,
    onChange() {
      overlay.setPanelVisible(panel.isOpen)
      updateMarkers()
      emitSoon()
    },
    onBlocked() {
      overlay.notify('This page blocks the floating inspector. Click the StyleScope icon and choose “Open in side panel”.', undefined, 9000)
    },
  })
  /** Docked inspectors (side panel, window) connected to this page. */
  const uiPorts = new Set()

  let settings = { ...DEFAULT_SETTINGS }
  let seq = 0
  let emitTimer = 0
  let checkTimer = 0
  let lastCheck = 0
  let observer = null
  const observedRoots = new Set()
  let destroyed = false
  let initialized = false

  const isOwn = (node) => node === overlay.hostElement || isOwnNode(node)

  const picker = new Picker({
    overlay,
    isOwn,
    hoverInfo(el) {
      const sel = selections.findByElement(el)
      return sel && !sel.detached ? { selectedIndex: sel.index, hue: sel.hue } : {}
    },
    onPick: (el) => addElement(el),
    onPickText: (selection) => addTextSelection(selection),
    onPageHover: () => panel.releaseFocus(),
    isSuspended: () => panel.dragging,
    onStop: () => {
      updateMarkers()
      emitSoon()
    },
  })

  // ------------------------------------------------------------ publishing

  function touch(sel) {
    sel.rev++
  }

  function markAllDirty() {
    for (const sel of selections.list()) sel.dirty = true
  }

  function emitSoon() {
    if (emitTimer || destroyed) return
    emitTimer = setTimeout(emitNow, 0)
  }

  function serialize(sel, pass) {
    if (sel.el && !sel.detached && sel.dirty) {
      try {
        const { props, limits } = css.inspect(sel, pass)
        const json = JSON.stringify(props)
        if (json !== sel.propsJson) {
          sel.propsJson = json
          sel.props = props
          touch(sel)
        }
        sel.limits = limits
        const rect = pageRect(sel.el)
        const rectJson = JSON.stringify(rect)
        if (rectJson !== sel.rectJson) {
          sel.rectJson = rectJson
          sel.rect = rect
          touch(sel)
        }
      } catch (error) {
        sel.limits = [`Inspection failed: ${error.message}`]
      }
      sel.dirty = false
    }
    const m = sel.meta || {}
    return {
      id: sel.id,
      index: sel.index,
      hue: sel.hue,
      rev: sel.rev,
      tag: m.tag,
      kind: m.kind || 'container',
      elId: m.id || '',
      classes: m.classes || [],
      label: m.label,
      selector: m.selector,
      hostChain: m.hostChain || [],
      text: m.text || '',
      textSelection: sel.textSelection,
      rect: sel.rect,
      childCount: m.childCount || 0,
      ancestors: m.ancestors || [],
      detached: sel.detached,
      reattached: sel.reattached,
      previousPage: sel.previousPage,
      addedAt: sel.addedAt,
      overrides: Object.fromEntries(sel.overrides),
      original: Object.fromEntries(sel.original),
      watch: [...sel.watch],
      history: sel.history.serialize(),
      props: sel.props,
      limits: sel.limits,
    }
  }

  function emitNow() {
    emitTimer = 0
    if (destroyed) return
    const pass = createPass()
    const snapshot = {
      v: STATE_VERSION,
      instance,
      seq: ++seq,
      url: location.href,
      title: document.title,
      origin: location.origin,
      inspecting: picker.active,
      panel: panel.serialize(),
      updatedAt: Date.now(),
      selections: selections.list().map((s) => serialize(s, pass)),
      sheets: safe(() => css.summary(document, pass), null),
    }
    send({ type: MSG.STATE, snapshot })
  }

  function send(message) {
    try {
      const result = chrome.runtime.sendMessage({ target: BACKGROUND_TARGET, ...message })
      result?.catch?.((error) => handleContextError(error))
    } catch (error) {
      handleContextError(error)
    }
  }

  function handleContextError(error) {
    if (/context invalidated/i.test(String(error?.message))) destroy()
  }

  // ------------------------------------------------------------ selection

  function addElement(el, extra = {}) {
    if (!el || el.nodeType !== 1 || isOwn(el)) return { ok: false, error: 'This element cannot be selected' }
    const existing = selections.findByElement(el)
    if (existing && !existing.detached) {
      overlay.flash(el, existing.hue)
      if (!extra.quiet) overlay.notify(`Already selected · #${existing.index} ${existing.meta?.label || ''}`, existing.hue)
      return { ok: true, duplicate: true, id: existing.id }
    }
    if (selections.size >= MAX_SELECTIONS) {
      overlay.notify(`Selection limit reached (${MAX_SELECTIONS}). Remove some first.`)
      return { ok: false, error: `Selection limit reached (${MAX_SELECTIONS})` }
    }
    const sel = selections.create(el, extra)
    // An open inspector shows the new entry itself; the toast is for when none is visible.
    if (!extra.quiet && !inspectorVisible()) overlay.notify(`Added #${sel.index} · ${sel.meta.label}`, sel.hue)
    panel.avoid(el)
    afterSelectionChange()
    return { ok: true, id: sel.id }
  }

  function addTextSelection(selection) {
    if (!selection || selection.isCollapsed || !selection.rangeCount) return { ok: false, error: 'No text is selected on the page' }
    const found = []
    for (let i = 0; i < selection.rangeCount; i++) found.push(...elementsFromRange(selection.getRangeAt(i)))
    selection.removeAllRanges()
    if (!found.length) return { ok: false, error: 'The selected text is not inside a selectable element' }
    const ids = []
    let added = 0
    for (const { el, text } of found) {
      const result = addElement(el, { textSelection: text, quiet: true })
      if (result.ok) {
        ids.push(result.id)
        if (!result.duplicate) added++
      }
    }
    const last = selections.get(ids[ids.length - 1])
    if (!added || !inspectorVisible()) {
      overlay.notify(
        added ? `Added ${added} text section${added > 1 ? 's' : ''}${found.length > added ? ` (${found.length - added} already selected)` : ''}` : 'Already selected',
        last?.hue,
      )
    }
    return { ok: true, ids, added }
  }

  function afterSelectionChange() {
    startObserving()
    updateMarkers()
    emitSoon()
  }

  /** Whether an inspector that lists the selections is on screen right now. */
  function inspectorVisible() {
    return (panel.isOpen && !panel.state.minimized) || uiPorts.size > 0
  }

  function removeSelection(id) {
    const sel = selections.remove(id)
    if (!sel) return false
    if (sel.el) styles.drop(sel)
    if (overlay.panelTarget === sel.el) overlay.setPanelHighlight(null)
    return true
  }

  function tryResolve(sel) {
    const m = sel.meta
    if (!m?.selector) return null
    const el = resolveSelector(m.selector, m.hostChain)
    if (!el || el.localName !== m.tag) return null
    const owner = selections.findByElement(el)
    if (owner && owner !== sel) return null
    return el
  }

  function restore(snapshot) {
    restoreSelections(snapshot)
    panel.restore(snapshot.panel)
  }

  function restoreSelections(snapshot) {
    if (!snapshot.selections?.length) return
    const same = samePage(snapshot.url, location.href)
    for (const data of snapshot.selections || []) {
      if (selections.get(data.id)) continue
      let el = null
      if (same) {
        el = resolveSelector(data.selector, data.hostChain)
        if (el && (el.localName !== data.tag || selections.findByElement(el))) el = null
      }
      const sel = selections.restore(data, el, { previousPage: !same })
      if (el) {
        sel.reattached = true
        styles.sync(sel)
      }
    }
    afterSelectionChange()
  }

  // ------------------------------------------------------------ editing

  function attachedSel(id) {
    const sel = selections.get(id)
    if (!sel) throw commandError('That selection no longer exists', 'NOT_FOUND')
    if (sel.detached || !sel.el) throw commandError('This element is no longer on the page', 'DETACHED')
    return sel
  }

  function applyMap(sel, map) {
    for (const [prop, value] of Object.entries(map)) {
      if (value == null) {
        sel.overrides.delete(prop)
        sel.original.delete(prop)
      } else {
        if (!sel.overrides.has(prop)) sel.original.set(prop, getComputedStyle(sel.el).getPropertyValue(prop).trim())
        sel.overrides.delete(prop)
        sel.overrides.set(prop, value)
      }
    }
    styles.sync(sel)
  }

  function afterEdit(...touched) {
    for (const sel of touched) touch(sel)
    markAllDirty()
    emitSoon()
  }

  function setStyle({ id, prop, value, commit }) {
    const sel = attachedSel(id)
    const result = validateDeclaration(prop, value)
    if (!result.ok) throw commandError(result.error, 'INVALID')
    const before = sel.overrides.get(prop) ?? null
    if (before === result.value) {
      if (commit) sel.history.seal()
      return { ok: true, unchanged: true }
    }
    sel.history.record({ kind: 'set', prop, label: prop, before: { [prop]: before }, after: { [prop]: result.value } })
    applyMap(sel, { [prop]: result.value })
    if (commit) sel.history.seal()
    afterEdit(sel)
    return { ok: true }
  }

  function resetProp({ id, prop }) {
    const sel = attachedSel(id)
    if (!sel.overrides.has(prop)) return { ok: true, unchanged: true }
    sel.history.record({ kind: 'reset-prop', prop, label: `Reset ${prop}`, before: { [prop]: sel.overrides.get(prop) }, after: { [prop]: null } })
    sel.history.seal()
    applyMap(sel, { [prop]: null })
    afterEdit(sel)
    return { ok: true }
  }

  function resetElement(sel, batch) {
    if (!sel.overrides.size) return false
    const before = Object.fromEntries(sel.overrides)
    const after = Object.fromEntries([...sel.overrides.keys()].map((k) => [k, null]))
    sel.history.record({ kind: batch ? 'reset-all' : 'reset', label: batch ? 'Reset all elements' : 'Reset element', before, after, batch })
    sel.history.seal()
    applyMap(sel, after)
    return true
  }

  function undoRedo(direction, id) {
    const pool = id ? [attachedSel(id)] : selections.attached()
    const targets = id ? pool.filter((s) => (direction === 'undo' ? s.history.peekUndo() : s.history.peekRedo())) : pickGlobal(pool, direction)
    if (!targets.length) return { ok: true, unchanged: true }
    for (const sel of targets) {
      const entry = direction === 'undo' ? sel.history.undo() : sel.history.redo()
      if (entry) applyMap(sel, direction === 'undo' ? entry.before : entry.after)
    }
    afterEdit(...targets)
    const first = targets[0]
    return { ok: true, id: first.id, count: targets.length }
  }

  /**
   * Copies the values of `props` from one selection to another, as one undo
   * step on the receiving element. The value copied is what the source element
   * computes to, which is what the comparison shows.
   */
  function copyStyles({ fromId, toId, props }) {
    const from = attachedSel(fromId)
    const to = attachedSel(toId)
    if (from === to) throw commandError('Pick two different elements', 'INVALID')
    const source = getComputedStyle(from.el)
    const target = getComputedStyle(to.el)
    const before = {}
    const after = {}
    const skipped = []
    for (const prop of Array.isArray(props) ? props.slice(0, 200) : []) {
      const value = source.getPropertyValue(prop).trim()
      const result = value ? validateDeclaration(prop, value) : { ok: false }
      if (!result.ok) {
        skipped.push(prop)
        continue
      }
      const current = to.overrides.get(prop) ?? null
      if (current === result.value) continue
      if (current == null && target.getPropertyValue(prop).trim() === result.value) continue
      before[prop] = current
      after[prop] = result.value
    }
    const changed = Object.keys(after)
    if (!changed.length) return { ok: true, count: 0, skipped }
    to.history.seal()
    to.history.record({
      kind: 'copy',
      prop: changed.length === 1 ? changed[0] : undefined,
      label: `Copy from #${from.index}`,
      from: from.index,
      before,
      after,
    })
    to.history.seal()
    applyMap(to, after)
    afterEdit(to)
    return { ok: true, count: changed.length, skipped }
  }

  /** Adds a property outside the catalogue to what a selection reports. */
  function watchProp({ id, prop }) {
    const sel = attachedSel(id)
    const raw = String(prop || '').trim()
    const name = raw.startsWith('--') ? raw : raw.toLowerCase()
    if (!PROPERTY_NAME_RE.test(name)) throw commandError(`"${raw}" is not a CSS property name`, 'INVALID')
    if (!name.startsWith('--') && !globalThis.CSS?.supports?.(name, 'initial')) {
      throw commandError(`This browser does not have a "${name}" property`, 'INVALID')
    }
    if (!sel.watch.has(name)) {
      if (sel.watch.size >= MAX_WATCHED) throw commandError(`An element can show ${MAX_WATCHED} extra properties at most`, 'LIMIT')
      sel.watch.add(name)
      sel.dirty = true
      touch(sel)
      emitSoon()
    }
    return { ok: true, prop: name }
  }

  // ------------------------------------------------------------ page watching

  function observeRoot(root) {
    if (!observer || observedRoots.has(root)) return
    observedRoots.add(root)
    observer.observe(root === document ? document.documentElement : root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class', 'id', 'style', 'hidden', 'open', 'disabled', 'checked', 'selected'],
    })
  }

  function startObserving() {
    if (!selections.size) return stopObserving()
    if (!observer) {
      observer = new MutationObserver(onMutations)
      window.addEventListener('resize', onResize, { passive: true })
    }
    observeRoot(document)
    for (const sel of selections.list()) {
      const root = sel.el?.getRootNode?.()
      if (root && root.nodeType === 11) observeRoot(root)
    }
  }

  function stopObserving() {
    observer?.disconnect()
    observer = null
    observedRoots.clear()
    window.removeEventListener('resize', onResize)
    clearTimeout(checkTimer)
    checkTimer = 0
  }

  function onMutations(records) {
    let relevant = false
    for (const record of records) {
      const target = record.target
      if (isOwn(target)) continue
      if (record.type === 'childList') {
        const nodes = [...record.addedNodes, ...record.removedNodes]
        if (nodes.length && nodes.every((n) => isOwn(n))) continue
      }
      relevant = true
      if (record.type === 'attributes') {
        for (const sel of selections.list()) {
          if (!sel.el) continue
          if (target === sel.el || target.contains?.(sel.el)) sel.analysisStale = true
          if (target === sel.el && record.attributeName === 'style') styles.verify(sel)
        }
      }
    }
    if (relevant) scheduleCheck()
  }

  function onResize() {
    for (const sel of selections.list()) sel.analysisStale = true
    scheduleCheck()
  }

  function scheduleCheck() {
    if (checkTimer || destroyed) return
    checkTimer = setTimeout(runCheck, Math.max(0, CHECK_INTERVAL - (Date.now() - lastCheck)))
  }

  /** Detects removed / re-rendered elements and refreshes values after DOM changes. */
  function runCheck() {
    checkTimer = 0
    lastCheck = Date.now()
    let markersChanged = false
    for (const sel of selections.list()) {
      if (sel.el?.isConnected) {
        if (sel.detached) {
          sel.detached = false
          styles.sync(sel)
          touch(sel)
          markersChanged = true
        } else {
          styles.verify(sel)
        }
        sel.dirty = true
        continue
      }
      if (sel.previousPage) continue
      const found = tryResolve(sel)
      if (found) {
        selections.attach(sel, found)
        sel.reattached = true
        styles.sync(sel)
        touch(sel)
        markersChanged = true
      } else if (!sel.detached) {
        sel.detached = true
        styles.drop(sel)
        touch(sel)
        markersChanged = true
      }
    }
    if (markersChanged) updateMarkers()
    startObserving()
    emitSoon()
  }

  function updateMarkers() {
    // "always" means for as long as StyleScope is open on this page, so a closed inspector leaves the page clean.
    const open = picker.active || panel.isOpen || uiPorts.size > 0
    const visible = settings.markers === 'always' ? open : settings.markers === 'inspecting' && picker.active
    overlay.setMarkers(
      selections.attached().map((s) => ({ id: s.id, index: s.index, hue: s.hue, el: s.el })),
      visible,
    )
  }

  // ------------------------------------------------------------ messages

  function commandError(message, code) {
    const error = new Error(message)
    error.code = code
    return error
  }

  const handlers = {
    [MSG.PING]: () => ({ ok: true, instance, inspecting: picker.active, count: selections.size, url: location.href, panel: panel.isOpen }),

    [MSG.INIT]: ({ snapshot }) => {
      if (!initialized) {
        initialized = true
        if (snapshot) restore(snapshot)
      }
      emitSoon()
      return { ok: true }
    },

    // `panel: true` also shows the floating inspector (toolbar popup, shortcut, context menu).
    [MSG.INSPECT_START]: ({ panel: withPanel }) => {
      if (withPanel) panel.show()
      picker.start()
      updateMarkers()
      emitSoon()
      return { ok: true, inspecting: true }
    },
    [MSG.INSPECT_STOP]: () => {
      picker.stop()
      updateMarkers()
      emitSoon()
      return { ok: true, inspecting: false }
    },
    [MSG.INSPECT_TOGGLE]: ({ panel: withPanel }) => {
      const inspecting = picker.toggle()
      if (inspecting && withPanel) panel.show()
      updateMarkers()
      emitSoon()
      return { ok: true, inspecting }
    },

    [MSG.PANEL_OPEN]: () => {
      panel.show()
      return { ok: true }
    },
    // Closing the inspector keeps every selection and edit; it only puts the UI away.
    [MSG.PANEL_CLOSE]: ({ keepInspecting }) => {
      if (!keepInspecting) picker.stop()
      panel.hide()
      updateMarkers()
      emitSoon()
      return { ok: true }
    },
    [MSG.PANEL_SET]: ({ minimized, dock }) => {
      panel.set({ minimized, dock })
      return { ok: true }
    },
    [MSG.PANEL_HELLO]: ({ nonce }) => {
      if (!panel.accept(nonce)) throw commandError('This is not the inspector StyleScope opened on this page', 'FORBIDDEN')
      return { ok: true }
    },

    [MSG.ADD_TEXT_SELECTION]: () => {
      const result = addTextSelection(window.getSelection())
      if (!result.ok) throw commandError(result.error, 'NO_SELECTION')
      return result
    },

    [MSG.SELECT_ANCESTOR]: ({ id, depth = 1 }) => {
      const sel = attachedSel(id)
      const ancestor = ancestorAt(sel.el, depth)
      if (!ancestor || ancestor.nodeType !== 1) throw commandError('No such ancestor', 'NOT_FOUND')
      const result = addElement(ancestor)
      if (!result.ok) throw commandError(result.error, 'LIMIT')
      return result
    },

    [MSG.REMOVE]: ({ id }) => {
      removeSelection(id)
      afterSelectionChange()
      markAllDirty()
      return { ok: true }
    },
    [MSG.CLEAR]: () => {
      for (const sel of selections.list()) removeSelection(sel.id)
      afterSelectionChange()
      return { ok: true }
    },
    [MSG.REMOVE_DETACHED]: () => {
      for (const sel of selections.list()) if (sel.detached) removeSelection(sel.id)
      afterSelectionChange()
      return { ok: true }
    },
    [MSG.REFIND]: ({ id }) => {
      const sel = selections.get(id)
      if (!sel) throw commandError('That selection no longer exists', 'NOT_FOUND')
      const el = tryResolve(sel)
      if (!el) throw commandError(`No unique match for ${sel.meta?.selector || 'this element'} on the page`, 'NOT_FOUND')
      selections.attach(sel, el)
      sel.reattached = true
      styles.sync(sel)
      touch(sel)
      afterSelectionChange()
      return { ok: true }
    },

    [MSG.HIGHLIGHT]: ({ id }) => {
      const sel = id ? selections.get(id) : null
      if (sel?.el?.isConnected && !sel.detached) overlay.setPanelHighlight(sel.el, sel.hue, `#${sel.index} ${sel.meta?.label || ''}`)
      else overlay.setPanelHighlight(null)
      return { ok: true }
    },
    [MSG.FOCUS]: ({ id }) => {
      const sel = attachedSel(id)
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      sel.el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: reduce ? 'auto' : 'smooth' })
      setTimeout(() => {
        overlay.flash(sel.el, sel.hue)
        panel.avoid(sel.el)
      }, reduce ? 0 : 280)
      return { ok: true }
    },

    [MSG.SET_STYLE]: setStyle,
    [MSG.SEAL]: ({ id }) => {
      selections.get(id)?.history.seal()
      return { ok: true }
    },
    [MSG.RESET_PROP]: resetProp,
    [MSG.RESET_ELEMENT]: ({ id }) => {
      const sel = attachedSel(id)
      if (resetElement(sel)) afterEdit(sel)
      return { ok: true }
    },
    [MSG.RESET_ALL]: () => {
      const batch = entryId()
      const changed = selections.attached().filter((sel) => resetElement(sel, batch))
      if (changed.length) afterEdit(...changed)
      return { ok: true, count: changed.length }
    },
    [MSG.COPY_STYLES]: copyStyles,
    [MSG.WATCH_PROP]: watchProp,
    [MSG.UNDO]: ({ id }) => undoRedo('undo', id),
    [MSG.REDO]: ({ id }) => undoRedo('redo', id),

    [MSG.REFRESH]: () => {
      css.invalidate()
      for (const sel of selections.list()) {
        sel.analysisStale = true
        sel.dirty = true
        if (sel.el && !sel.detached) selections.refreshMeta(sel)
        touch(sel)
      }
      emitSoon()
      return { ok: true }
    },
  }

  function onMessage(message, sender, sendResponse) {
    if (!message || message.target !== CONTENT_TARGET || destroyed) return
    const handler = handlers[message.type]
    if (!handler) {
      sendResponse({ ok: false, error: `Unknown command ${message.type}` })
      return
    }
    try {
      sendResponse(handler(message) ?? { ok: true })
    } catch (error) {
      sendResponse({ ok: false, error: error.message, code: error.code })
    }
  }

  function applySettings(next) {
    settings = { ...DEFAULT_SETTINGS, ...(next || {}) }
    panel.setTheme(settings.theme === 'system' ? (darkQuery?.matches ? 'dark' : 'light') : settings.theme)
    updateMarkers()
  }

  function onStorage(changes, area) {
    if (area === 'local' && changes[SETTINGS_KEY]) applySettings(changes[SETTINGS_KEY].newValue)
  }

  function onScheme() {
    applySettings(settings)
  }

  function onConnect(port) {
    if (port.name !== UI_PORT || destroyed) return
    uiPorts.add(port)
    port.onDisconnect.addListener(() => {
      uiPorts.delete(port)
      updateMarkers()
    })
    updateMarkers()
  }

  // ------------------------------------------------------------ lifecycle

  function alive() {
    try {
      return !destroyed && !!chrome.runtime?.id
    } catch {
      return false
    }
  }

  const liveness = setInterval(() => {
    if (!alive()) destroy()
  }, 5000)

  function destroy() {
    if (destroyed) return
    destroyed = true
    clearInterval(liveness)
    clearTimeout(emitTimer)
    picker.stop()
    stopObserving()
    panel.destroy()
    overlay.destroy()
    styles.destroy()
    darkQuery?.removeEventListener?.('change', onScheme)
    for (const port of uiPorts) {
      try {
        port.disconnect()
      } catch {
        // already closed
      }
    }
    uiPorts.clear()
    try {
      chrome.runtime.onMessage.removeListener(onMessage)
      chrome.runtime.onConnect.removeListener(onConnect)
      chrome.storage.onChanged.removeListener(onStorage)
    } catch {
      // context already gone
    }
  }

  const darkQuery = window.matchMedia?.('(prefers-color-scheme: dark)')
  darkQuery?.addEventListener?.('change', onScheme)
  chrome.runtime.onMessage.addListener(onMessage)
  chrome.runtime.onConnect.addListener(onConnect)
  try {
    chrome.storage.onChanged.addListener(onStorage)
    chrome.storage.local.get(SETTINGS_KEY).then((r) => applySettings(r[SETTINGS_KEY]), () => {})
  } catch {
    // storage unavailable in this context
  }

  return { alive, destroy, instance }
}

function safe(fn, fallback) {
  try {
    return fn()
  } catch {
    return fallback
  }
}
