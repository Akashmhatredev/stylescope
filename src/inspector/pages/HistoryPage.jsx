import { useMemo, useState } from 'react'
import { History, Redo2, RotateCcw, Undo2 } from 'lucide-react'
import { HistoryPanel, collectHistory } from '../components/HistoryPanel.jsx'
import { useApi } from '../hooks/useWorkspaceApi.js'
import { Empty, SelectionBadge, ViewHeader } from '../components/ui.jsx'

/** Every edit across all selected elements, newest first, with undo, redo and reset. */
export function HistoryPage({ selections, connected, onFocus, onBack }) {
  const api = useApi()
  const [only, setOnly] = useState(null)
  const all = useMemo(() => collectHistory(selections), [selections])
  const entries = only ? all.filter((e) => e.sel.id === only) : all
  const live = selections.filter((s) => !s.detached)
  const canUndo = connected && live.some((s) => s.history?.undo?.length)
  const canRedo = connected && live.some((s) => s.history?.redo?.length)
  const withHistory = selections.filter((s) => s.history?.undo?.length || s.history?.redo?.length)
  const modified = selections.some((s) => Object.keys(s.overrides || {}).length)

  return (
    <div data-testid="history">
      <ViewHeader title="History" onBack={onBack}>
        <button type="button" className="ss-icon-btn" disabled={!canUndo} onClick={() => api.undo()} aria-label="Undo" title="Undo">
          <Undo2 size={13} />
        </button>
        <button type="button" className="ss-icon-btn" disabled={!canRedo} onClick={() => api.redo()} aria-label="Redo" title="Redo">
          <Redo2 size={13} />
        </button>
        <button type="button" className="ss-btn h-6 gap-1 px-1.5 text-2xs" disabled={!connected || !modified} onClick={() => api.resetAll()}>
          <RotateCcw size={11} /> Reset all
        </button>
      </ViewHeader>
      {withHistory.length > 1 && (
        <div className="flex flex-wrap items-center gap-1 border-b border-line px-2 py-1" role="group" aria-label="Show edits of">
          <button type="button" className="ss-chip" aria-pressed={!only} onClick={() => setOnly(null)}>
            All
          </button>
          {withHistory.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={only === s.id}
              aria-label={`Only #${s.index} ${s.label}`}
              onClick={() => setOnly(only === s.id ? null : s.id)}
              className={`rounded-[5px] p-[2px] ${only === s.id ? 'bg-warm ring-1 ring-line-strong' : 'hover:bg-hover'}`}
            >
              <SelectionBadge sel={s} size="sm" />
            </button>
          ))}
        </div>
      )}
      {entries.length ? (
        <HistoryPanel entries={entries} onFocus={onFocus} />
      ) : (
        <Empty icon={History} title="No edits yet">
          Every change is recorded per element with its previous and new value, so each element can be undone on its own or all of them in order.
        </Empty>
      )}
    </div>
  )
}
