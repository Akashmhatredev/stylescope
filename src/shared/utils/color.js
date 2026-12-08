// Colour parsing and formatting for display. getComputedStyle returns
// rgb()/rgba() for legacy colours; other colour spaces are left untouched.

const RGB_RE = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i
const HEX_RE = /^#([0-9a-f]{3,8})$/i

export function parseColor(input) {
  if (typeof input !== 'string') return null
  const value = input.trim()
  let m = RGB_RE.exec(value)
  if (m) {
    let a = m[4] == null ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4])
    return { r: clamp255(+m[1]), g: clamp255(+m[2]), b: clamp255(+m[3]), a: clamp01(a) }
  }
  m = HEX_RE.exec(value)
  if (m) {
    let h = m[1]
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('')
    if (h.length !== 6 && h.length !== 8) return null
    const n = (i) => parseInt(h.slice(i, i + 2), 16)
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? round(n(6) / 255, 3) : 1 }
  }
  return null
}

const clamp255 = (n) => Math.min(255, Math.max(0, Math.round(n)))
const clamp01 = (n) => Math.min(1, Math.max(0, n))
const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d
const hex2 = (n) => n.toString(16).padStart(2, '0')

export function toHex({ r, g, b, a = 1 }) {
  const base = `#${hex2(r)}${hex2(g)}${hex2(b)}`
  return a >= 1 ? base : base + hex2(Math.round(a * 255))
}

/** #rrggbb without alpha, for <input type="color">. */
export function toOpaqueHex(color) {
  return toHex({ ...color, a: 1 })
}

export function toRgb({ r, g, b, a = 1 }) {
  return a >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${round(a, 3)})`
}

export function formatColor(value, format = 'hex') {
  if (format === 'raw') return value
  const c = parseColor(value)
  if (!c) return value
  return format === 'rgb' ? toRgb(c) : toHex(c)
}

/** Reformats every rgb()/rgba() token inside a compound value (shadows, borders). */
export function formatColorsIn(value, format = 'hex') {
  if (format === 'raw' || typeof value !== 'string' || !value.includes('rgb')) return value
  return value.replace(/rgba?\([^)]*\)/gi, (token) => formatColor(token, format))
}

/** Keeps the original alpha when a colour picker (which has none) changes the hue. */
export function withAlphaOf(hex, previous) {
  const next = parseColor(hex)
  const prev = parseColor(previous)
  if (!next) return hex
  if (prev && prev.a < 1) return toRgb({ ...next, a: prev.a })
  return toOpaqueHex(next)
}
