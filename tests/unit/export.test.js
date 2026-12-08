import { describe, expect, test } from 'vitest'
import { block, computedEntries, declaredEntries, elementCss, exportCss, exportJson, modifiedEntries } from '../../src/shared/utils/export.js'

const sel = {
  id: 'ss-1',
  index: 1,
  label: 'h1#hero-title.heading',
  selector: '#hero-title',
  tag: 'h1',
  overrides: { 'font-size': '24px' },
  original: { 'font-size': '32px' },
  props: {
    'font-size': { v: '24px', s: 'modified', src: { sel: '.heading', val: '32px' } },
    'font-weight': { v: '700', s: 'declared', src: { sel: '.heading', val: '700' } },
    color: { v: 'rgb(17, 17, 17)', s: 'declared', src: { sel: '#hero-title', val: '#111111' } },
    margin: { v: '0px 0px 12px', s: 'declared', part: true, src: { sel: '.heading', val: 'margin-bottom: 12px', part: true, longhands: { 'margin-bottom': '12px' } } },
    'line-height': { v: '38.4px', s: 'declared', src: { sel: '.heading', val: '1.2' } },
    display: { v: 'block', s: 'ua' },
    'font-family': { v: 'Georgia, serif', s: 'inherited' },
  },
}

describe('export', () => {
  test('formats a declaration block like the spec example', () => {
    expect(block('.hero-title', [['font-size', '32px'], ['font-weight', '700']])).toBe('.hero-title {\n  font-size: 32px;\n  font-weight: 700;\n}')
  })

  test('modified entries are the overrides only', () => {
    expect(modifiedEntries(sel)).toEqual([['font-size', '24px']])
    expect(elementCss(sel, 'modified')).toBe('#hero-title {\n  font-size: 24px;\n}')
  })

  test('declaration block uses authored values, partial longhands and edits', () => {
    expect(declaredEntries(sel)).toEqual([
      // catalogue order, which is the order of the spec's export example
      ['font-size', '24px'],
      ['font-weight', '700'],
      ['color', '#111111'],
      ['line-height', '1.2'],
      ['margin-bottom', '12px'],
    ])
  })

  test('authored colours follow the chosen colour format', () => {
    const rgb = { ...sel, overrides: {}, props: { color: { v: 'rgb(17, 17, 17)', s: 'declared', src: { sel: 'h1', val: 'rgb(17, 17, 17)' } }, background: { v: 'x', s: 'declared', src: { sel: 'h1', val: 'var(--surface)' } } } }
    expect(declaredEntries(rgb)).toEqual([['color', '#111111'], ['background', 'var(--surface)']])
    expect(declaredEntries(rgb, { colorFormat: 'raw' })).toEqual([['color', 'rgb(17, 17, 17)'], ['background', 'var(--surface)']])
  })

  test('computed entries cover every value, with colours formatted', () => {
    const entries = Object.fromEntries(computedEntries(sel, { colorFormat: 'hex' }))
    expect(entries.color).toBe('#111111')
    expect(entries.display).toBe('block')
    expect(entries['font-family']).toBe('Georgia, serif')
    expect(Object.fromEntries(computedEntries(sel, { colorFormat: 'hex', hidden: ['typography'] })).color).toBeUndefined()
  })

  test('exportCss lists modified elements with a header', () => {
    const untouched = { ...sel, id: 'ss-2', index: 2, selector: '.description', overrides: {} }
    const css = exportCss({ url: 'https://example.com/', selections: [sel, untouched] }, 'modified', { now: 0 })
    expect(css).toContain('https://example.com/')
    expect(css).toContain('/* #1 h1#hero-title.heading */\n#hero-title {\n  font-size: 24px;\n}')
    expect(css).not.toContain('.description')
  })

  test('exportJson carries statuses, sources and edits', () => {
    const data = exportJson({ url: 'u', title: 't', selections: [sel] }, { now: 0 })
    expect(data.elements[0].modified).toEqual({ 'font-size': '24px' })
    expect(data.elements[0].properties.color).toEqual({ computed: 'rgb(17, 17, 17)', status: 'declared', source: { sel: '#hero-title', val: '#111111' } })
    expect(data.exportedAt).toBe('1970-01-01T00:00:00.000Z')
  })
})
