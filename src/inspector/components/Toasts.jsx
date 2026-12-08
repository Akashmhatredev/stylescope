import { CircleAlert, Check, X } from 'lucide-react'

export function Toasts({ toasts, dismiss }) {
  return (
    <div className="pointer-events-none fixed bottom-10 right-2 z-50 flex max-w-[min(320px,calc(100vw-16px))] flex-col items-end gap-1.5" aria-live="polite" role="status" data-testid="toasts">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-start gap-2 rounded-md border bg-raised px-2.5 py-1.5 text-2xs shadow-[var(--ss-shadow)] ${
            t.kind === 'error' ? 'border-danger/40 text-fg' : 'border-line-strong text-fg'
          }`}
        >
          {t.kind === 'error' ? <CircleAlert size={13} className="mt-px shrink-0 text-danger" /> : <Check size={13} className="mt-px shrink-0 text-ok" />}
          <span className="min-w-0 flex-1">{t.message}</span>
          <button type="button" onClick={() => dismiss(t.id)} className="-m-0.5 shrink-0 rounded p-0.5 text-muted hover:text-fg" aria-label="Dismiss">
            <X size={11} />
          </button>
        </div>
      ))}
    </div>
  )
}
