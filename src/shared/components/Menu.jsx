import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { HOST, OUTSIDE_EVENT, useReserve } from '../../inspector/hooks/useHost.js'

/**
 * A dropdown menu anchored to its trigger, rendered in a portal so nothing
 * clips it. items: [{ label, icon, onSelect, disabled, hint, danger, checked }
 * | 'separator' | { heading }].
 *
 * In the floating inspector the menu opens downwards and asks the frame to
 * grow to fit it; when the frame cannot grow that far, the menu scrolls.
 */
export function Menu({ trigger, items, align = 'end', label }) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState(null)
  const [needed, setNeeded] = useState(0)
  const buttonRef = useRef(null)
  const menuRef = useRef(null)

  const place = useCallback(() => {
    const button = buttonRef.current
    const menu = menuRef.current
    if (!button || !menu) return
    const r = button.getBoundingClientRect()
    const width = menu.offsetWidth || 200
    const height = menu.scrollHeight
    let left = align === 'end' ? r.right - width : r.left
    left = Math.max(6, Math.min(left, window.innerWidth - width - 6))
    let top = r.bottom + 4
    const below = window.innerHeight - top - 6
    const above = r.top - 10
    if (!HOST.floating && height > below && above > below) top = Math.max(6, r.top - Math.min(height, above) - 4)
    setNeeded(HOST.floating ? r.bottom + 4 + height + 8 : 0)
    setPos({ left, top, maxHeight: Math.max(80, window.innerHeight - top - 6) })
  }, [align])

  useLayoutEffect(() => {
    if (open) place()
    else {
      setPos(null)
      setNeeded(0)
    }
  }, [open, place, items.length])

  useReserve(open && needed > 0, needed)

  useEffect(() => {
    if (!open) return
    const close = (e) => {
      if (menuRef.current?.contains(e.target) || buttonRef.current?.contains(e.target)) return
      setOpen(false)
    }
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
        buttonRef.current?.focus()
      }
    }
    const onScroll = (e) => {
      if (!menuRef.current?.contains(e.target)) setOpen(false)
    }
    // A press on the inspected page (reported by the content script) is a press outside too.
    const onOutside = () => setOpen(false)
    document.addEventListener('pointerdown', close, true)
    document.addEventListener('keydown', onKey, true)
    window.addEventListener('scroll', onScroll, true)
    // The frame resizes to make room for the menu: follow it instead of closing.
    window.addEventListener('resize', place)
    window.addEventListener(OUTSIDE_EVENT, onOutside)
    requestAnimationFrame(() => menuRef.current?.querySelector('button:not(:disabled)')?.focus())
    return () => {
      document.removeEventListener('pointerdown', close, true)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', place)
      window.removeEventListener(OUTSIDE_EVENT, onOutside)
    }
  }, [open, place])

  const onMenuKey = (e) => {
    const buttons = [...menuRef.current.querySelectorAll('button:not(:disabled)')]
    if (!buttons.length) return
    const i = buttons.indexOf(document.activeElement)
    let next = null
    if (e.key === 'ArrowDown') next = (i + 1) % buttons.length
    else if (e.key === 'ArrowUp') next = (i - 1 + buttons.length) % buttons.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = buttons.length - 1
    else if (e.key === 'Tab') return setOpen(false)
    if (next == null) return
    e.preventDefault()
    buttons[next]?.focus()
  }

  return (
    <>
      {trigger({ ref: buttonRef, open, toggle: () => setOpen((v) => !v), 'aria-haspopup': 'menu', 'aria-expanded': open, 'aria-label': label })}
      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={label}
            className="ss-menu fixed z-50"
            style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999, maxHeight: pos?.maxHeight }}
            onKeyDown={onMenuKey}
          >
            {items.filter(Boolean).map((item, i) => {
              if (item === 'separator') return <div key={i} role="separator" className="my-1 h-px bg-line" />
              if (item.heading) {
                return (
                  <div key={i} className="px-2 pb-0.5 pt-1.5 text-3xs font-semibold uppercase tracking-wider text-faint">
                    {item.heading}
                  </div>
                )
              }
              const Icon = item.icon
              return (
                <button
                  key={i}
                  type="button"
                  role={item.checked == null ? 'menuitem' : 'menuitemcheckbox'}
                  aria-checked={item.checked == null ? undefined : item.checked}
                  className={`ss-menu-item ${item.danger ? 'text-danger' : ''}`}
                  disabled={item.disabled}
                  onClick={() => {
                    setOpen(false)
                    item.onSelect?.()
                  }}
                >
                  {Icon ? <Icon size={13} className="shrink-0 opacity-80" /> : <span className="w-[13px]" />}
                  <span className="flex-1 truncate">{item.label}</span>
                  {item.hint && <span className="text-2xs text-faint">{item.hint}</span>}
                </button>
              )
            })}
          </div>,
          document.body,
        )}
    </>
  )
}
