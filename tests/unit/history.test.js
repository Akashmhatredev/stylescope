import { describe, expect, test, vi } from 'vitest'
import { History, pickGlobal } from '../../src/content/history.js'

const set = (prop, before, after) => ({ kind: 'set', prop, before: { [prop]: before }, after: { [prop]: after } })

describe('History', () => {
  test('coalesces rapid edits of one property into one entry', () => {
    const h = new History()
    h.record(set('font-size', null, '2'))
    h.record(set('font-size', '2', '24'))
    h.record(set('font-size', '24', '24px'))
    expect(h.undoStack).toHaveLength(1)
    expect(h.undoStack[0].before).toEqual({ 'font-size': null })
    expect(h.undoStack[0].after).toEqual({ 'font-size': '24px' })
  })

  test('drops an entry that coalesces back to where it started', () => {
    const h = new History()
    h.record(set('color', null, 'red'))
    h.record(set('color', 'red', null))
    expect(h.undoStack).toHaveLength(0)
  })

  test('seal starts a new entry; other properties never coalesce', () => {
    const h = new History()
    h.record(set('color', null, 'red'))
    h.seal()
    h.record(set('color', 'red', 'blue'))
    h.record(set('margin', null, '4px'))
    expect(h.undoStack.map((e) => e.prop)).toEqual(['color', 'color', 'margin'])
  })

  test('stops coalescing after the time window', () => {
    vi.useFakeTimers()
    const h = new History({ coalesceMs: 1000 })
    h.record(set('color', null, 'red'))
    vi.advanceTimersByTime(1500)
    h.record(set('color', 'red', 'blue'))
    expect(h.undoStack).toHaveLength(2)
    vi.useRealTimers()
  })

  test('undo/redo move entries between stacks; a new edit clears redo', () => {
    const h = new History()
    h.record(set('color', null, 'red'))
    h.seal()
    const undone = h.undo()
    expect(undone.after).toEqual({ color: 'red' })
    expect(h.redoStack).toHaveLength(1)
    expect(h.redo().after).toEqual({ color: 'red' })
    h.undo()
    h.record(set('margin', null, '1px'))
    expect(h.redoStack).toHaveLength(0)
  })

  test('serialize/load round-trip', () => {
    const h = new History()
    h.record(set('color', null, 'red'))
    const copy = new History()
    copy.load(h.serialize())
    expect(copy.undoStack[0].after).toEqual({ color: 'red' })
    expect(copy.undoStack[0].sealed).toBe(true)
  })
})

describe('pickGlobal', () => {
  const sel = (entries) => {
    const history = new History()
    history.undoStack = entries
    return { history }
  }

  test('picks the selection with the most recent edit', () => {
    const a = sel([{ ts: 10 }])
    const b = sel([{ ts: 20 }])
    expect(pickGlobal([a, b], 'undo')).toEqual([b])
  })

  test('includes every selection in the same batch', () => {
    const a = sel([{ ts: 30, batch: 'x' }])
    const b = sel([{ ts: 30, batch: 'x' }])
    const c = sel([{ ts: 5 }])
    expect(pickGlobal([a, b, c], 'undo')).toEqual([a, b])
  })

  test('redo follows the most recently undone entry', () => {
    const a = { history: new History() }
    const b = { history: new History() }
    a.history.redoStack = [{ undoneAt: 50 }]
    b.history.redoStack = [{ undoneAt: 80 }]
    expect(pickGlobal([a, b], 'redo')).toEqual([b])
    expect(pickGlobal([{ history: new History() }], 'redo')).toEqual([])
  })
})
