import { useEffect, useMemo, useState } from 'react'
import { ChevronsDownUp, ChevronsUpDown, Crosshair, Link2Off, Plus, Search, X } from 'lucide-react'
import { ALL_PROPERTIES, CATEGORIES, PROPERTY_NAME_RE, labelFor, primaryProps } from '../../shared/constants/properties.js'
import { useApi } from '../hooks/useWorkspaceApi.js'
import { AdvancedCSSInspector } from './AdvancedCSSInspector.jsx'
import { ElementDetails } from './ElementDetails.jsx'
import { PrimaryInspector } from './PrimaryInspector.jsx'

const ALL_SET = new Set(ALL_PROPERTIES)

let cachedNames = null
/** Every CSS property this browser knows, for "search any property". */
function allPropertyNames() {
  if (!cachedNames) {
    const style = document.documentElement.style
    const names = new Set()
    for (const key in style) {
      if (typeof style[key] !== 'string' || /^\d/.test(key) || key === 'cssText' || key === 'cssFloat') continue
      names.add(key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`).replace(/^webkit-/, '-webkit-'))
    }
    cachedNames = [...names].sort()
  }
  return cachedNames
}

export function matchesQuery(sel, prop, q) {
  if (!q) return true
  const info = sel.props?.[prop]
  const override = sel.overrides?.[prop]
  return (
    prop.includes(q) ||
    labelFor(prop).toLowerCase().includes(q) ||
    (info?.v || '').toLowerCase().includes(q) ||
    (override || '').toLowerCase().includes(q)
  )
}

/**
 * The CSS of one selected element. The pinned properties are always open;
 * the rest sits in collapsed categories. Search covers every property the
 * browser has: one that is not listed can be added from the results.
 */
export function ElementInspector({ sel, settings, openCats, onOpenCats, detailsOpen, reveal, searchRef }) {
  const api = useApi()
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()

  const { primary, groups } = useMemo(() => {
    const pinned = primaryProps(sel)
    const pinnedSet = new Set(pinned)
    const hidden = settings.hiddenCategories || []
    const out = []
    for (const category of CATEGORIES) {
      if (hidden.includes(category.id)) continue
      const props = category.props.filter((p) => !pinnedSet.has(p) && matchesQuery(sel, p, q))
      if (props.length) out.push({ category, props })
    }
    // Properties outside the catalogue: added through search or edited.
    const extra = Object.keys(sel.props || {})
      .filter((p) => !ALL_SET.has(p))
      .concat(Object.keys(sel.overrides || {}).filter((p) => !ALL_SET.has(p) && !sel.props?.[p]))
      .filter((p) => matchesQuery(sel, p, q))
    if (extra.length) out.push({ category: { id: 'other', label: 'Other properties' }, props: extra })
    return { primary: pinned.filter((p) => matchesQuery(sel, p, q)), groups: out }
  }, [sel, q, settings.hiddenCategories])

  // Properties the browser has that are not listed yet, offered while searching.
  const addable = useMemo(() => {
    if (q.length < 2 || sel.detached) return []
    const shown = new Set([...ALL_PROPERTIES, ...Object.keys(sel.props || {})])
    const wanted = q.replace(/\s+/g, '-')
    const found = allPropertyNames()
      .filter((name) => name.includes(wanted) && !shown.has(name))
      .sort((a, b) => Number(b.startsWith(wanted)) - Number(a.startsWith(wanted)) || a.length - b.length)
      .slice(0, 6)
    const raw = query.trim()
    if (raw.startsWith('--') && PROPERTY_NAME_RE.test(raw) && !shown.has(raw)) found.unshift(raw)
    return found
  }, [q, query, sel.props, sel.detached])

  const allIds = groups.map((g) => g.category.id)
  const allOpen = allIds.length > 0 && allIds.every((id) => openCats[id])
  const toggle = (id) => onOpenCats({ ...openCats, [id]: !openCats[id] })
  const setAll = (open) => onOpenCats(open ? Object.fromEntries([...CATEGORIES.map((c) => c.id), 'other'].map((id) => [id, true])) : {})

  // "Show typography", "Inspect advanced typography": open the category and bring it into view.
  useEffect(() => {
    if (!reveal?.category) return
    setQuery('')
    const timer = setTimeout(() => {
      const node = document.querySelector(`[data-category="${reveal.category}"]`) || document.querySelector('[data-category="primary"]')
      node?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
      node?.querySelector('button')?.focus({ preventScroll: true })
    }, 60)
    return () => clearTimeout(timer)
  }, [reveal])

  const add = async (name) => {
    const result = await api.watch(sel.id, name)
    if (result) {
      onOpenCats({ ...openCats, other: true })
      setQuery(name)
    }
  }

  const nothing = !primary.length && !groups.length

  return (
    <div data-testid="element-inspector" data-selection={sel.id}>
      {detailsOpen && <ElementDetails sel={sel} />}
      {sel.detached && (
        <div className="flex items-start gap-2 border-b border-line bg-danger/6 px-2.5 py-1.5 text-2xs text-muted" role="status">
          <Link2Off size={12} className="mt-px shrink-0 text-danger" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            {sel.previousPage
              ? 'Selected on a previous page. These are the last values read there; editing is off.'
              : 'This element left the page (removed or re-rendered). Showing its last known values; editing is off until it is found again.'}
          </div>
          {!sel.previousPage && (
            <button type="button" className="ss-btn h-[22px] px-2 text-2xs" onClick={() => api.refind(sel.id)}>
              <Crosshair size={11} /> Find again
            </button>
          )}
        </div>
      )}

      <div className="flex items-center gap-1 px-1.5 py-1">
        <label className="relative flex min-w-0 flex-1 items-center">
          <Search size={12} className="pointer-events-none absolute left-2 text-faint" aria-hidden="true" />
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && query) {
                e.stopPropagation()
                setQuery('')
              }
            }}
            placeholder="Search any CSS property"
            aria-label="Search CSS properties"
            className="ss-field h-6 w-full pl-6 pr-6 text-2xs"
          />
          {query && (
            <button type="button" className="absolute right-1 rounded p-0.5 text-muted hover:text-fg" onClick={() => setQuery('')} aria-label="Clear search">
              <X size={11} />
            </button>
          )}
        </label>
        <button
          type="button"
          className="ss-btn h-6 gap-1 px-1.5 text-2xs text-muted"
          onClick={() => setAll(!allOpen)}
          aria-pressed={allOpen}
          title={allOpen ? 'Collapse every category' : 'Expand every category'}
        >
          {allOpen ? <ChevronsDownUp size={12} /> : <ChevronsUpDown size={12} />}
          {allOpen ? 'Collapse All' : 'Show All'}
        </button>
      </div>

      {!sel.props ? (
        <p className="px-3 py-3 text-2xs text-muted">Reading styles…</p>
      ) : (
        <>
          <PrimaryInspector sel={sel} props={primary} colorFormat={settings.colorFormat} />
          <AdvancedCSSInspector sel={sel} groups={groups} openCats={openCats} forceOpen={!!q} onToggle={toggle} colorFormat={settings.colorFormat} />
          {addable.length > 0 && (
            <section className="border-t border-line px-2 py-1.5" aria-label="Other CSS properties">
              <div className="mb-1 text-3xs text-muted">Not listed yet. Add to this element:</div>
              <div className="flex flex-wrap gap-1">
                {addable.map((name) => (
                  <button key={name} type="button" className="ss-chip font-mono" onClick={() => add(name)}>
                    <Plus size={10} /> {name}
                  </button>
                ))}
              </div>
            </section>
          )}
          {nothing && !addable.length && <p className="px-3 py-3 text-2xs text-muted">No property matches “{query}”.</p>}
        </>
      )}
    </div>
  )
}
