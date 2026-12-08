import { describe, expect, test } from 'vitest'
import { sameValue, sourceHint } from '../../src/shared/utils/source.js'

describe('sameValue', () => {
  test('ignores case, spacing and quotes', () => {
    expect(sameValue('Georgia, "Times New Roman",serif', 'Georgia, "Times New Roman", serif')).toBe(true)
    expect(sameValue('  BLOCK ', 'block')).toBe(true)
  })
  test('compares colours by value', () => {
    expect(sameValue('#111', 'rgb(17, 17, 17)')).toBe(true)
    expect(sameValue('#111111', 'rgb(17, 17, 17)')).toBe(true)
    expect(sameValue('#11111180', 'rgba(17, 17, 17, 0.502)')).toBe(true)
    expect(sameValue('#111', 'rgb(18, 17, 17)')).toBe(false)
  })
  test('zero lengths', () => {
    expect(sameValue('0', '0px')).toBe(true)
    expect(sameValue('0', '1px')).toBe(false)
  })
  test('relative and computed values differ', () => {
    expect(sameValue('2rem', '32px')).toBe(false)
    expect(sameValue('1.2', '38.4px')).toBe(false)
    expect(sameValue('var(--ink)', 'rgb(17, 17, 17)')).toBe(false)
    expect(sameValue('bold', '700')).toBe(false)
  })
})

describe('sourceHint', () => {
  test('shows how a declared value was written when it computes to something else', () => {
    expect(sourceHint({ v: '38.4px', s: 'declared', src: { val: '1.2' } })).toMatchObject({ kind: 'authored', text: '1.2' })
    expect(sourceHint({ v: 'rgb(17, 17, 17)', s: 'declared', src: { val: 'var(--ink)' } })).toMatchObject({ kind: 'authored', text: 'var(--ink)' })
    expect(sourceHint({ v: '13px', s: 'inline', src: { val: '13px' } })).toBeNull()
    expect(sourceHint({ v: 'rgb(17, 17, 17)', s: 'declared', src: { val: '#111111' } })).toBeNull()
  })
  test('names the ancestor an inherited value comes from', () => {
    const hint = sourceHint({ v: 'Georgia', s: 'inherited', inh: { label: 'body', depth: 3 } })
    expect(hint).toMatchObject({ kind: 'inherited', text: '↑ body' })
    expect(hint.title).toContain('3 levels up')
    expect(sourceHint({ v: 'x', s: 'inherited', inh: { label: 'div.a-very-long-class-name-indeed', depth: 1 } }).text.length).toBeLessThanOrEqual(18)
  })
  test('nothing to add for defaults, partial shorthands and edited values', () => {
    expect(sourceHint({ v: 'block', s: 'ua' })).toBeNull()
    expect(sourceHint({ v: '1', s: 'initial' })).toBeNull()
    expect(sourceHint({ v: '0px 8px', s: 'declared', src: { val: 'margin-left: 8px', part: true } })).toBeNull()
    expect(sourceHint({ v: '48px', s: 'declared', src: { val: '2rem' } }, '48px')).toBeNull()
    expect(sourceHint(undefined)).toBeNull()
  })
})
