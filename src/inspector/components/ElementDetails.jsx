import { Copy, CornerLeftUp, TriangleAlert } from 'lucide-react'
import { ELEMENT_KINDS, kindOf } from '../../shared/constants/properties.js'
import { copyText } from '../../shared/utils/clipboard.js'
import { useApi } from '../hooks/useWorkspaceApi.js'

function Meta({ label, children }) {
  return (
    <div className="flex items-baseline gap-2 py-[2px] text-2xs">
      <dt className="w-[62px] shrink-0 text-muted">{label}</dt>
      <dd className="m-0 min-w-0 flex-1 break-words text-fg">{children}</dd>
    </div>
  )
}

/** Element metadata, shown only when asked for: selector, box, ancestors, and what could not be read. */
export function ElementDetails({ sel }) {
  const api = useApi()
  const edits = Object.keys(sel.overrides || {}).length
  const copySelector = async () => {
    const ok = await copyText(sel.selector)
    api.toast(ok ? 'Selector copied' : 'Copy failed', ok ? 'info' : 'error')
  }
  return (
    <div className="border-b border-line bg-sunken/60 px-2.5 py-1.5" data-testid="element-details">
      <dl className="m-0">
        <Meta label="Selector">
          <span className="flex items-start gap-1">
            <code className="min-w-0 flex-1 break-all font-mono text-3xs">
              {sel.hostChain?.length ? `${sel.hostChain.join(' › ')} › ` : ''}
              {sel.selector}
            </code>
            <button type="button" className="ss-icon-btn sm -my-0.5" onClick={copySelector} aria-label="Copy selector" title="Copy selector">
              <Copy size={11} />
            </button>
          </span>
        </Meta>
        <Meta label="Shown as">{ELEMENT_KINDS[kindOf(sel)].label}</Meta>
        <Meta label="Box">{sel.rect ? `${sel.rect.width} × ${sel.rect.height} px at ${sel.rect.x}, ${sel.rect.y}` : '—'}</Meta>
        {sel.classes?.length > 0 && (
          <Meta label="Classes">
            <span className="flex flex-wrap gap-1">
              {sel.classes.map((c) => (
                <code key={c} className="rounded-[3px] bg-raised px-1 font-mono text-3xs text-syn-class">
                  .{c}
                </code>
              ))}
            </span>
          </Meta>
        )}
        <Meta label="Children">{sel.childCount ?? 0}</Meta>
        <Meta label="Edits">
          {edits} modified · {sel.history?.undo?.length || 0} in history
        </Meta>
        {sel.textSelection && <Meta label="Selected text">“{sel.textSelection}”</Meta>}
      </dl>

      {sel.ancestors?.length > 0 && (
        <div className="mt-1">
          <div className="text-2xs text-muted">Ancestors (inherited values come from these)</div>
          <ol className="m-0 mt-0.5 list-none p-0">
            {sel.ancestors.slice(0, 6).map((a) => (
              <li key={a.depth} className="group flex items-center gap-1 rounded-[3px] py-[1px] hover:bg-hover" style={{ paddingLeft: Math.min(a.depth - 1, 5) * 6 }}>
                <CornerLeftUp size={10} className="shrink-0 text-faint" aria-hidden="true" />
                <code className="min-w-0 flex-1 truncate font-mono text-3xs text-muted" title={a.label}>
                  {a.label}
                </code>
                <button
                  type="button"
                  disabled={sel.detached}
                  className="shrink-0 rounded-[3px] px-1.5 text-3xs text-accent-text hover:bg-active disabled:opacity-40"
                  onClick={() => api.selectAncestor(sel.id, a.depth)}
                  aria-label={`Inspect ancestor ${a.label}`}
                >
                  Inspect
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}

      {sel.limits?.length > 0 && (
        <div className="mt-1.5 flex items-start gap-1.5 text-3xs text-st-unknown">
          <TriangleAlert size={11} className="mt-px shrink-0" aria-hidden="true" />
          <ul className="m-0 list-none space-y-0.5 p-0">
            {sel.limits.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
