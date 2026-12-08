import { Link2Off } from 'lucide-react'
import { ElementLabel, SelectionBadge } from './ui.jsx'

/**
 * One selected element at a glance: its number, tag with class or id, and a
 * short piece of its text. `role` adds the A / B letter used in comparisons.
 */
export function ElementPreview({ sel, role, maxClasses = 1, showText = true, className = '' }) {
  const text = sel.textSelection || sel.text
  return (
    <span className={`flex min-w-0 items-center gap-1.5 ${className}`}>
      {role && <span className="shrink-0 text-2xs font-semibold text-muted">{role}</span>}
      <SelectionBadge sel={sel} size="sm" />
      <ElementLabel sel={sel} maxClasses={maxClasses} className="shrink-0 max-w-[55%] text-2xs" />
      {showText && text && (
        <span className="min-w-0 truncate text-2xs text-muted" title={text}>
          {text}
        </span>
      )}
      {sel.detached && <Link2Off size={10} className="shrink-0 text-danger" aria-label="no longer on the page" />}
    </span>
  )
}
