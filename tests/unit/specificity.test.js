import { describe, expect, test } from 'vitest'
import { compareSpecificity, resolveNested, specificity, splitSelectorList } from '../../src/content/specificity.js'

describe('specificity', () => {
  test.each([
    ['*', [0, 0, 0]],
    ['h1', [0, 0, 1]],
    ['.heading', [0, 1, 0]],
    ['#hero-title', [1, 0, 0]],
    ['h1.heading#hero-title', [1, 1, 1]],
    ['ul li a', [0, 0, 3]],
    ['.nav > a:hover', [0, 2, 1]],
    ['a[href^="https://"]', [0, 1, 1]],
    ['p::first-line', [0, 0, 2]],
    ['p:first-line', [0, 0, 2]],
    ['li:nth-child(2n+1)', [0, 1, 1]],
    ['li:nth-child(2 of .item)', [0, 2, 1]],
    [':is(#a, .b) span', [1, 0, 1]],
    [':not(.x, #y)', [1, 0, 0]],
    [':where(#a, .b) span', [0, 0, 1]],
    [':has(> img)', [0, 0, 1]],
    [':host', [0, 1, 0]],
    [':host(.dark) p', [0, 2, 1]],
    ['::slotted(span.x)', [0, 1, 2]],
    ['svg|rect', [0, 0, 1]],
    ['[data-x="a,b"] .c', [0, 2, 0]],
    ['.a\\:hover', [0, 1, 0]],
  ])('%s → %j', (selector, expected) => {
    expect(specificity(selector)).toEqual(expected)
  })

  test('compareSpecificity orders ids over classes over types', () => {
    expect(compareSpecificity([1, 0, 0], [0, 9, 9])).toBeGreaterThan(0)
    expect(compareSpecificity([0, 1, 0], [0, 0, 9])).toBeGreaterThan(0)
    expect(compareSpecificity([0, 1, 1], [0, 1, 1])).toBe(0)
  })
})

describe('splitSelectorList', () => {
  test('splits only on top-level commas', () => {
    expect(splitSelectorList('a, :is(b, c) d, [x="1,2"]')).toEqual(['a', ':is(b, c) d', '[x="1,2"]'])
  })
})

describe('resolveNested', () => {
  test('replaces & with :is(parent)', () => {
    expect(resolveNested('&.active', '.btn')).toBe(':is(.btn).active')
    expect(resolveNested('& strong', '.note')).toBe(':is(.note) strong')
  })
  test('prepends the parent to relative selectors', () => {
    expect(resolveNested('strong', '.note')).toBe(':is(.note) strong')
    expect(resolveNested('> li', 'ul')).toBe(':is(ul) > li')
  })
  test('handles selector lists on both sides', () => {
    expect(resolveNested('&:hover, &:focus', '.a, .b')).toBe(':is(.a, .b):hover, :is(.a, .b):focus')
  })
  test('nesting specificity is that of :is(parent)', () => {
    expect(specificity(resolveNested('& span', '#id, .cls'))).toEqual([1, 0, 1])
  })
})
