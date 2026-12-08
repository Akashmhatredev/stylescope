import { useEffect, useRef, useState } from 'react'

/**
 * An icon button that asks once before a destructive action when `confirm`
 * is set: the first click turns it into a labelled confirm button.
 */
export function ConfirmIconButton({ icon: Icon, label, text, confirm, confirmLabel, onConfirm, size = 12, className = 'ss-icon-btn', disabled }) {
  const [asking, setAsking] = useState(false)
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])
  if (asking) {
    return (
      <button
        type="button"
        autoFocus
        className="inline-flex h-5 shrink-0 items-center rounded-[4px] bg-danger/12 px-1.5 text-2xs font-semibold text-danger hover:bg-danger/20"
        onClick={(e) => {
          e.stopPropagation()
          setAsking(false)
          onConfirm()
        }}
        onBlur={() => setAsking(false)}
      >
        {confirmLabel}
      </button>
    )
  }
  return (
    <button
      type="button"
      className={className}
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation()
        if (!confirm) return onConfirm()
        setAsking(true)
        clearTimeout(timer.current)
        timer.current = setTimeout(() => setAsking(false), 3500)
      }}
    >
      <Icon size={size} />
      {text && <span>{text}</span>}
    </button>
  )
}
