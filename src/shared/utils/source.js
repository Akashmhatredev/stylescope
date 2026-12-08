// What to show next to a computed value so its origin is visible without
// expanding the row: the value as it was written when that differs from what
// it computes to (2rem, var(--ink), 1.2), or the ancestor it is inherited
// from. Pure, unit-tested in tests/unit/source.test.js.

import { parseColor } from './color.js'

const squash = (value) =>
  String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/\s*,\s*/g, ', ')
    .replace(/["']/g, '')

/** Whether an authored value and a computed value say the same thing. */
export function sameValue(authored, computed) {
  const a = squash(authored)
  const c = squash(computed)
  if (a === c) return true
  const ca = parseColor(a)
  const cc = parseColor(c)
  if (ca && cc) return ca.r === cc.r && ca.g === cc.g && ca.b === cc.b && Math.abs(ca.a - cc.a) < 0.005
  // 0 and 0px are the same length.
  if (/^0[a-z%]*$/.test(a) && /^0[a-z%]*$/.test(c)) return true
  return false
}

const short = (label, max = 16) => (label.length > max ? `${label.slice(0, max - 1)}…` : label)

/**
 * @param {object} info      one property's entry in the snapshot ({ v, s, src, inh })
 * @param {string} [override] StyleScope's edit of this property, if any
 * @returns {{kind: 'authored'|'inherited', text: string, title: string} | null}
 */
export function sourceHint(info, override) {
  if (!info || override != null) return null
  if (info.s === 'inherited' && info.inh?.label) {
    const where = info.inh.depth === 1 ? 'its parent' : `${info.inh.depth} levels up`
    return { kind: 'inherited', text: `↑ ${short(info.inh.label)}`, title: `Inherited from ${info.inh.label} (${where})` }
  }
  if ((info.s === 'declared' || info.s === 'inline') && info.src && !info.src.part && info.src.val) {
    if (sameValue(info.src.val, info.v)) return null
    return { kind: 'authored', text: info.src.val, title: `Written as ${info.src.val}; the browser computes ${info.v}` }
  }
  return null
}
