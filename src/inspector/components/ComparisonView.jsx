import { useMemo } from 'react'
import { ArrowLeftRight, ArrowRight, Columns2, Crosshair } from 'lucide-react'
import { COMPARE_GROUPS } from '../../shared/constants/properties.js'
import { buildComparison, differenceHeadline, differingProps } from '../../shared/utils/compare.js'
import { useApi } from '../hooks/useWorkspaceApi.js'
import { DifferenceTable } from './DifferenceTable.jsx'
import { ElementPreview } from './ElementPreview.jsx'
import { Empty, ViewHeader } from './ui.jsx'

function PairPicker({ role, selections, value, other, onChange }) {
  return (
    <label className="flex min-w-0 flex-1 items-center gap-1 text-2xs text-muted">
      <span className="font-semibold">{role}</span>
      <select className="ss-select h-6 min-w-0 flex-1" value={value || ''} onChange={(e) => onChange(e.target.value)} aria-label={`Element ${role}`}>
        <option value="" disabled>
          Choose…
        </option>
        {selections.map((s) => (
          <option key={s.id} value={s.id}>
            #{s.index} {s.label}
            {s.id === other ? ' (other side)' : ''}
          </option>
        ))}
      </select>
    </label>
  )
}

function Side({ sel, role }) {
  const api = useApi()
  return (
    <button
      type="button"
      className="flex min-w-0 flex-1 items-center rounded-[5px] px-1.5 py-1 text-left hover:bg-hover"
      style={{ boxShadow: `inset 2px 0 0 ${sel.hue}` }}
      onMouseEnter={() => api.highlight(sel.id)}
      onMouseLeave={() => api.highlight(null)}
      onFocus={() => api.highlight(sel.id)}
      onBlur={() => api.highlight(null)}
      onClick={() => !sel.detached && api.focus(sel.id)}
      title={`Element ${role}: scroll the page to it`}
      data-testid={`compare-${role.toLowerCase()}`}
    >
      <ElementPreview sel={sel} role={role} className="flex-1" />
    </button>
  )
}

/**
 * Two selected elements, compared property by property. Opens on the
 * differences only; the rest is one click away. The comparison is computed
 * from the same live snapshot the inspector shows, so it refreshes as soon as
 * either element changes, whether from here, the inspector, undo or the page.
 */
export function ComparisonView({ selections, pair, picked, mode, group, settings, onBack, onPick, onMode, onGroup, onBulkCopy, onInspect }) {
  const comparison = useMemo(
    () => (pair ? buildComparison(pair[0], pair[1], { mode, group, hidden: settings.hiddenCategories }) : null),
    [pair, mode, group, settings.hiddenCategories],
  )

  if (selections.length < 2) {
    return (
      <>
        <ViewHeader title="Compare" onBack={onBack} />
        <Empty
          icon={Columns2}
          title="Select two elements to compare"
          action={
            <button type="button" className="ss-btn ss-btn-primary h-7" onClick={onInspect}>
              <Crosshair size={13} /> Pick {selections.length ? 'another element' : 'elements'}
            </button>
          }
        >
          {selections.length ? 'One element is selected. Pick a second one on the page.' : 'Pick two elements on the page; their differences show up here.'}
        </Empty>
      </>
    )
  }

  const [a, b] = pair || []
  const choose = (side, id) => {
    const current = picked || [a?.id || null, b?.id || null]
    const next = side === 0 ? [id, current[1] === id ? current[0] : current[1]] : [current[0] === id ? current[1] : current[0], id]
    onPick(next)
  }
  const bulk = comparison ? differingProps(comparison) : []
  const editable = pair && !a.detached && !b.detached
  const groupLabel = COMPARE_GROUPS.find((g) => g.id === group)?.label || 'All'

  return (
    <div data-testid="comparison">
      <ViewHeader title="Compare" onBack={onBack}>
        {pair && (
          <button type="button" className="ss-icon-btn" onClick={() => onPick([b.id, a.id])} title="Swap A and B" aria-label="Swap A and B">
            <ArrowLeftRight size={13} />
          </button>
        )}
      </ViewHeader>

      {selections.length > 2 && (
        <div className="flex items-center gap-2 border-b border-line px-2 py-1.5">
          <PairPicker role="A" selections={selections} value={picked?.[0] ?? a?.id} other={picked?.[1] ?? b?.id} onChange={(id) => choose(0, id)} />
          <PairPicker role="B" selections={selections} value={picked?.[1] ?? b?.id} other={picked?.[0] ?? a?.id} onChange={(id) => choose(1, id)} />
        </div>
      )}

      {!pair ? (
        <Empty icon={Columns2} title="Choose the two elements to compare">
          {selections.length} elements are selected. Pick A and B above; the others stay selected.
        </Empty>
      ) : (
        <>
          <div className="flex items-stretch gap-1 px-1.5 pt-1.5">
            <Side sel={a} role="A" />
            <Side sel={b} role="B" />
          </div>

          <p className="m-0 px-2.5 pb-1 pt-1.5 text-2xs text-muted" data-testid="compare-summary" role="status">
            <strong className={`font-semibold ${comparison.differing ? 'text-fg' : 'text-ok'}`} data-testid="compare-differing">
              {differenceHeadline(comparison.differing)}
            </strong>
            <span className="px-1.5 text-faint" aria-hidden="true">
              ·
            </span>
            <span data-testid="compare-matching">
              {comparison.matching} Matching Propert{comparison.matching === 1 ? 'y' : 'ies'}
            </span>
            <span className="px-1.5 text-faint" aria-hidden="true">
              ·
            </span>
            <span data-testid="compare-total">{comparison.total} compared</span>
          </p>

          <div className="flex flex-wrap items-center gap-1 border-b border-line px-2 pb-1.5">
            <div className="ss-segment" role="group" aria-label="Rows to show">
              <button type="button" aria-pressed={mode === 'diff'} onClick={() => onMode('diff')}>
                Differences Only
              </button>
              <button type="button" aria-pressed={mode === 'all'} onClick={() => onMode('all')}>
                Show All
              </button>
            </div>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Category">
              {COMPARE_GROUPS.map((g) => (
                <button key={g.id} type="button" className="ss-chip" aria-pressed={group === g.id} onClick={() => onGroup(g.id)}>
                  {g.label}
                </button>
              ))}
            </div>
          </div>

          {comparison.rows.length ? (
            <DifferenceTable a={a} b={b} groups={comparison.groups} colorFormat={settings.colorFormat} />
          ) : (
            <div className="px-3 py-4 text-center text-2xs text-muted" data-testid="compare-empty">
              <p className="m-0">
                {group === 'all' ? 'These two elements have the same computed CSS.' : `No differences in ${groupLabel}.`}
              </p>
              <button type="button" className="ss-btn mt-2 h-6 text-2xs" onClick={() => onMode('all')}>
                Show all {comparison.total} properties
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5 px-2 py-1.5">
            <span className="text-2xs text-muted">Copy {bulk.length ? `${bulk.length} differing` : 'differing'}:</span>
            <button
              type="button"
              className="ss-btn h-6 gap-1 px-2 text-2xs"
              disabled={!editable || !bulk.length}
              onClick={() => onBulkCopy(a, b, bulk)}
              aria-label="Copy all differing properties from A to B"
              title="Copy every listed difference from A to B (asks first)"
            >
              A <ArrowRight size={11} aria-hidden="true" /> B
            </button>
            <button
              type="button"
              className="ss-btn h-6 gap-1 px-2 text-2xs"
              disabled={!editable || !bulk.length}
              onClick={() => onBulkCopy(b, a, bulk)}
              aria-label="Copy all differing properties from B to A"
              title="Copy every listed difference from B to A (asks first)"
            >
              B <ArrowRight size={11} aria-hidden="true" /> A
            </button>
          </div>
        </>
      )}
    </div>
  )
}
