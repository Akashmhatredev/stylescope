import { Fragment, memo, useState } from 'react'
import { ArrowLeft, ArrowRight, Equal, EqualNot } from 'lucide-react'
import { isColorProperty } from '../../shared/constants/properties.js'
import { formatColorsIn } from '../../shared/utils/color.js'
import { useApi } from '../hooks/useWorkspaceApi.js'
import { SelectionBadge } from './ui.jsx'
import { ValueEditor } from './ValueEditor.jsx'

/** One element's value of one property: shows the value, becomes an editor when clicked. */
const Cell = memo(function Cell({ sel, role, prop, label, value, differs, colorFormat }) {
  const api = useApi()
  const [editing, setEditing] = useState(false)
  const override = sel.overrides?.[prop]
  const shown = formatColorsIn(value, colorFormat)
  return (
    <td
      className={`h-[26px] border-b border-line px-0.5 align-middle ${differs ? 'bg-accent/10' : ''}`}
      data-prop={prop}
      data-col={sel.id}
      data-role={role}
      data-diff={differs ? 'true' : undefined}
    >
      {editing && !sel.detached ? (
        <ValueEditor
          prop={prop}
          value={override ?? shown}
          modified={override != null}
          autoFocus
          label={`${label} of element ${role}`}
          onApply={(v, commit) => api.setStyle(sel.id, prop, v, { commit })}
          onReset={() => api.resetProp(sel.id, prop)}
          onDone={() => setEditing(false)}
        />
      ) : (
        <button
          type="button"
          disabled={sel.detached}
          onClick={() => setEditing(true)}
          aria-label={`${label} of element ${role}: ${shown || 'empty'}. Edit`}
          title={sel.detached ? `${value} (no longer on the page; editing is off)` : `${value || 'empty'} · click to edit`}
          className="flex h-[22px] w-full min-w-0 items-center gap-1 rounded-[4px] border border-transparent px-1 text-left font-mono text-2xs hover:border-line-strong hover:bg-raised"
        >
          {isColorProperty(prop) && value && (
            <span className="ss-swatch-bg relative size-3 shrink-0 overflow-hidden rounded-[2px] border border-line-strong" aria-hidden="true">
              <span className="absolute inset-0" style={{ background: value }} />
            </span>
          )}
          <span data-value className={`truncate ${override != null ? 'text-st-modified' : differs ? 'text-fg' : 'text-muted'}`}>
            {shown || '—'}
          </span>
          {override != null && <span className="ml-auto size-1.5 shrink-0 rounded-full bg-st-modified" title="Edited in StyleScope" />}
        </button>
      )}
    </td>
  )
})

/**
 * Property by property, element A next to element B. Every value can be
 * edited in place and a differing value can be copied to the other side.
 */
export function DifferenceTable({ a, b, groups, colorFormat }) {
  const api = useApi()
  const editable = !a.detached && !b.detached

  const copy = async (from, to, row, direction) => {
    const result = await api.copyStyles(from.id, to.id, [row.prop])
    if (result?.count) api.toast(`${row.label} copied ${direction}`)
    else if (result) api.toast(result.skipped?.length ? `${row.label} cannot be copied as one value` : 'Already the same', result.skipped?.length ? 'error' : 'info')
  }

  return (
    <table className="w-full table-fixed border-separate border-spacing-0 text-2xs" aria-label={`CSS of element A (#${a.index}) and element B (#${b.index})`} data-testid="difference-table">
      <colgroup>
        <col style={{ width: '29%' }} />
        <col />
        <col style={{ width: 42 }} />
        <col />
      </colgroup>
      <thead>
        <tr className="text-left text-3xs text-muted">
          <th scope="col" className="sticky top-0 z-10 border-b border-line bg-panel px-2.5 py-1 font-medium">
            Property
          </th>
          <th scope="col" className="sticky top-0 z-10 border-b border-line bg-panel px-1.5 py-1 font-medium">
            <span className="inline-flex items-center gap-1">
              A <SelectionBadge sel={a} size="sm" />
            </span>
          </th>
          <th scope="col" className="sticky top-0 z-10 border-b border-line bg-panel py-1 text-center font-medium">
            <span className="ss-sr">Status and copy</span>
          </th>
          <th scope="col" className="sticky top-0 z-10 border-b border-line bg-panel px-1.5 py-1 font-medium">
            <span className="inline-flex items-center gap-1">
              B <SelectionBadge sel={b} size="sm" />
            </span>
          </th>
        </tr>
      </thead>
      <tbody>
        {groups.map((group) => (
          <Fragment key={group.id}>
            <tr>
              <td colSpan={4} className="border-b border-line px-2.5 pb-0.5 pt-2 text-3xs font-semibold uppercase tracking-[0.08em] text-muted">
                {group.label}
              </td>
            </tr>
            {group.rows.map((row) => (
              <tr key={row.prop} data-row={row.prop} data-same={row.same ? 'true' : 'false'} className="group/crow">
                <th scope="row" className="h-[26px] border-b border-line pl-2.5 pr-1 text-left font-normal" title={row.prop}>
                  <span className={`block truncate ${row.same ? 'text-muted' : 'text-fg'}`}>{row.label}</span>
                </th>
                <Cell sel={a} role="A" prop={row.prop} label={row.label} value={row.a} differs={!row.same} colorFormat={colorFormat} />
                <td className="border-b border-line p-0 text-center align-middle">
                  {row.same ? (
                    <span
                      className={`inline-flex ${row.follows ? 'text-muted' : 'text-ok'}`}
                      title={row.follows ? 'Not set on either element: both use the initial value, which follows each element’s text colour' : 'Matches'}
                    >
                      <Equal size={11} aria-hidden="true" />
                      <span className="ss-sr">{row.follows ? 'Matches (not set on either element)' : 'Matches'}</span>
                    </span>
                  ) : (
                    <>
                      <span className="inline-flex text-accent-text group-focus-within/crow:hidden group-hover/crow:hidden" title="Different">
                        <EqualNot size={11} aria-hidden="true" />
                        <span className="ss-sr">Different</span>
                      </span>
                      <span className="hidden items-center justify-center group-focus-within/crow:inline-flex group-hover/crow:inline-flex">
                        <button
                          type="button"
                          className="ss-icon-btn sm"
                          disabled={!editable || !row.a}
                          onClick={() => copy(a, b, row, 'A → B')}
                          aria-label={`Copy ${row.label} from A to B`}
                          title={`Copy A’s ${row.label} to B`}
                        >
                          <ArrowRight size={11} />
                        </button>
                        <button
                          type="button"
                          className="ss-icon-btn sm"
                          disabled={!editable || !row.b}
                          onClick={() => copy(b, a, row, 'B → A')}
                          aria-label={`Copy ${row.label} from B to A`}
                          title={`Copy B’s ${row.label} to A`}
                        >
                          <ArrowLeft size={11} />
                        </button>
                      </span>
                    </>
                  )}
                </td>
                <Cell sel={b} role="B" prop={row.prop} label={row.label} value={row.b} differs={!row.same} colorFormat={colorFormat} />
              </tr>
            ))}
          </Fragment>
        ))}
      </tbody>
    </table>
  )
}
