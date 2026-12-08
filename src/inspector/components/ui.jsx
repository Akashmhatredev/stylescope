import { ELEMENT_KINDS, STATUS, kindOf } from '../../shared/constants/properties.js'

/** Static class names per status so Tailwind can see them. */
export const STATUS_STYLE = {
  modified: { text: 'text-st-modified', bg: 'bg-st-modified', soft: 'bg-st-modified/12', border: 'border-st-modified/40' },
  declared: { text: 'text-st-declared', bg: 'bg-st-declared', soft: 'bg-st-declared/12', border: 'border-st-declared/40' },
  inline: { text: 'text-st-inline', bg: 'bg-st-inline', soft: 'bg-st-inline/12', border: 'border-st-inline/40' },
  inherited: { text: 'text-st-inherited', bg: 'bg-st-inherited', soft: 'bg-st-inherited/12', border: 'border-st-inherited/40' },
  ua: { text: 'text-st-ua', bg: 'bg-st-ua', soft: 'bg-st-ua/12', border: 'border-st-ua/40' },
  initial: { text: 'text-st-initial', bg: 'bg-st-initial', soft: 'bg-st-initial/12', border: 'border-st-initial/40' },
  computed: { text: 'text-st-computed', bg: 'bg-st-computed', soft: 'bg-st-computed/12', border: 'border-st-computed/40' },
  unknown: { text: 'text-st-unknown', bg: 'bg-st-unknown', soft: 'bg-st-unknown/12', border: 'border-st-unknown/40' },
}

export function StatusTag({ status, className = '' }) {
  const meta = STATUS[status] || STATUS.computed
  const style = STATUS_STYLE[status] || STATUS_STYLE.computed
  return (
    <span
      className={`inline-flex h-4 shrink-0 items-center rounded-[3px] px-1 font-mono text-3xs font-semibold tracking-wide ${style.text} ${style.soft} ${className}`}
      title={`${meta.label}: ${meta.description}`}
    >
      {meta.short}
    </span>
  )
}

export function StatusChip({ status }) {
  const meta = STATUS[status] || STATUS.computed
  const style = STATUS_STYLE[status] || STATUS_STYLE.computed
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-[3px] px-1.5 py-0.5 text-2xs font-medium ${style.text} ${style.soft}`}>
      <span className={`size-1.5 rounded-full ${style.bg}`} />
      {meta.label}
    </span>
  )
}

/** The selection's number on its hue, matching the on-page marker. */
export function SelectionBadge({ sel, size = 'md' }) {
  const cls = size === 'sm' ? 'h-4 min-w-4 text-3xs px-1' : 'h-[18px] min-w-[18px] text-2xs px-1'
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-[4px] font-bold tabular-nums text-[#0b0c0e] ${cls} ${sel.detached ? 'opacity-50' : ''}`}
      style={{ background: sel.hue }}
    >
      {sel.index}
    </span>
  )
}

/** tag#id.class, colour-coded like DevTools. */
export function ElementLabel({ sel, maxClasses = 2, className = '' }) {
  const classes = sel.classes || []
  return (
    <span className={`truncate font-mono ${className}`} title={sel.label}>
      <span className="text-syn-tag">{sel.tag}</span>
      {sel.elId && <span className="text-syn-id">#{sel.elId}</span>}
      {classes.slice(0, maxClasses).map((c) => (
        <span key={c} className="text-syn-class">
          .{c}
        </span>
      ))}
      {classes.length > maxClasses && <span className="text-faint">…</span>}
    </span>
  )
}

/** What the element is to the inspector (text, button, image, ...). */
export function KindTag({ sel, className = '' }) {
  const kind = kindOf(sel)
  return (
    <span className={`shrink-0 rounded-[3px] bg-sunken px-1 text-3xs text-muted ${className}`} title={`Shown as: ${ELEMENT_KINDS[kind].label}`}>
      {ELEMENT_KINDS[kind].label.toLowerCase()}
    </span>
  )
}

export function Kbd({ children }) {
  return <kbd className="ss-kbd">{children}</kbd>
}

export function SectionTitle({ children, right }) {
  return (
    <div className="flex items-center justify-between gap-2 px-3 pb-1 pt-2.5">
      <h3 className="text-3xs font-semibold uppercase tracking-[0.08em] text-muted">{children}</h3>
      {right}
    </div>
  )
}

export function Empty({ icon: Icon, title, children, action }) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center px-5 py-6 text-center">
      {Icon && (
        <div className="mb-2.5 flex size-8 items-center justify-center rounded-md bg-sunken text-muted">
          <Icon size={16} />
        </div>
      )}
      <p className="text-sm font-medium text-fg">{title}</p>
      {children && <div className="mt-1 text-xs text-muted">{children}</div>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

/** Header of a secondary view (comparison, history, settings): back to the inspector, title, actions. */
export function ViewHeader({ title, onBack, children }) {
  return (
    <div className="flex h-8 shrink-0 items-center gap-1.5 border-b border-line px-1.5">
      <button type="button" className="ss-btn h-6 gap-1 border-transparent bg-transparent px-1.5 text-2xs text-muted" onClick={onBack} aria-label="Back to the inspector">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m15 18-6-6 6-6" />
        </svg>
        Back
      </button>
      <h2 className="text-xs font-semibold text-fg">{title}</h2>
      <div className="ml-auto flex items-center gap-1">{children}</div>
    </div>
  )
}
