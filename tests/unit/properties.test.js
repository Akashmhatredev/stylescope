import { describe, expect, test } from 'vitest'
import {
  ALL_PROPERTIES,
  CATEGORIES,
  COMPARE_GROUPS,
  ELEMENT_KINDS,
  INHERITED,
  PROPERTY_META,
  STATUS,
  STATUS_ORDER,
  TYPOGRAPHY_PROPS,
  isInherited,
  isInitialValue,
  kindOf,
  labelFor,
  metaFor,
  primaryProps,
} from '../../src/shared/constants/properties.js'

describe('property catalogue', () => {
  test('has the spec categories, typography first, and every property once', () => {
    expect(CATEGORIES.map((c) => c.label)).toEqual([
      'Typography',
      'Advanced Typography',
      'Layout',
      'Background',
      'Border & Effects',
      'Flexbox & Grid',
      'Interaction & Media',
    ])
    expect(new Set(ALL_PROPERTIES).size).toBe(ALL_PROPERTIES.length)
    expect(ALL_PROPERTIES).toHaveLength(62)
  })

  test('the default typography is the nine properties of the spec, in order', () => {
    expect(TYPOGRAPHY_PROPS).toEqual([
      'font-family',
      'font-size',
      'font-weight',
      'color',
      'line-height',
      'letter-spacing',
      'text-align',
      'text-decoration',
      'text-transform',
    ])
    expect(CATEGORIES[0].props).toBe(TYPOGRAPHY_PROPS)
  })

  test('advanced typography, layout, background, effects and flex/grid list what the spec lists', () => {
    const props = (id) => CATEGORIES.find((c) => c.id === id).props
    expect(props('advanced-typography')).toEqual(['font-style', 'word-spacing', 'white-space', 'word-break', 'text-overflow', 'text-indent', 'vertical-align'])
    expect(props('layout')).toEqual(['display', 'position', 'width', 'height', 'min-width', 'max-width', 'min-height', 'max-height', 'margin', 'padding', 'overflow', 'box-sizing', 'z-index'])
    expect(props('background')).toEqual(['background', 'background-color', 'background-image', 'background-size', 'background-position', 'background-repeat'])
    expect(props('border')).toEqual(['border', 'border-width', 'border-style', 'border-color', 'border-radius', 'box-shadow', 'opacity', 'filter', 'transform', 'transition'])
    expect(props('flexgrid')).toEqual(['flex', 'flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'align-content', 'gap', 'grid-template-columns', 'grid-template-rows', 'grid-column', 'grid-row'])
  })

  test('every property has editor metadata', () => {
    for (const prop of ALL_PROPERTIES) expect(PROPERTY_META[prop], prop).toBeDefined()
  })

  test('inherited set only contains catalogue properties', () => {
    for (const prop of INHERITED) expect(ALL_PROPERTIES).toContain(prop)
  })

  test('inheritance is also known for properties outside the catalogue', () => {
    expect(isInherited('color')).toBe(true)
    expect(isInherited('text-indent')).toBe(true)
    expect(isInherited('text-shadow')).toBe(true)
    expect(isInherited('--brand')).toBe(true)
    expect(isInherited('margin')).toBe(false)
    expect(isInherited('scroll-margin-top')).toBe(false)
  })

  test('every status has a label and is ordered', () => {
    expect(STATUS_ORDER.sort()).toEqual(Object.keys(STATUS).sort())
  })

  test('initial value checks', () => {
    const cs = { getPropertyValue: (p) => (p === 'color' ? 'rgb(1, 2, 3)' : '') }
    expect(isInitialValue('opacity', '1', cs)).toBe(true)
    expect(isInitialValue('display', 'block', cs)).toBe(false)
    expect(isInitialValue('border-color', 'rgb(1, 2, 3)', cs)).toBe(true)
    expect(isInitialValue('min-width', '0px', cs)).toBe(true)
    expect(isInitialValue('width', '100px', cs)).toBe(false)
    expect(isInitialValue('text-overflow', 'clip', cs)).toBe(true)
    expect(isInitialValue('object-position', '50% 50%', cs)).toBe(true)
  })

  test('falls back to sensible editors for unlisted properties', () => {
    expect(metaFor('outline-color').kind).toBe('color')
    expect(metaFor('margin-top').kind).toBe('length')
    expect(metaFor('text-shadow').kind).toBe('text')
  })

  test('labels read like the spec', () => {
    expect(labelFor('font-family')).toBe('Font Family')
    expect(labelFor('letter-spacing')).toBe('Letter Spacing')
    expect(labelFor('color')).toBe('Color')
    expect(labelFor('z-index')).toBe('Z-Index')
    expect(labelFor('--brand')).toBe('--brand')
    expect(labelFor('-webkit-line-clamp')).toBe('-webkit-line-clamp')
  })
})

describe('context-aware priorities', () => {
  test('text shows typography first', () => {
    expect(primaryProps({ kind: 'text' })).toEqual(TYPOGRAPHY_PROPS)
  })

  test('buttons show type, background, colour, border, radius, padding, size and cursor', () => {
    expect(primaryProps({ kind: 'button' })).toEqual(['font-family', 'font-size', 'font-weight', 'color', 'background-color', 'border', 'border-radius', 'padding', 'width', 'height', 'cursor'])
  })

  test('images show size, fit, position, radius, opacity and filter', () => {
    expect(primaryProps({ kind: 'image' })).toEqual(['width', 'height', 'object-fit', 'object-position', 'border-radius', 'opacity', 'filter'])
  })

  test('containers show layout, plus flex or grid properties when they lay out that way', () => {
    expect(primaryProps({ kind: 'container', props: { display: { v: 'block' } } })).toEqual(['display', 'position', 'width', 'height', 'margin', 'padding', 'overflow'])
    const flex = primaryProps({ kind: 'container', props: { display: { v: 'inline-flex' } } })
    expect(flex).toEqual(['display', 'position', 'width', 'height', 'margin', 'padding', 'flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'gap', 'overflow'])
    const grid = primaryProps({ kind: 'container', props: { display: { v: 'grid' } } })
    expect(grid).toContain('grid-template-columns')
    expect(grid).not.toContain('flex-direction')
  })

  test('pinning never removes a property: every pinned one is in the catalogue', () => {
    for (const kind of Object.keys(ELEMENT_KINDS)) {
      for (const display of ['block', 'flex', 'grid']) {
        const pinned = primaryProps({ kind, props: { display: { v: display } } })
        expect(new Set(pinned).size, `${kind} has no duplicate`).toBe(pinned.length)
        for (const prop of pinned) expect(ALL_PROPERTIES, `${kind}: ${prop}`).toContain(prop)
      }
    }
  })

  test('an unknown kind is treated as a container', () => {
    expect(kindOf({ kind: 'mystery' })).toBe('container')
    expect(kindOf(null)).toBe('container')
  })

  test('comparison filters cover the spec list and only name real categories', () => {
    expect(COMPARE_GROUPS.map((g) => g.label)).toEqual(['All', 'Typography', 'Layout', 'Background', 'Border & Effects'])
    const ids = new Set(CATEGORIES.map((c) => c.id))
    for (const group of COMPARE_GROUPS) for (const id of group.categories || []) expect(ids.has(id), id).toBe(true)
  })
})
