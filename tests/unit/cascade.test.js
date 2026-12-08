import { describe, expect, test } from 'vitest'
import { compareDeclarations, overrideReason } from '../../src/content/cascade.js'

const decl = (over) => ({ imp: false, inline: false, layer: undefined, spec: [0, 1, 0], order: 0, ...over })
const sort = (list, ranks) => [...list].sort((a, b) => compareDeclarations(a, b, ranks))

describe('cascade order', () => {
  test('higher specificity wins, then later order', () => {
    const a = decl({ spec: [0, 1, 0], order: 5 })
    const b = decl({ spec: [1, 0, 0], order: 1 })
    const c = decl({ spec: [1, 0, 0], order: 2 })
    expect(sort([a, b, c])).toEqual([c, b, a])
  })

  test('!important beats specificity and inline', () => {
    const inline = decl({ inline: true, order: Infinity })
    const important = decl({ imp: true, spec: [0, 0, 1] })
    expect(sort([inline, important])[0]).toBe(important)
  })

  test('inline beats any normal rule', () => {
    const id = decl({ spec: [3, 0, 0] })
    const inline = decl({ inline: true, spec: [0, 0, 0], order: Infinity })
    expect(sort([id, inline])[0]).toBe(inline)
  })

  test('unlayered beats layered for normal declarations; layers reverse for !important', () => {
    const ranks = new Map([['reset', 0], ['components', 1]])
    const unlayered = decl({ spec: [0, 0, 1] })
    const reset = decl({ layer: 'reset', spec: [1, 0, 0] })
    const components = decl({ layer: 'components', spec: [1, 0, 0] })
    expect(sort([reset, components, unlayered], ranks)).toEqual([unlayered, components, reset])
    const impUnlayered = decl({ imp: true })
    const impReset = decl({ imp: true, layer: 'reset' })
    const impComponents = decl({ imp: true, layer: 'components' })
    expect(sort([impUnlayered, impComponents, impReset], ranks)).toEqual([impReset, impComponents, impUnlayered])
  })

  test('explains why a declaration lost', () => {
    expect(overrideReason(decl({ imp: true }), decl())).toMatch(/!important/)
    expect(overrideReason(decl({ inline: true }), decl())).toMatch(/inline/)
    expect(overrideReason(decl({ spec: [1, 0, 0] }), decl({ spec: [0, 1, 0] }))).toBe('Lower specificity (0,1,0) < (1,0,0)')
    expect(overrideReason(decl({ order: 2 }), decl({ order: 1 }))).toMatch(/source order/)
    expect(overrideReason(decl(), decl({ layer: 'base' }), new Map([['base', 0]]))).toMatch(/unlayered/)
  })
})
