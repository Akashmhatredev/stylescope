import { describe, expect, test } from 'vitest'
import { suggestActions } from '../../src/shared/utils/suggestions.js'

const sel = (index, extra = {}) => ({ id: `ss-${index}`, index, kind: 'text', overrides: {}, history: { undo: [], redo: [] }, ...extra })
const ids = (state) => suggestActions(state).items.map((i) => i.id)

describe('suggested actions follow the selection state', () => {
  test('nothing selected: nothing suggested', () => {
    expect(suggestActions({ selections: [] })).toEqual({ key: 'none', items: [] })
  })

  test('one text element', () => {
    const a = sel(1)
    const result = suggestActions({ selections: [a], active: a })
    expect(result.key).toBe('one-text')
    expect(result.items.map((i) => i.label)).toEqual(['Compare with another element', 'Copy CSS', 'Inspect advanced typography'])
  })

  test('one element that is not text gets no typography suggestion', () => {
    const a = sel(1, { kind: 'image' })
    expect(ids({ selections: [a], active: a })).toEqual(['compare-next', 'copy-css'])
  })

  test('two text elements', () => {
    const a = sel(1)
    const b = sel(2)
    const result = suggestActions({ selections: [a, b], active: b, pair: [a, b] })
    expect(result.key).toBe('two-text')
    expect(result.items.map((i) => i.label)).toEqual(['Compare selected elements', 'Show differences', 'Copy styles A → B'])
    expect(result.items[2].action).toEqual({ type: 'copy', from: 'a', to: 'b' })
  })

  test('more than two: offers to choose a pair, never picks one', () => {
    const list = [sel(1), sel(2), sel(3)]
    expect(suggestActions({ selections: list, active: list[2], pair: null }).items.map((i) => i.label)).toEqual(['Compare two elements', 'Copy CSS'])
  })

  test('after an edit', () => {
    const a = sel(1, { overrides: { 'font-size': '48px', color: 'red' }, history: { undo: [{ prop: 'color' }, { prop: 'font-size' }], redo: [] } })
    const b = sel(2)
    const result = suggestActions({ selections: [a, b], active: a, pair: [a, b] })
    expect(result.key).toBe('modified')
    expect(result.items.map((i) => i.label)).toEqual(['Undo', 'Reset Font Size', 'Reset element', 'Compare updated styles'])
    expect(result.items[1].action).toEqual({ type: 'reset', scope: 'property', prop: 'font-size', id: 'ss-1' })
  })

  test('reset suggestions follow the element that was edited, not the active one', () => {
    const a = sel(1, { overrides: { color: 'red' }, history: { undo: [{ prop: 'color' }], redo: [] } })
    const b = sel(2)
    const result = suggestActions({ selections: [a, b], active: b, pair: [a, b] })
    expect(result.items.find((i) => i.id === 'reset-element').action.id).toBe('ss-1')
  })

  test('no undo suggestion once everything was undone', () => {
    const a = sel(1, { overrides: {}, history: { undo: [], redo: [{ prop: 'color' }] } })
    expect(ids({ selections: [a], active: a })).not.toContain('undo')
  })

  test('in the comparison', () => {
    const a = sel(1)
    const b = sel(2)
    expect(ids({ selections: [a, b], pair: [a, b], view: 'compare', differing: 4 })).toEqual(['copy-ab'])
    expect(ids({ selections: [a, b], pair: [a, b], view: 'compare', differing: 0 })).toEqual([])
    const edited = sel(2, { overrides: { color: 'red' }, history: { undo: [{ prop: 'color' }], redo: [] } })
    expect(ids({ selections: [a, edited], pair: [a, edited], view: 'compare', differing: 3 })).toEqual(['undo', 'copy-ab', 'reset-pair'])
  })

  test('detached elements and other views suggest nothing', () => {
    const gone = sel(1, { detached: true })
    expect(ids({ selections: [gone], active: gone })).toEqual([])
    expect(ids({ selections: [sel(1)], view: 'settings' })).toEqual([])
  })
})
