import { useEffect, useRef } from 'react'
import { useReserve } from '../hooks/useHost.js'

/**
 * A native modal <dialog> for the few actions that discard work or overwrite
 * several values at once. `list` names what is affected.
 */
export function ConfirmDialog({ open, title, body, list, confirmLabel = 'Confirm', danger, onConfirm, onCancel }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])
  // Make sure the floating inspector is tall enough to show the dialog.
  useReserve(open, list?.length ? 260 : 190)
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        onCancel()
      }}
      aria-labelledby="ss-confirm-title"
      className="m-auto max-h-[calc(100vh-16px)] w-[min(320px,calc(100vw-24px))] rounded-lg border border-line-strong bg-raised p-0 text-fg shadow-[var(--ss-shadow)] backdrop:bg-black/35"
      data-testid="confirm"
    >
      <div className="p-3">
        <h2 id="ss-confirm-title" className="m-0 text-sm font-semibold">
          {title}
        </h2>
        {body && <p className="m-0 mt-1 text-xs text-muted">{body}</p>}
        {list?.length > 0 && (
          <ul className="m-0 mt-1.5 flex max-h-[88px] list-none flex-wrap gap-1 overflow-y-auto p-0">
            {list.map((item) => (
              <li key={item} className="rounded-[3px] bg-sunken px-1.5 py-0.5 text-2xs text-fg">
                {item}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex justify-end gap-2 border-t border-line px-3 py-2">
        <button type="button" className="ss-btn" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" autoFocus className={`ss-btn ${danger ? 'ss-btn-danger bg-danger/12' : 'ss-btn-primary'}`} onClick={onConfirm} data-testid="confirm-ok">
          {confirmLabel}
        </button>
      </div>
    </dialog>
  )
}
