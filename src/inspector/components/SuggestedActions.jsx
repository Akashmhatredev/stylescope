import { Sparkle, X } from 'lucide-react'

/**
 * A few actions that fit what is selected or edited right now (see
 * shared/utils/suggestions.js for the rules). They are shortcuts to things
 * the inspector can already do, and the strip can be dismissed.
 */
export function SuggestedActions({ items, onRun, onDismiss }) {
  if (!items.length) return null
  return (
    <div className="flex items-start gap-1 border-t border-line bg-warm px-2 py-1" role="group" aria-label="Suggested actions" data-testid="suggestions">
      <Sparkle size={11} className="mt-[6px] shrink-0 text-hint" aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-wrap gap-1">
        {items.map((item) => (
          <button key={item.id} type="button" className="ss-chip ss-chip-hint" title={item.title} data-suggestion={item.id} onClick={() => onRun(item.action)}>
            {item.label}
          </button>
        ))}
      </div>
      <button type="button" className="ss-icon-btn sm mt-px" onClick={onDismiss} aria-label="Dismiss suggestions" title="Dismiss suggestions">
        <X size={11} />
      </button>
    </div>
  )
}
