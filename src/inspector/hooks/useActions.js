import { useMemo } from 'react'
import { CATEGORIES, labelFor } from '../../shared/constants/properties.js'
import { copyText } from '../../shared/utils/clipboard.js'
import { parseCommand } from '../../shared/utils/commands.js'
import { buildComparison, differingProps, isTextual, resolvePair } from '../../shared/utils/compare.js'
import { validateDeclaration } from '../../shared/utils/css-value.js'
import { elementCss } from '../../shared/utils/export.js'

const done = (message, extra) => ({ ok: true, message, ...extra })
const fail = (message, extra) => ({ ok: false, message, ...extra })
const tag = (sel) => `#${sel.index} ${sel.label}`
const count = (map) => Object.keys(map || {}).length
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

/** Category a "show ..." command opens in the comparison. */
const COMPARE_GROUP_FOR = { typography: 'typography', 'advanced-typography': 'typography', layout: 'layout', flexgrid: 'layout', background: 'background', border: 'border' }

/**
 * Carries out intents: the objects produced by typed or spoken commands
 * (parseCommand) and by the suggested-action buttons. Each one ends in the
 * same content-script calls the inspector's own controls make, and anything
 * that discards work or overwrites several values asks first.
 *
 * @param {object} deps
 * @param {object} deps.api      from useWorkspaceApi
 * @param {{current: object}} deps.ctx  ref to { selections, active, pair, view, ui, settings }
 * @param {(patch: object | Function) => void} deps.updateUi
 * @param {(question: object) => Promise<boolean>} deps.ask  shows a confirmation dialog
 * @param {(target: object) => void} deps.setReveal  scrolls the inspector to a category
 * @returns {{ run: (intent: object) => Promise<{ok: boolean, message: string}>, runText: (text: string) => Promise<object> }}
 */
export function useActions({ api, ctx, updateUi, ask, setReveal }) {
  return useMemo(() => {
    const resolve = (target) => {
      const { selections, active, pair } = ctx.current
      if (target == null || target === 'active') return active
      if (target === 'a' || target === 'b') {
        const both = pair || (selections.length === 2 ? selections : null)
        return both ? both[target === 'a' ? 0 : 1] : null
      }
      if (typeof target === 'number') return selections.find((s) => s.index === target) || null
      return selections.find((s) => s.id === target) || null
    }
    const missing = (target) => {
      if (target === 'a' || target === 'b') return 'Choose the two elements to compare first.'
      if (typeof target === 'number') return `There is no element #${target} in the selection.`
      return 'Select an element first.'
    }
    const gone = (sel) => `${tag(sel)} is no longer on the page.`

    function openCompare(explicit, patch = {}) {
      const { selections, ui } = ctx.current
      if (selections.length < 2) return fail('Select two elements to compare.')
      const pair = explicit || resolvePair(selections, ui.pair)
      updateUi({ view: 'compare', pair: pair ? pair.map((s) => s.id) : null, ...patch })
      return pair ? done(`Comparing ${tag(pair[0])} with ${tag(pair[1])}.`) : done('Choose the two elements to compare.')
    }

    async function copyBetween(intent) {
      const { view, ui, settings } = ctx.current
      const from = resolve(intent.from)
      const to = resolve(intent.to)
      if (!from || !to) return fail(missing(!from ? intent.from : intent.to))
      if (from === to) return fail('Pick two different elements.')
      if (from.detached) return fail(gone(from))
      if (to.detached) return fail(gone(to))
      let props = intent.props
      if (!props) {
        if (intent.prop) props = [intent.prop]
        else {
          // In the comparison, what is listed. Elsewhere, typography for two pieces of text, else everything.
          const group = view === 'compare' ? ui.compareGroup : isTextual(from) && isTextual(to) ? 'typography' : 'all'
          props = differingProps(buildComparison(from, to, { mode: 'diff', group, hidden: settings.hiddenCategories }))
        }
      }
      if (!props.length) return done('Nothing differs between them.')
      if (!intent.prop) {
        const confirmed = await ask({
          title: `Copy ${plural(props.length, 'property', 'properties')} to ${tag(to)}?`,
          body: `From ${tag(from)}. This overwrites the values of:`,
          list: props.map(labelFor),
          confirmLabel: `Copy ${plural(props.length, 'property', 'properties')}`,
        })
        if (!confirmed) return done('Nothing was copied.')
      }
      const result = await api.copyStyles(from.id, to.id, props)
      if (!result) return fail('The copy did not go through.')
      const skipped = result.skipped?.length ? ` ${plural(result.skipped.length, 'value', 'values')} could not be copied as written.` : ''
      return done(result.count ? `Copied ${plural(result.count, 'property', 'properties')} to ${tag(to)}.${skipped}` : `Already the same.${skipped}`)
    }

    async function reset(intent) {
      const { selections } = ctx.current
      if (intent.scope === 'all') {
        const total = selections.reduce((n, s) => n + count(s.overrides), 0)
        if (!total) return done('There are no edits to reset.')
        const confirmed = await ask({
          title: 'Reset all elements?',
          body: `This removes ${plural(total, 'edit', 'edits')} from the page. You can undo it.`,
          confirmLabel: 'Reset all',
          danger: true,
        })
        if (!confirmed) return done('Nothing was reset.')
        await api.resetAll()
        return done(`Reset ${plural(total, 'edit', 'edits')}.`)
      }
      const sel = resolve(intent.id ?? intent.target)
      if (!sel) return fail(missing(intent.target))
      if (sel.detached) return fail(gone(sel))
      if (intent.scope === 'property') {
        if (sel.overrides?.[intent.prop] == null) return done(`${labelFor(intent.prop)} of ${tag(sel)} is not modified.`)
        await api.resetProp(sel.id, intent.prop)
        return done(`Reset ${labelFor(intent.prop)} of ${tag(sel)}.`)
      }
      const edits = count(sel.overrides)
      if (!edits) return done(`${tag(sel)} has no edits.`)
      const confirmed = await ask({
        title: `Reset ${tag(sel)}?`,
        body: `This removes ${plural(edits, 'edit', 'edits')} from this element. You can undo it.`,
        confirmLabel: 'Reset element',
        danger: true,
      })
      if (!confirmed) return done('Nothing was reset.')
      await api.resetElement(sel.id)
      return done(`Reset ${tag(sel)}.`)
    }

    async function show(what) {
      const { view, active, ui } = ctx.current
      if (what === 'history' || what === 'settings') {
        updateUi({ view: what })
        return done(`Opened ${what}.`)
      }
      if (what === 'inspector') {
        updateUi({ view: 'inspect' })
        return done('Back in the inspector.')
      }
      if (what === 'differences') return openCompare(null, { compareMode: 'diff' })
      if (what === 'all') {
        if (view === 'compare') {
          updateUi({ compareMode: 'all' })
          return done('Showing every compared property.')
        }
        if (!active) return fail('Select an element first.')
        updateUi({ view: 'inspect', openCats: Object.fromEntries([...CATEGORIES.map((c) => c.id), 'other'].map((id) => [id, true])) })
        return done('Showing all properties.')
      }
      if (view === 'compare' && COMPARE_GROUP_FOR[what]) {
        updateUi({ compareGroup: COMPARE_GROUP_FOR[what] })
        return done(`Comparing ${COMPARE_GROUP_FOR[what]} properties.`)
      }
      if (!active) return fail('Select an element first.')
      updateUi({ view: 'inspect', openCats: { ...ui.openCats, [what]: true } })
      setReveal({ category: what, at: Date.now() })
      return done(`Showing ${CATEGORIES.find((c) => c.id === what)?.label || what}.`)
    }

    async function run(intent, text = '') {
      const { selections, active, settings } = ctx.current
      switch (intent.type) {
        case 'empty':
          return done('')
        case 'help':
          return done('Commands you can type or say:', { help: true })
        case 'undo':
        case 'redo': {
          const result = await (intent.type === 'undo' ? api.undo() : api.redo())
          if (!result) return fail(`Could not ${intent.type}.`)
          return done(result.unchanged ? `Nothing to ${intent.type}.` : intent.type === 'undo' ? 'Undone.' : 'Redone.')
        }
        case 'inspect':
          await (intent.on ? api.startInspect() : api.stopInspect())
          return done(intent.on ? 'Inspecting: click an element on the page.' : 'Stopped inspecting.')
        case 'compare': {
          if (!intent.pair) return openCompare()
          const pair = intent.pair.map(resolve)
          if (!pair[0] || !pair[1]) return fail(missing(!pair[0] ? intent.pair[0] : intent.pair[1]))
          if (pair[0] === pair[1]) return fail('Pick two different elements.')
          return openCompare(pair)
        }
        case 'compare-next': {
          if (!active) return fail('Select an element first.')
          updateUi({ compareIntent: active.id })
          await api.startInspect()
          return done(`Click the element to compare with ${tag(active)}.`)
        }
        case 'show':
          return show(intent.what)
        case 'collapse':
          updateUi({ openCats: {} })
          return done('Collapsed every category.')
        case 'set': {
          const sel = resolve(intent.target)
          if (!sel) return fail(missing(intent.target))
          if (sel.detached) return fail(gone(sel))
          const checked = validateDeclaration(intent.prop, intent.value)
          if (!checked.ok) return fail(`“${intent.value}” is not a valid value for ${intent.prop}.`)
          const result = await api.setStyle(sel.id, intent.prop, checked.value, { commit: true, quiet: true })
          if (!result) return fail(`Could not change ${intent.prop} on ${tag(sel)}.`)
          return done(`${labelFor(intent.prop)} of ${tag(sel)} is now ${checked.value}.`)
        }
        case 'copy':
          return copyBetween(intent)
        case 'copy-css': {
          const sel = active
          if (!sel) return fail('Select an element first.')
          const mode = intent.modified ? 'modified' : 'declared'
          const ok = await copyText(elementCss(sel, mode, { colorFormat: settings.colorFormat, hidden: settings.hiddenCategories }))
          return ok ? done(`Copied the ${mode === 'modified' ? 'modified CSS' : 'CSS'} of ${tag(sel)}.`) : fail('Could not copy to the clipboard.')
        }
        case 'reset':
          return reset(intent)
        case 'reset-pair': {
          const { pair } = ctx.current
          const edited = (pair || []).filter((s) => !s.detached && count(s.overrides))
          if (!edited.length) return done('Neither element has edits.')
          const total = edited.reduce((n, s) => n + count(s.overrides), 0)
          const confirmed = await ask({
            title: 'Reset both compared elements?',
            body: `This removes ${plural(total, 'edit', 'edits')} from ${edited.map(tag).join(' and ')}. You can undo it.`,
            confirmLabel: 'Reset both',
            danger: true,
          })
          if (!confirmed) return done('Nothing was reset.')
          for (const sel of edited) await api.resetElement(sel.id)
          return done('Reset both elements.')
        }
        case 'clear': {
          if (!selections.length) return done('Nothing is selected.')
          const edits = selections.reduce((n, s) => n + count(s.overrides), 0)
          const confirmed = await ask({
            title: 'Clear all selections?',
            body: `This removes ${plural(selections.length, 'selection', 'selections')}${edits ? ` and discards ${plural(edits, 'edit', 'edits')} on the page` : ''}.`,
            confirmLabel: 'Clear all',
            danger: true,
          })
          if (!confirmed) return done('Nothing was cleared.')
          await api.clear()
          return done('Cleared the selection.')
        }
        case 'remove': {
          const sel = resolve(intent.target)
          if (!sel) return fail(missing(intent.target))
          const edits = count(sel.overrides)
          if (edits) {
            const confirmed = await ask({
              title: `Remove ${tag(sel)}?`,
              body: `Its ${plural(edits, 'edit', 'edits')} will be discarded.`,
              confirmLabel: 'Remove',
              danger: true,
            })
            if (!confirmed) return done('Nothing was removed.')
          }
          await api.remove(sel.id)
          return done(`Removed ${tag(sel)}.`)
        }
        case 'select-parent': {
          const sel = resolve(intent.target)
          if (!sel) return fail(missing(intent.target))
          if (sel.detached) return fail(gone(sel))
          const result = await api.selectAncestor(sel.id, 1)
          return result ? done(result.duplicate ? 'Its parent is already selected.' : `Added the parent of ${tag(sel)}.`) : fail('This element has no parent to select.')
        }
        default:
          return fail(intent.reason ? `${intent.reason}.` : `I did not understand “${text || intent.text || ''}”. Some things you can type or say:`, { help: !intent.reason })
      }
    }

    const supports = (prop, value) => {
      try {
        return CSS.supports(prop, value)
      } catch {
        return false
      }
    }
    const runText = (text) => run(parseCommand(text, { supports, isProperty: (prop) => supports(prop, 'initial') }), text.trim())

    return { run, runText }
  }, [api, ctx, updateUi, ask, setReveal])
}
