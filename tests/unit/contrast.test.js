// WCAG AA contrast for the design tokens in src/styles/app.css, in both
// themes. Text needs 4.5:1 against the surface it sits on; non-text interface
// colour (the accent used for focus rings and pressed states) needs 3:1.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'

const css = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/styles/app.css'), 'utf8')

function tokens(selector) {
  const start = css.indexOf(`${selector} {`)
  if (start < 0) throw new Error(`no ${selector} block in app.css`)
  const block = css.slice(start, css.indexOf('}', start))
  return Object.fromEntries([...block.matchAll(/--ss-([\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => [m[1], m[2]]))
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const linear = (c) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4)
const luminance = (hex) => {
  const [r, g, b] = rgb(hex).map(linear)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
/** color-mix(in srgb, top N%, bottom) */
const mix = (top, percent, bottom) => {
  const t = rgb(top)
  const b = rgb(bottom)
  return `#${t.map((c, i) => Math.round(c * percent + b[i] * (1 - percent)).toString(16).padStart(2, '0')).join('')}`
}

const TEXT_ON_PANEL = [
  'fg', 'muted', 'faint', 'accent-text', 'hint-text', 'danger', 'ok', 'warn',
  'st-modified', 'st-declared', 'st-inline', 'st-inherited', 'st-ua', 'st-initial', 'st-computed', 'st-unknown',
  'syn-tag', 'syn-id', 'syn-class',
]

describe.each([
  ['light', ':root'],
  ['dark', ':root[data-theme="dark"]'],
])('%s theme', (name, selector) => {
  const t = tokens(selector)

  test('defines every token', () => {
    for (const key of ['canvas', 'panel', 'raised', 'sunken', 'warm', 'hover', 'active', 'accent', 'accent-strong', 'accent-fg', ...TEXT_ON_PANEL]) {
      expect(t[key], `--ss-${key}`).toMatch(/^#[0-9a-f]{6}$/i)
    }
  })

  test.each(TEXT_ON_PANEL)('%s text is readable on the panel and on raised surfaces', (key) => {
    for (const surface of ['panel', 'canvas', 'raised']) {
      expect(contrast(t[key], t[surface]), `${key} on ${surface}`).toBeGreaterThanOrEqual(4.5)
    }
  })

  test.each(['fg', 'muted', 'faint', 'accent-text', 'hint-text', 'st-modified', 'danger'])('%s text is readable on sunken, hover and warm surfaces', (key) => {
    for (const surface of ['sunken', 'hover', 'warm']) {
      expect(contrast(t[key], t[surface]), `${key} on ${surface}`).toBeGreaterThanOrEqual(4.5)
    }
  })

  // "active" is the pressed state of buttons; only primary and secondary text sit on it.
  test.each(['fg', 'muted'])('%s text is readable on a pressed surface', (key) => {
    expect(contrast(t[key], t.active), `${key} on active`).toBeGreaterThanOrEqual(4.5)
  })

  test('primary button label', () => {
    expect(contrast(t['accent-fg'], t['accent-strong'])).toBeGreaterThanOrEqual(4.5)
  })

  test('pressed chips and tinted cells', () => {
    expect(contrast(t['accent-text'], mix(t.accent, 0.14, t.panel)), 'pressed chip').toBeGreaterThanOrEqual(4.5)
    expect(contrast(t['hint-text'], mix(t.hint, 0.1, t.warm)), 'suggestion chip, hovered').toBeGreaterThanOrEqual(4.5)
    expect(contrast(t.fg, mix(t.accent, 0.1, t.panel)), 'differing cell').toBeGreaterThanOrEqual(4.5)
    expect(contrast(t['st-modified'], mix(t['st-modified'], 0.12, t.panel)), 'modified badge').toBeGreaterThanOrEqual(4.5)
    expect(contrast(t.danger, mix(t.danger, 0.12, t.panel)), 'confirm button').toBeGreaterThanOrEqual(4.5)
  })

  test('the accent and hint hues stand out as focus rings, borders and control states (3:1)', () => {
    for (const surface of ['panel', 'raised', 'sunken', 'warm']) {
      expect(contrast(t.accent, t[surface]), `accent on ${surface}`).toBeGreaterThanOrEqual(3)
      expect(contrast(t.hint, t[surface]), `hint on ${surface}`).toBeGreaterThanOrEqual(3)
    }
  })
})

test('selection badges: dark text on every hue', async () => {
  const { SELECTION_HUES } = await import('../../src/shared/constants/hues.js')
  for (const hue of SELECTION_HUES) expect(contrast('#0b0c0e', hue), hue).toBeGreaterThanOrEqual(4.5)
})
