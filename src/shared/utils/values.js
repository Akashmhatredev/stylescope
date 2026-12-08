// Numeric CSS values: parsing "16px" / "1.5" / "-0.02em" and stepping them.

const NUMERIC_RE = /^(-?(?:\d+\.?\d*|\.\d+))([a-z%]*)$/i

export function parseNumeric(value) {
  if (typeof value !== 'string') return null
  const m = NUMERIC_RE.exec(value.trim())
  if (!m) return null
  return { num: parseFloat(m[1]), unit: m[2].toLowerCase() }
}

export function formatNumber(n) {
  const rounded = Math.round(n * 1000) / 1000
  return Object.is(rounded, -0) ? '0' : String(rounded)
}

/**
 * Steps a numeric value by delta (DevTools style: arrows = 1, shift = 10,
 * alt = 0.1). Returns null when the value is not a single number.
 */
export function stepValue(value, delta, { min, max, integer } = {}) {
  const parsed = parseNumeric(value)
  if (!parsed) return null
  let next = parsed.num + delta
  if (integer) next = Math.round(next)
  if (min != null) next = Math.max(min, next)
  if (max != null) next = Math.min(max, next)
  return formatNumber(next) + parsed.unit
}

export function stepSize(event, base = 1) {
  if (event.shiftKey) return base * 10
  if (event.altKey) return base / 10
  return base
}

export function withUnit(value, unit) {
  const parsed = parseNumeric(value)
  if (!parsed) return null
  return formatNumber(parsed.num) + unit
}
