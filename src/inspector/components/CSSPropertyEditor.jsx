import { memo, useCallback, useState } from 'react'
import { ArrowUpRight, Copy, RotateCcw } from 'lucide-react'
import { STATUS, labelFor } from '../../shared/constants/properties.js'
import { formatColorsIn } from '../../shared/utils/color.js'
import { copyText } from '../../shared/utils/clipboard.js'
import { propertyLine } from '../../shared/utils/export.js'
import { sourceHint } from '../../shared/utils/source.js'
import { useApi } from '../hooks/useWorkspaceApi.js'
import { STATUS_STYLE, StatusChip } from './ui.jsx'
import { ValueEditor } from './ValueEditor.jsx'

const NAME_TONE = {
  modified: 'text-st-modified',
  declared: 'text-fg',
  inline: 'text-fg',
  inherited: 'text-fg',
  ua: 'text-muted',
  initial: 'text-muted',
  computed: 'text-muted',
  unknown: 'text-muted',
}

const VALUE_TONE = { ua: 'muted', initial: 'muted', computed: 'muted', unknown: 'muted' }

/** Cheap identity for memo: what the row actually renders from `info`. */
export function infoKey(info) {
  if (!info) return ''
  return [info.s, info.v, info.mixed, info.src?.sel, info.src?.val, info.src?.sheet, info.ov?.length, info.inh?.label, info.inh?.depth, info.inh?.kind].join('|')
}

/**
 * One property: its name, a live editor for its value, where the value comes
 * from at a glance, and (on demand) the full source: winning declaration,
 * what it overrode, or the ancestor it is inherited from.
 */
export const CSSPropertyEditor = memo(
  function CSSPropertyEditor({ selId, prop, info, override, original, detached, colorFormat, limits }) {
    const api = useApi()
    const [open, setOpen] = useState(false)
    const status = override != null ? 'modified' : info?.s || 'computed'
    const style = STATUS_STYLE[status] || STATUS_STYLE.computed
    const computed = info?.v ?? ''
    const display = override ?? formatColorsIn(computed, colorFormat)
    const hint = sourceHint(info, override)
    const name = labelFor(prop)

    const onApply = useCallback((value, commit) => api.setStyle(selId, prop, value, { commit }), [api, selId, prop])
    const onReset = useCallback(() => api.resetProp(selId, prop), [api, selId, prop])
    const copy = async () => {
      const ok = await copyText(propertyLine(prop, override ?? formatColorsIn(computed, colorFormat)))
      api.toast(ok ? `Copied ${prop}` : 'Copy failed', ok ? 'info' : 'error')
    }

    return (
      <div className={`group/row relative ${open ? 'bg-sunken/70' : ''}`} data-prop={prop} data-status={status}>
        <div className="flex h-[26px] items-center gap-1 pl-2.5 pr-1 hover:bg-hover/70">
          <span
            className={`absolute bottom-[7px] left-[3px] top-[7px] w-[2px] rounded ${style.bg} ${status === 'initial' || status === 'computed' || status === 'ua' ? 'opacity-35' : ''}`}
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            title={`${prop} · ${STATUS[status]?.label}. Show where this value comes from.`}
            className="w-[38%] min-w-[92px] max-w-[150px] shrink-0 truncate rounded-[3px] text-left text-2xs hover:underline"
          >
            <span className={NAME_TONE[status]}>{name}</span>
          </button>
          <ValueEditor
            prop={prop}
            value={display}
            modified={override != null}
            disabled={detached}
            tone={VALUE_TONE[status] || 'fg'}
            placeholder={info?.mixed ? 'mixed (sides differ)' : ''}
            onApply={onApply}
            onReset={onReset}
            label={prop}
            quietUnits
          />
          {hint && (
            <span
              data-hint={hint.kind}
              title={hint.title}
              className={`max-w-[86px] shrink-0 truncate font-mono text-3xs group-focus-within/row:hidden group-hover/row:hidden ${hint.kind === 'inherited' ? 'text-st-inherited' : 'text-faint'}`}
            >
              {hint.text}
            </span>
          )}
          <div className="hidden shrink-0 items-center group-focus-within/row:flex group-hover/row:flex">
            <button type="button" className="ss-icon-btn sm" onClick={copy} title={`Copy ${prop}`} aria-label={`Copy ${prop}`}>
              <Copy size={11} />
            </button>
            <button
              type="button"
              className="ss-icon-btn sm"
              onClick={onReset}
              disabled={override == null || detached}
              title={override != null ? `Reset ${prop}` : 'Not modified'}
              aria-label={`Reset ${prop}`}
            >
              <RotateCcw size={11} />
            </button>
          </div>
        </div>
        {open && (
          <PropertyDetails
            selId={selId}
            prop={prop}
            info={info}
            status={status}
            override={override}
            original={original}
            colorFormat={colorFormat}
            limits={limits}
          />
        )}
      </div>
    )
  },
  (a, b) =>
    a.selId === b.selId &&
    a.prop === b.prop &&
    a.override === b.override &&
    a.original === b.original &&
    a.detached === b.detached &&
    a.colorFormat === b.colorFormat &&
    a.limits === b.limits &&
    infoKey(a.info) === infoKey(b.info),
)

function Row({ label, children }) {
  return (
    <div className="flex gap-2">
      <span className="w-[58px] shrink-0 text-muted">{label}</span>
      <div className="min-w-0 flex-1 break-words font-mono text-fg">{children}</div>
    </div>
  )
}

export function DeclarationView({ decl, prop, overridden }) {
  const lines = decl.part && decl.longhands ? Object.entries(decl.longhands) : [[prop, decl.val]]
  return (
    <div className={`rounded-[4px] border border-line bg-raised px-2 py-1.5 font-mono text-2xs ${overridden ? 'opacity-80' : ''}`}>
      <div className="mb-0.5 flex items-center justify-between gap-2 font-sans text-3xs text-muted">
        <span className="truncate" title={decl.href || decl.sheet}>
          {decl.sheet}
          {decl.media ? ` · ${decl.media}` : ''}
          {decl.layer ? ` · @layer ${decl.layer}` : ''}
        </span>
        {!decl.inline && !decl.mod && decl.spec && <span title="Specificity (id, class, type)">({decl.spec.join(',')})</span>}
      </div>
      <div className="truncate text-syn-class" title={decl.sel}>
        {decl.sel} <span className="text-muted">{'{'}</span>
      </div>
      {lines.map(([name, value]) => (
        <div key={name} className={`truncate pl-3 ${overridden ? 'line-through decoration-danger/60' : ''}`} title={`${name}: ${value}`}>
          <span className="text-st-declared">{name}</span>
          <span className="text-muted">: </span>
          <span className="text-fg">{value}</span>
          {decl.imp && <span className="text-danger"> !important</span>}
          <span className="text-muted">;</span>
        </div>
      ))}
      <div className="text-muted">{'}'}</div>
      {decl.why && <div className="mt-1 font-sans text-3xs text-st-unknown">{decl.why}</div>}
      {decl.cond && <div className="mt-1 font-sans text-3xs text-warn">Inside @container / @scope: StyleScope cannot confirm the condition matches right now.</div>}
    </div>
  )
}

function InheritedView({ selId, inh, prop }) {
  const api = useApi()
  const where = inh.depth === 1 ? 'parent' : `${inh.depth} levels up`
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 text-muted">
          Inherited from <code className="font-mono text-st-inherited">{inh.label}</code> <span>({where})</span>
        </span>
        <button type="button" className="ss-btn h-[22px] shrink-0 px-2 text-2xs" onClick={() => api.selectAncestor(selId, inh.depth)} title="Add that ancestor to the selection">
          Inspect it <ArrowUpRight size={11} />
        </button>
      </div>
      {inh.kind === 'declared' && inh.decl && <DeclarationView decl={inh.decl} prop={prop} />}
      {inh.kind === 'modified' && <p className="text-st-modified">Comes from your StyleScope edit on that element: {inh.decl?.val}</p>}
      {inh.kind === 'ua' && <p className="text-muted">That ancestor gets it from the browser&apos;s default stylesheet (or a stylesheet StyleScope cannot read).</p>}
      {inh.kind === 'default' && <p className="text-muted">No rule sets it anywhere up the tree: this is the browser default at the document root.</p>}
    </div>
  )
}

function PropertyDetails({ selId, prop, info, status, override, original, colorFormat, limits }) {
  const computed = info?.v ?? ''
  const ov = info?.ov || []
  return (
    <div className="mx-2 mb-1.5 mt-0.5 space-y-2 rounded-[5px] border border-line bg-panel px-2.5 py-2 text-2xs" data-testid="property-source">
      <div className="flex flex-wrap items-center gap-2">
        <StatusChip status={status} />
        <code className="font-mono text-muted">{prop}</code>
      </div>
      <p className="text-muted">{STATUS[status]?.description}</p>
      {override != null && (
        <Row label="Change">
          <span className="text-muted">{formatColorsIn(original ?? '', colorFormat) || '—'}</span>
          <span className="px-1 text-muted">→</span>
          <span className="text-st-modified">{override}</span>
        </Row>
      )}
      {info?.src && status !== 'modified' && status !== 'inherited' && (
        <div>
          <div className="mb-1 text-muted">{info.part ? 'Winning declaration (partial: only some longhands)' : 'Winning declaration'}</div>
          <DeclarationView decl={info.src} prop={prop} />
        </div>
      )}
      {status === 'inherited' && info?.src && (
        <div>
          <div className="mb-1 text-muted">Declared as</div>
          <DeclarationView decl={info.src} prop={prop} />
        </div>
      )}
      {info?.inh && <InheritedView selId={selId} inh={info.inh} prop={prop} />}
      {ov.length > 0 && (
        <div>
          <div className="mb-1 text-muted">
            {status === 'modified' ? 'Page declarations your edit overrides' : 'Overridden declarations'} ({ov.length})
          </div>
          <div className="space-y-1">
            {ov.map((d, i) => (
              <DeclarationView key={i} decl={d} prop={prop} overridden />
            ))}
          </div>
        </div>
      )}
      {status === 'unknown' && limits?.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-4 text-st-unknown">
          {limits.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
      <Row label="Computed">{computed || <span className="text-muted">empty (shorthand sides differ)</span>}</Row>
    </div>
  )
}
