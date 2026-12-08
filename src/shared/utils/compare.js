// Comparing two selections. Pure: works on the snapshot the content script
// publishes, so a comparison refreshes whenever either element's styles do.

import { ALL_PROPERTIES, CATEGORIES, COMPARE_GROUPS, COMPARE_SKIP, TEXTUAL_KINDS, labelFor } from '../constants/properties.js'

const ALL_SET = new Set(ALL_PROPERTIES)

/** Computed value used for comparison (it already includes StyleScope edits). */
export const compareValue = (sel, prop) => sel?.props?.[prop]?.v ?? ''

export const isTextual = (sel) => TEXTUAL_KINDS.has(sel?.kind)

/**
 * Nothing sets the property on either element: both are at its initial
 * value. For border-color and outline that initial value is "the text
 * colour", so the computed values differ whenever `color` does. That is one
 * difference (color), not three, so such a row counts as matching and is
 * marked `follows`.
 */
function bothInitial(a, b, prop) {
  return a?.props?.[prop]?.s === 'initial' && b?.props?.[prop]?.s === 'initial'
}

/**
 * The two selections to compare, as [a, b], or null when that is not yet
 * decided. With exactly two selections the pair is those two. With more, only
 * a pair the user picked counts: guessing could compare the wrong elements.
 */
export function resolvePair(selections, picked) {
  const byId = new Map(selections.map((s) => [s.id, s]))
  if (Array.isArray(picked) && picked.length === 2 && picked[0] !== picked[1] && byId.has(picked[0]) && byId.has(picked[1])) {
    return [byId.get(picked[0]), byId.get(picked[1])]
  }
  return selections.length === 2 ? [selections[0], selections[1]] : null
}

/** Exactly two selections and both carry text: the case Compare is offered for without asking. */
export function isDefaultPair(selections) {
  return selections.length === 2 && selections.every((s) => isTextual(s) && !s.detached)
}

/**
 * Rows for the comparison table.
 *
 * `total`, `differing` and `matching` describe everything in the chosen
 * group; `mode` and `query` only decide which rows are listed.
 *
 * @param {object} a  selection A
 * @param {object} b  selection B
 * @param {object} [opts]
 * @param {'diff'|'all'} [opts.mode]   list differing rows only (default) or every row
 * @param {string} [opts.group]        id from COMPARE_GROUPS
 * @param {string} [opts.query]        text filter on property name, label or value
 * @param {string[]} [opts.hidden]     category ids switched off in settings (group "all" only)
 */
export function buildComparison(a, b, { mode = 'diff', group = 'all', query = '', hidden = [] } = {}) {
  const groupDef = COMPARE_GROUPS.find((g) => g.id === group) || COMPARE_GROUPS[0]
  const q = query.trim().toLowerCase()
  const groups = []
  let total = 0
  let differing = 0

  const collect = (id, label, props) => {
    const rows = []
    for (const prop of props) {
      if (COMPARE_SKIP.has(prop)) continue
      const va = compareValue(a, prop)
      const vb = compareValue(b, prop)
      const follows = va !== vb && bothInitial(a, b, prop)
      const same = va === vb || follows
      total++
      if (!same) differing++
      if (mode === 'diff' && same) continue
      const name = labelFor(prop)
      if (q && !prop.includes(q) && !name.toLowerCase().includes(q) && !va.toLowerCase().includes(q) && !vb.toLowerCase().includes(q)) continue
      const row = { prop, label: name, a: va, b: vb, same }
      if (follows) row.follows = true
      rows.push(row)
    }
    if (rows.length) groups.push({ id, label, rows })
  }

  for (const category of CATEGORIES) {
    if (groupDef.categories ? !groupDef.categories.includes(category.id) : hidden.includes(category.id)) continue
    collect(category.id, category.label, category.props)
  }
  if (!groupDef.categories) {
    // Extra properties (added through search or edited) that both elements report.
    const extra = Object.keys(a?.props || {}).filter((prop) => !ALL_SET.has(prop) && b?.props?.[prop])
    if (extra.length) collect('other', 'Other', extra)
  }

  const rows = groups.flatMap((g) => g.rows)
  return { groups, rows, total, differing, matching: total - differing }
}

/** Properties in the listed rows whose values differ: what "copy all" would copy. */
export function differingProps(comparison) {
  return comparison.rows.filter((row) => !row.same).map((row) => row.prop)
}

/** "5 Differences Found" / "1 Difference Found" / "No Differences Found" */
export function differenceHeadline(count) {
  if (!count) return 'No Differences Found'
  return `${count} Difference${count === 1 ? '' : 's'} Found`
}
