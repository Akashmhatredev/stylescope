// Per-element edit history. Entries are diffs of the override map:
//   { id, kind, label, before: { prop: value|null }, after: { prop: value|null }, ts, batch? }
// Undo applies `before`, redo applies `after`. Consecutive edits of the same
// property (typing, dragging a colour picker) coalesce into one entry.

let counter = 0
export const entryId = () => `h${Date.now().toString(36)}${(counter++).toString(36)}`

const sameMap = (a, b) => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  for (const k of keys) if ((a[k] ?? null) !== (b[k] ?? null)) return false
  return true
}

export class History {
  constructor({ limit = 100, coalesceMs = 1200 } = {}) {
    this.limit = limit
    this.coalesceMs = coalesceMs
    this.undoStack = []
    this.redoStack = []
  }

  record(entry) {
    const e = { id: entryId(), ts: Date.now(), ...entry }
    const last = this.undoStack[this.undoStack.length - 1]
    if (
      e.kind === 'set' &&
      last &&
      last.kind === 'set' &&
      !last.sealed &&
      last.prop === e.prop &&
      e.ts - last.ts < this.coalesceMs
    ) {
      last.after = e.after
      last.ts = e.ts
      if (sameMap(last.before, last.after)) this.undoStack.pop()
    } else {
      this.undoStack.push(e)
      if (this.undoStack.length > this.limit) this.undoStack.shift()
    }
    this.redoStack.length = 0
    return e
  }

  /** Ends coalescing: the next edit starts a new entry. */
  seal() {
    const last = this.undoStack[this.undoStack.length - 1]
    if (last) last.sealed = true
  }

  peekUndo() {
    return this.undoStack[this.undoStack.length - 1] || null
  }

  peekRedo() {
    return this.redoStack[this.redoStack.length - 1] || null
  }

  undo() {
    const entry = this.undoStack.pop()
    if (!entry) return null
    entry.sealed = true
    entry.undoneAt = Date.now()
    this.redoStack.push(entry)
    return entry
  }

  redo() {
    const entry = this.redoStack.pop()
    if (!entry) return null
    entry.ts = Date.now()
    delete entry.undoneAt
    this.undoStack.push(entry)
    return entry
  }

  serialize(max = 60) {
    const strip = ({ sealed, ...rest }) => rest
    return {
      undo: this.undoStack.slice(-max).map(strip),
      redo: this.redoStack.slice(-max).map(strip),
    }
  }

  load(data) {
    this.undoStack = (data?.undo || []).map((e) => ({ ...e, sealed: true }))
    this.redoStack = (data?.redo || []).map((e) => ({ ...e }))
  }
}

/**
 * Picks the selection(s) a global undo/redo acts on: the one with the most
 * recent entry, plus every selection sharing that entry's batch id.
 * `selections` is a list of { history }.
 */
export function pickGlobal(selections, direction) {
  let best = null
  for (const s of selections) {
    const top = direction === 'undo' ? s.history.peekUndo() : s.history.peekRedo()
    if (!top) continue
    const t = direction === 'undo' ? top.ts : top.undoneAt ?? 0
    if (!best || t > best.t) best = { s, top, t }
  }
  if (!best) return []
  if (!best.top.batch) return [best.s]
  return selections.filter((s) => {
    const top = direction === 'undo' ? s.history.peekUndo() : s.history.peekRedo()
    return top && top.batch === best.top.batch
  })
}
