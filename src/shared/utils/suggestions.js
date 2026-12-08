// Suggested actions: a few buttons offered because of what is selected and
// edited right now. Rules on the current state only; nothing is learned,
// remembered or predicted. Pure, unit-tested in tests/unit/suggestions.test.js.

import { labelFor } from '../constants/properties.js'
import { isTextual } from './compare.js'

const count = (map) => Object.keys(map || {}).length

/** The property the element's most recent edit changed, if that edit is still applied. */
function lastEditedProp(sel) {
  const undo = sel?.history?.undo || []
  for (let i = undo.length - 1; i >= 0; i--) {
    const prop = undo[i].prop
    if (prop && sel.overrides?.[prop] != null) return prop
  }
  return Object.keys(sel?.overrides || {}).pop() || null
}

/**
 * @param {object} state
 * @param {object[]} state.selections  snapshot selections
 * @param {object|null} state.active   the selection shown in the inspector
 * @param {object[]|null} state.pair   [a, b] when a comparison pair is decided
 * @param {'inspect'|'compare'|'history'|'settings'} state.view
 * @param {number} [state.differing]   differences listed in the open comparison
 * @returns {{key: string, items: {id: string, label: string, title?: string, action: object}[]}}
 *   `key` names the situation, so dismissing the strip lasts until the situation changes.
 */
export function suggestActions({ selections = [], active = null, pair = null, view = 'inspect', differing = 0 }) {
  const live = selections.filter((s) => !s.detached)
  if (!live.length || view === 'history' || view === 'settings') return { key: 'none', items: [] }

  const canUndo = live.some((s) => s.history?.undo?.length)
  const modified = live.some((s) => count(s.overrides))
  const items = []

  if (view === 'compare') {
    if (!pair) return { key: 'compare-pick', items: [] }
    const [a, b] = pair
    if (canUndo) items.push({ id: 'undo', label: 'Undo', action: { type: 'undo' } })
    if (differing > 0 && !a.detached && !b.detached) {
      items.push({ id: 'copy-ab', label: 'Copy styles A → B', title: `Copy the ${differing} listed differences from #${a.index} to #${b.index}`, action: { type: 'copy', from: 'a', to: 'b' } })
    }
    if (count(a.overrides) + count(b.overrides) > 0) {
      items.push({ id: 'reset-pair', label: 'Reset both', title: 'Reset the edits on both compared elements', action: { type: 'reset-pair' } })
    }
    return { key: `compare:${modified ? 'modified' : 'clean'}`, items }
  }

  if (modified) {
    if (canUndo) items.push({ id: 'undo', label: 'Undo', action: { type: 'undo' } })
    const target = active && count(active.overrides) ? active : live.find((s) => count(s.overrides))
    const prop = lastEditedProp(target)
    if (prop) items.push({ id: 'reset-prop', label: `Reset ${labelFor(prop)}`, title: `Reset ${prop} on #${target.index}`, action: { type: 'reset', scope: 'property', prop, id: target.id } })
    items.push({ id: 'reset-element', label: 'Reset element', title: `Reset every edit on #${target.index}`, action: { type: 'reset', scope: 'element', id: target.id } })
    if (pair) items.push({ id: 'compare', label: 'Compare updated styles', action: { type: 'compare' } })
    return { key: 'modified', items }
  }

  if (live.length === 2 && live.every(isTextual) && selections.length === 2) {
    items.push({ id: 'compare', label: 'Compare selected elements', action: { type: 'compare' } })
    items.push({ id: 'differences', label: 'Show differences', action: { type: 'show', what: 'differences' } })
    items.push({ id: 'copy-ab', label: 'Copy styles A → B', title: `Copy what differs from #${live[0].index} to #${live[1].index}`, action: { type: 'copy', from: 'a', to: 'b' } })
    return { key: 'two-text', items }
  }

  if (selections.length >= 2) {
    items.push({ id: 'compare', label: selections.length === 2 ? 'Compare selected elements' : 'Compare two elements', action: { type: 'compare' } })
    items.push({ id: 'copy-css', label: 'Copy CSS', title: 'Copy the declaration block of the active element', action: { type: 'copy-css' } })
    return { key: 'several', items }
  }

  items.push({ id: 'compare-next', label: 'Compare with another element', title: 'Pick a second element on the page, then compare the two', action: { type: 'compare-next' } })
  items.push({ id: 'copy-css', label: 'Copy CSS', title: 'Copy the declaration block of this element', action: { type: 'copy-css' } })
  if (isTextual(live[0])) {
    items.push({ id: 'advanced-typography', label: 'Inspect advanced typography', action: { type: 'show', what: 'advanced-typography' } })
  }
  return { key: isTextual(live[0]) ? 'one-text' : 'one', items }
}
