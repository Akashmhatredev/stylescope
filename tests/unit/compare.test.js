import { describe, expect, test } from 'vitest'
import { buildComparison, differenceHeadline, differingProps, isDefaultPair, resolvePair } from '../../src/shared/utils/compare.js'
import { ALL_PROPERTIES, COMPARE_SKIP } from '../../src/shared/constants/properties.js'

/** A selection whose every catalogue property is `base`, except the ones given. */
function sel(id, values = {}, extra = {}) {
  const props = Object.fromEntries(ALL_PROPERTIES.map((p) => [p, { v: 'same', s: 'initial' }]))
  for (const [prop, v] of Object.entries(values)) props[prop] = { v, s: 'declared' }
  return { id, index: Number(id.slice(3)), kind: 'text', props, overrides: {}, ...extra }
}

// The heading and paragraph from the spec's example.
const A = sel('ss-1', { 'font-size': '32px', 'font-weight': '700', color: 'rgb(17, 17, 17)', 'line-height': '38.4px', 'letter-spacing': 'normal' })
const B = sel('ss-2', { 'font-size': '16px', 'font-weight': '400', color: 'rgb(102, 102, 102)', 'line-height': '24px', 'letter-spacing': 'normal' })

describe('buildComparison', () => {
  test('lists only the properties that differ by default', () => {
    const result = buildComparison(A, B)
    expect(result.rows.map((r) => r.prop)).toEqual(['font-size', 'font-weight', 'color', 'line-height'])
    expect(result.rows.every((r) => !r.same)).toBe(true)
    expect(result.differing).toBe(4)
    // letter-spacing matches, so it is not listed
    expect(result.rows.some((r) => r.prop === 'letter-spacing')).toBe(false)
  })

  test('counts describe the whole group, whatever is listed', () => {
    const compared = ALL_PROPERTIES.filter((p) => !COMPARE_SKIP.has(p)).length
    const diff = buildComparison(A, B)
    expect(diff.total).toBe(compared)
    expect(diff.matching).toBe(compared - 4)
    const all = buildComparison(A, B, { mode: 'all' })
    expect(all.rows).toHaveLength(compared)
    expect(all.differing).toBe(4)
    expect(all.rows.find((r) => r.prop === 'letter-spacing')).toMatchObject({ same: true, a: 'normal', b: 'normal' })
  })

  test('rows carry both values and a readable label', () => {
    const row = buildComparison(A, B).rows[0]
    expect(row).toEqual({ prop: 'font-size', label: 'Font Size', a: '32px', b: '16px', same: false })
  })

  test('category filters narrow the group and its counts', () => {
    const typo = buildComparison(A, B, { group: 'typography', mode: 'all' })
    expect(typo.groups.map((g) => g.id)).toEqual(['typography', 'advanced-typography'])
    expect(typo.total).toBe(16)
    expect(typo.differing).toBe(4)
    const layout = buildComparison(A, B, { group: 'layout' })
    expect(layout.rows).toHaveLength(0)
    expect(layout.differing).toBe(0)
    expect(layout.total).toBe(24)
    expect(buildComparison(A, B, { group: 'background', mode: 'all' }).rows.map((r) => r.prop)).not.toContain('background')
    expect(buildComparison(A, B, { group: 'border', mode: 'all' }).rows.map((r) => r.prop)).not.toContain('border')
  })

  test('the composite shorthands are not counted twice', () => {
    const a = sel('ss-1', { 'background-color': 'red', background: 'red none' })
    const b = sel('ss-2', { 'background-color': 'blue', background: 'blue none' })
    expect(buildComparison(a, b).rows.map((r) => r.prop)).toEqual(['background-color'])
  })

  test('search filters the listed rows but not the counts', () => {
    const result = buildComparison(A, B, { query: 'weight' })
    expect(result.rows.map((r) => r.prop)).toEqual(['font-weight'])
    expect(result.differing).toBe(4)
    expect(buildComparison(A, B, { query: '38.4' }).rows.map((r) => r.prop)).toEqual(['line-height'])
  })

  test('extra properties both elements report are compared in "Other"', () => {
    const a = sel('ss-1')
    const b = sel('ss-2')
    a.props['text-shadow'] = { v: 'none' }
    b.props['text-shadow'] = { v: 'rgb(0, 0, 0) 0px 1px 2px' }
    a.props['--only-a'] = { v: '1' }
    const result = buildComparison(a, b)
    expect(result.groups.map((g) => g.id)).toEqual(['other'])
    expect(result.rows.map((r) => r.prop)).toEqual(['text-shadow'])
  })

  test('refreshes from new values: an edit that removes a difference removes its row', () => {
    const edited = { ...B, props: { ...B.props, 'font-size': { v: '32px', s: 'modified' } } }
    const result = buildComparison(A, edited)
    expect(result.rows.map((r) => r.prop)).toEqual(['font-weight', 'color', 'line-height'])
    expect(result.differing).toBe(3)
  })

  test('differingProps lists what a bulk copy would touch', () => {
    expect(differingProps(buildComparison(A, B, { mode: 'all' }))).toEqual(['font-size', 'font-weight', 'color', 'line-height'])
    expect(differingProps(buildComparison(A, B, { group: 'layout' }))).toEqual([])
  })
})

describe('choosing the pair', () => {
  const C = sel('ss-3')
  test('two selections are the pair', () => {
    expect(resolvePair([A, B], null).map((s) => s.id)).toEqual(['ss-1', 'ss-2'])
  })
  test('with more than two, nothing is compared until the user picks', () => {
    expect(resolvePair([A, B, C], null)).toBeNull()
    expect(resolvePair([A, B, C], ['ss-3', 'ss-1']).map((s) => s.id)).toEqual(['ss-3', 'ss-1'])
  })
  test('a picked pair survives a third selection and can be swapped', () => {
    expect(resolvePair([A, B, C], ['ss-1', 'ss-2']).map((s) => s.id)).toEqual(['ss-1', 'ss-2'])
    expect(resolvePair([A, B], ['ss-2', 'ss-1']).map((s) => s.id)).toEqual(['ss-2', 'ss-1'])
  })
  test('a pair naming a removed element falls back', () => {
    expect(resolvePair([A, C], ['ss-1', 'ss-2']).map((s) => s.id)).toEqual(['ss-1', 'ss-3'])
    expect(resolvePair([A, C, sel('ss-4')], ['ss-1', 'ss-2'])).toBeNull()
    expect(resolvePair([A], null)).toBeNull()
    expect(resolvePair([A, B], ['ss-1', 'ss-1']).map((s) => s.id)).toEqual(['ss-1', 'ss-2'])
  })
  test('the default pair is exactly two text elements', () => {
    expect(isDefaultPair([A, B])).toBe(true)
    expect(isDefaultPair([A, B, C])).toBe(false)
    expect(isDefaultPair([A, { ...B, kind: 'container' }])).toBe(false)
    expect(isDefaultPair([A, { ...B, kind: 'button' }])).toBe(true)
    expect(isDefaultPair([A, { ...B, detached: true }])).toBe(false)
  })
})

test('difference headline', () => {
  expect(differenceHeadline(5)).toBe('5 Differences Found')
  expect(differenceHeadline(1)).toBe('1 Difference Found')
  expect(differenceHeadline(0)).toBe('No Differences Found')
})

test('a property neither element sets is not a difference, even when it resolves through color', () => {
  const a = { id: 'ss-1', props: { color: { v: 'rgb(17, 17, 17)', s: 'declared' }, 'border-color': { v: 'rgb(17, 17, 17)', s: 'initial' }, outline: { v: 'rgb(17, 17, 17) none 3px', s: 'initial' } } }
  const b = { id: 'ss-2', props: { color: { v: 'rgb(102, 102, 102)', s: 'declared' }, 'border-color': { v: 'rgb(102, 102, 102)', s: 'initial' }, outline: { v: 'rgb(102, 102, 102) none 3px', s: 'initial' } } }
  const diff = buildComparison(a, b)
  expect(diff.rows.map((r) => r.prop)).toEqual(['color'])
  expect(diff.differing).toBe(1)
  const all = buildComparison(a, b, { mode: 'all' })
  expect(all.rows.find((r) => r.prop === 'border-color')).toMatchObject({ same: true, follows: true })
  // Once one of them sets it, it is a real difference again.
  b.props['border-color'] = { v: 'rgb(255, 0, 0)', s: 'declared' }
  expect(buildComparison(a, b).rows.map((r) => r.prop)).toEqual(['color', 'border-color'])
})
