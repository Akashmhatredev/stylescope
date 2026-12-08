import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown } from 'lucide-react'
import { GLOBAL_KEYWORDS, metaFor } from '../../shared/constants/properties.js'
import { parseColor, toOpaqueHex, withAlphaOf } from '../../shared/utils/color.js'
import { validateDeclaration } from '../../shared/utils/css-value.js'
import { formatNumber, parseNumeric, stepSize, stepValue } from '../../shared/utils/values.js'

let colorContext = null
function pickerHex(value) {
  const direct = parseColor(value)
  if (direct) return toOpaqueHex(direct)
  try {
    colorContext ||= document.createElement('canvas').getContext('2d')
    colorContext.fillStyle = '#000000'
    colorContext.fillStyle = value
    const normalised = parseColor(colorContext.fillStyle)
    return normalised ? toOpaqueHex(normalised) : '#000000'
  } catch {
    return '#000000'
  }
}

const cssColor = (value) => (value && CSS.supports('color', value) ? value : 'transparent')

function convertUnit(value, unit) {
  const parsed = parseNumeric(value)
  if (!parsed) return null
  let n = parsed.num
  const from = parsed.unit
  if (from === 'px' && (unit === 'rem' || unit === 'em')) n /= 16
  else if ((from === 'rem' || from === 'em') && unit === 'px') n *= 16
  return formatNumber(n) + unit
}

/**
 * Edits one property value. Valid input is applied live (debounced) so the
 * page updates while typing; Enter or blur commits (closes the history
 * entry), Escape reverts to the value the field had when focused.
 */
export function ValueEditor({ prop, value, modified, disabled, onApply, onReset, tone = 'fg', placeholder, autoFocus, onDone, label, quietUnits = false }) {
  const meta = metaFor(prop)
  const [draft, setDraft] = useState(value)
  const [focused, setFocused] = useState(false)
  const [error, setError] = useState(null)
  const start = useRef({ value, modified })
  const timer = useRef(0)
  const dirty = useRef(false)
  const inputRef = useRef(null)

  useEffect(() => {
    if (!focused) {
      setDraft(value)
      setError(null)
    }
  }, [value, focused])

  useEffect(() => () => clearTimeout(timer.current), [])

  useEffect(() => {
    if (autoFocus) {
      inputRef.current?.focus()
      inputRef.current?.select()
    }
  }, [autoFocus])

  const applyNow = (v, commit) => {
    clearTimeout(timer.current)
    const result = validateDeclaration(prop, v)
    if (result.ok) {
      dirty.current = !commit
      onApply(result.value, commit)
    }
    return result
  }

  const change = (v, { delay = 140 } = {}) => {
    setDraft(v)
    const result = validateDeclaration(prop, v)
    setError(result.ok || result.empty ? null : result.error)
    if (!result.ok) return
    dirty.current = true
    clearTimeout(timer.current)
    if (delay === 0) applyNow(v, false)
    else timer.current = setTimeout(() => applyNow(v, false), delay)
  }

  const commit = () => {
    clearTimeout(timer.current)
    const v = String(draft ?? '').trim()
    if (!v) {
      if (modified || start.current.modified) onReset?.()
      dirty.current = false
      setError(null)
      return true
    }
    const result = validateDeclaration(prop, v)
    if (!result.ok) return false
    if (dirty.current || result.value !== value) onApply(result.value, true)
    dirty.current = false
    return true
  }

  const revert = () => {
    clearTimeout(timer.current)
    if (dirty.current) {
      if (start.current.modified) onApply(start.current.value, true)
      else onReset?.()
    }
    dirty.current = false
    setDraft(start.current.value)
    setError(null)
  }

  const numeric = !!parseNumeric(draft) && (meta.kind === 'length' || meta.kind === 'number' || meta.step != null)

  const onKeyDown = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      if (commit()) {
        inputRef.current?.blur()
      }
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      revert()
      setTimeout(() => inputRef.current?.blur(), 0)
    } else if ((event.key === 'ArrowUp' || event.key === 'ArrowDown') && numeric) {
      event.preventDefault()
      const direction = event.key === 'ArrowUp' ? 1 : -1
      const next = stepValue(draft, direction * stepSize(event, meta.step || 1), meta)
      if (next != null) change(next, { delay: 0 })
    }
  }

  const inputProps = {
    ref: inputRef,
    value: draft ?? '',
    placeholder,
    disabled,
    spellCheck: false,
    autoComplete: 'off',
    'aria-label': label || prop,
    'aria-invalid': error ? 'true' : undefined,
    title: error || (draft && draft.length > 24 ? draft : undefined),
    className: `ss-input ${tone === 'muted' ? 'text-muted' : tone === 'faint' ? 'text-faint' : ''} ${modified ? 'text-st-modified' : ''}`,
    onChange: (e) => change(e.target.value),
    onKeyDown,
    onFocus: () => {
      start.current = { value, modified }
      setFocused(true)
    },
    onBlur: () => {
      setFocused(false)
      if (!commit()) {
        setDraft(value)
        setError(null)
      }
      onDone?.()
    },
  }

  const choose = (option) => {
    setDraft(option)
    setError(null)
    applyNow(option, true)
  }

  const options = meta.options || []
  const field = options.length ? (
    <Combobox options={options} inputProps={inputProps} onChoose={choose} disabled={disabled} />
  ) : (
    <input {...inputProps} />
  )

  const units = meta.kind === 'length' && numeric ? meta.units : null
  const currentUnit = parseNumeric(draft)?.unit ?? ''

  return (
    <div className="flex min-w-0 flex-1 items-center gap-1" data-invalid={error ? 'true' : undefined}>
      {meta.kind === 'color' && (
        <label
          className={`ss-swatch-bg relative size-[15px] shrink-0 overflow-hidden rounded-[3px] border border-line-strong ${disabled ? 'opacity-50' : 'cursor-pointer'}`}
          title="Pick a colour"
        >
          <span className="absolute inset-0" style={{ background: cssColor(draft) }} />
          <input
            type="color"
            tabIndex={-1}
            disabled={disabled}
            value={pickerHex(draft)}
            aria-label={`${prop} colour picker`}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
            onFocus={() => {
              start.current = { value, modified }
            }}
            onChange={(e) => change(withAlphaOf(e.target.value, draft), { delay: 40 })}
            onBlur={() => commit()}
          />
        </label>
      )}
      {meta.kind === 'number' && (
        <input
          type="range"
          min={meta.min ?? 0}
          max={meta.max ?? 1}
          step={meta.step ?? 0.01}
          disabled={disabled}
          value={Number.isFinite(parseFloat(draft)) ? parseFloat(draft) : 1}
          aria-label={`${prop} slider`}
          className="h-1 w-12 shrink-0 accent-[var(--ss-accent)]"
          onPointerDown={() => {
            start.current = { value, modified }
          }}
          onChange={(e) => change(e.target.value, { delay: 40 })}
          onPointerUp={() => commit()}
          onKeyUp={() => commit()}
        />
      )}
      <div className="min-w-0 flex-1">{field}</div>
      {units && units.length > 1 && (
        <select
          className={`ss-select w-[44px] shrink-0 ${quietUnits ? 'hidden group-focus-within/row:block group-hover/row:block' : ''}`}
          value={units.includes(currentUnit) ? currentUnit : ''}
          disabled={disabled}
          aria-label={`${prop} unit`}
          onChange={(e) => {
            const next = convertUnit(draft, e.target.value)
            if (next) {
              setDraft(next)
              applyNow(next, true)
            }
          }}
        >
          {!units.includes(currentUnit) && <option value="">{currentUnit || '—'}</option>}
          {units.map((u) => (
            <option key={u || 'none'} value={u}>
              {u || '—'}
            </option>
          ))}
        </select>
      )}
    </div>
  )
}

/** Text input with a suggestion list (known values + CSS-wide keywords). */
export function Combobox({ options, inputProps, onChoose, disabled }) {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState(false)
  const [active, setActive] = useState(-1)
  const [rect, setRect] = useState(null)
  const listRef = useRef(null)
  const wrapRef = useRef(null)

  const query = String(inputProps.value ?? '').trim().toLowerCase()
  const list = useMemo(() => {
    const all = [...options, ...GLOBAL_KEYWORDS.filter((k) => !options.includes(k))]
    if (!typed || !query) return all
    const matches = all.filter((o) => o.toLowerCase().includes(query))
    return matches.length ? matches : all
  }, [options, typed, query])

  const measure = () => {
    if (wrapRef.current) setRect(wrapRef.current.getBoundingClientRect())
  }
  const show = () => {
    if (disabled) return
    measure()
    setOpen(true)
    setTyped(false)
    setActive(-1)
  }
  const hide = () => setOpen(false)

  useLayoutEffect(() => {
    if (open && active >= 0) listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [open, active])

  useEffect(() => {
    if (!open) return
    const onScroll = (e) => {
      if (!listRef.current?.contains(e.target)) hide()
    }
    window.addEventListener('scroll', onScroll, true)
    // The floating inspector resizes as its content changes: follow, don't close.
    window.addEventListener('resize', measure)
    return () => {
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', measure)
    }
  }, [open])

  const onKeyDown = (event) => {
    if (event.key === 'ArrowDown' && (open || event.altKey || !/^-?[\d.]/.test(query))) {
      event.preventDefault()
      if (!open) show()
      else setActive((a) => Math.min(a + 1, list.length - 1))
      return
    }
    if (event.key === 'ArrowUp' && open) {
      event.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
      return
    }
    if (event.key === 'Enter' && open && active >= 0) {
      event.preventDefault()
      onChoose(list[active])
      hide()
      return
    }
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      hide()
      return
    }
    if (event.key === 'Tab') hide()
    inputProps.onKeyDown(event)
  }

  // Open below when there is room, otherwise above, and never taller than the space there is.
  const spaceBelow = rect ? window.innerHeight - rect.bottom - 6 : 0
  const spaceAbove = rect ? rect.top - 6 : 0
  const below = spaceBelow >= 132 || spaceBelow >= spaceAbove
  const maxHeight = Math.max(72, Math.min(220, below ? spaceBelow : spaceAbove))

  return (
    <div ref={wrapRef} className="group/combo relative flex min-w-0 items-center">
      <input
        {...inputProps}
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        className={`${inputProps.className} pr-5`}
        onKeyDown={onKeyDown}
        onChange={(e) => {
          setTyped(true)
          if (!open) {
            measure()
            setOpen(true)
            setActive(-1)
          }
          inputProps.onChange(e)
        }}
        onBlur={(e) => {
          hide()
          inputProps.onBlur(e)
        }}
      />
      {!disabled && (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Show values"
          className="absolute right-0.5 flex size-[18px] items-center justify-center rounded-[3px] text-faint opacity-0 transition-opacity hover:bg-active hover:text-fg group-hover/combo:opacity-100 group-focus-within/combo:opacity-100"
          onMouseDown={(e) => {
            e.preventDefault()
            if (open) hide()
            else {
              wrapRef.current.querySelector('input')?.focus()
              show()
            }
          }}
        >
          <ChevronDown size={11} />
        </button>
      )}
      {open &&
        rect &&
        createPortal(
          <ul
            ref={listRef}
            role="listbox"
            className="ss-menu fixed z-50 overflow-auto py-1"
            style={{
              left: Math.max(4, Math.min(rect.left, window.innerWidth - Math.max(rect.width, 170) - 4)),
              width: Math.max(rect.width, 170),
              minWidth: 0,
              maxHeight,
              ...(below ? { top: rect.bottom + 2 } : { bottom: window.innerHeight - rect.top + 2 }),
            }}
          >
            {list.map((option, i) => {
              const isGlobal = GLOBAL_KEYWORDS.includes(option) && !options.includes(option)
              return (
                <li
                  key={option}
                  role="option"
                  aria-selected={i === active}
                  data-active={i === active}
                  className={`ss-menu-item cursor-pointer font-mono text-2xs ${isGlobal ? 'text-muted' : ''} ${option === inputProps.value ? 'text-accent-text' : ''}`}
                  onMouseDown={(e) => {
                    e.preventDefault()
                    onChoose(option)
                    hide()
                  }}
                  onMouseEnter={() => setActive(i)}
                >
                  {option}
                </li>
              )
            })}
          </ul>,
          document.body,
        )}
    </div>
  )
}
