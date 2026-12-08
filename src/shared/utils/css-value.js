import { PROPERTY_NAME_RE } from '../constants/properties.js'

/**
 * Rejects values that could escape the declaration they are written into:
 * a top-level ";" or any "{" / "}" outside strings. CSS.supports() then
 * checks the value is valid for the property.
 */
export function isStructurallySafe(value) {
  let quote = null
  let depth = 0
  for (let i = 0; i < value.length; i++) {
    const ch = value[i]
    if (ch === '\\') {
      i++
      continue
    }
    if (quote) {
      if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'") quote = ch
    else if (ch === '(') depth++
    else if (ch === ')') depth = Math.max(0, depth - 1)
    else if (ch === '{' || ch === '}' || ch === '<') return false
    else if (ch === ';' && depth === 0) return false
  }
  return quote === null
}

export function stripImportant(value) {
  return String(value).replace(/\s*!\s*important\s*$/i, '').trim()
}

/** { ok, value, error } for a property/value pair entered by the user. */
export function validateDeclaration(prop, rawValue, supports = globalThis.CSS?.supports?.bind(globalThis.CSS)) {
  if (!PROPERTY_NAME_RE.test(prop)) return { ok: false, error: `"${prop}" is not a valid property name` }
  const value = stripImportant(rawValue ?? '')
  if (!value) return { ok: false, empty: true, error: 'Empty value' }
  if (value.length > 2000) return { ok: false, error: 'Value is too long' }
  if (!isStructurallySafe(value)) return { ok: false, error: 'Value contains characters that would break the rule' }
  if (supports && !prop.startsWith('--') && !supports(prop, value)) {
    return { ok: false, error: `Invalid value for ${prop}` }
  }
  return { ok: true, value }
}
