import { Undo2 } from 'lucide-react'
import { useApi } from '../hooks/useWorkspaceApi.js'
import { SelectionBadge } from './ui.jsx'

const short = (v) => (v == null ? 'original' : v.length > 36 ? `${v.slice(0, 35)}…` : v)

export function describeEntry(entry) {
  const keys = Object.keys(entry.after || {})
  if (entry.kind === 'set') return { title: entry.prop, before: short(entry.before?.[entry.prop]), after: short(entry.after?.[entry.prop]) }
  if (entry.kind === 'reset-prop') return { title: `Reset ${entry.prop}`, before: short(entry.before?.[entry.prop]), after: 'original' }
  if (entry.kind === 'copy') {
    const from = entry.from != null ? ` from #${entry.from}` : ''
    if (keys.length === 1) return { title: `Copy ${keys[0]}${from}`, before: short(entry.before?.[keys[0]]), after: short(entry.after?.[keys[0]]) }
    return { title: `Copy ${keys.length} properties${from}`, detail: `${keys.slice(0, 4).join(', ')}${keys.length > 4 ? '…' : ''}` }
  }
  return {
    title: entry.kind === 'reset-all' ? 'Reset all elements' : 'Reset element',
    detail: `${keys.length} propert${keys.length === 1 ? 'y' : 'ies'}: ${keys.slice(0, 4).join(', ')}${keys.length > 4 ? '…' : ''}`,
  }
}

/** Every edit across all selections, newest first. Undone entries stay listed until a new edit replaces them. */
export function collectHistory(selections) {
  const out = []
  for (const sel of selections) {
    for (const e of sel.history?.undo || []) out.push({ ...e, sel, state: 'applied', at: e.ts })
    for (const e of sel.history?.redo || []) out.push({ ...e, sel, state: 'undone', at: e.undoneAt ?? e.ts })
  }
  return out.sort((a, b) => b.at - a.at)
}

export function HistoryPanel({ entries, onFocus }) {
  const api = useApi()
  return (
    <ol className="m-0 list-none divide-y divide-line p-0">
      {entries.map((entry) => {
        const d = describeEntry(entry)
        const time = new Date(entry.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
        return (
          <li key={`${entry.sel.id}-${entry.id}`} data-entry={entry.kind} className={`group flex items-start gap-2 px-2.5 py-1.5 hover:bg-hover/60 ${entry.state === 'undone' ? 'opacity-60' : ''}`}>
            <span className="w-[52px] shrink-0 pt-px font-mono text-3xs tabular-nums text-muted">{time}</span>
            <button type="button" onClick={() => onFocus(entry.sel.id, { scrollPage: true })} title={`Focus #${entry.sel.index} ${entry.sel.label}`}>
              <SelectionBadge sel={entry.sel} size="sm" />
            </button>
            <div className="min-w-0 flex-1 font-mono text-2xs">
              <div className="flex items-center gap-1.5">
                <span className={entry.kind === 'set' ? 'text-st-modified' : 'text-fg'}>{d.title}</span>
                {entry.state === 'undone' && <span className="rounded-[3px] bg-hover px-1 font-sans text-3xs text-muted">undone</span>}
              </div>
              {d.detail ? (
                <div className="truncate text-3xs text-muted">{d.detail}</div>
              ) : (
                <div className="truncate text-3xs text-muted">
                  <span className="line-through decoration-faint">{d.before}</span>
                  <span className="px-1 text-muted">→</span>
                  <span className="text-fg">{d.after}</span>
                </div>
              )}
              <div className="truncate font-sans text-3xs text-muted">{entry.sel.label}</div>
            </div>
            {entry.state === 'applied' && entry.sel.history.undo.at(-1)?.id === entry.id && !entry.sel.detached && (
              <button
                type="button"
                className="ss-icon-btn sm opacity-0 focus:opacity-100 group-hover:opacity-100"
                onClick={() => api.undo(entry.sel.id)}
                title="Undo this (latest edit on that element)"
                aria-label="Undo this edit"
              >
                <Undo2 size={11} />
              </button>
            )}
          </li>
        )
      })}
    </ol>
  )
}
