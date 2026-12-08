import { ArrowUpFromLine, Copy, FileCode2, Info, LocateFixed, MoreHorizontal, RefreshCw, RotateCcw, X } from 'lucide-react'
import { Menu } from '../../shared/components/Menu.jsx'
import { copyText } from '../../shared/utils/clipboard.js'
import { elementCss } from '../../shared/utils/export.js'
import { useApi } from '../hooks/useWorkspaceApi.js'
import { ConfirmIconButton } from './ConfirmIconButton.jsx'
import { ElementPreview } from './ElementPreview.jsx'
import { SelectionBadge } from './ui.jsx'

function Entry({ sel, active, role, detailsOpen, settings, onActivate, onToggleDetails }) {
  const api = useApi()
  const modified = Object.keys(sel.overrides || {}).length
  const copy = async (mode) => {
    const ok = await copyText(elementCss(sel, mode, { colorFormat: settings.colorFormat, hidden: settings.hiddenCategories }))
    api.toast(ok ? 'CSS copied to the clipboard' : 'Copy failed', ok ? 'info' : 'error')
  }
  return (
    <li
      data-selection={sel.id}
      className={`group relative flex h-[26px] items-center gap-0.5 pr-1 ${active ? 'bg-warm' : 'hover:bg-hover/70'}`}
      onMouseEnter={() => api.highlight(sel.id)}
      onMouseLeave={() => api.highlight(null)}
    >
      {active && <span className="absolute inset-y-0 left-0 w-[2px]" style={{ background: sel.hue }} aria-hidden="true" />}
      <button
        type="button"
        aria-current={active ? 'true' : undefined}
        aria-label={`#${sel.index} ${sel.label}${sel.text ? `, ${sel.text}` : ''}${modified ? `, ${modified} modified` : ''}${sel.detached ? ', no longer on the page' : ''}`}
        title={active ? 'Scroll the page to this element' : 'Inspect this element and scroll to it'}
        onClick={() => onActivate(sel.id, { scrollPage: true })}
        onFocus={() => api.highlight(sel.id)}
        onBlur={() => api.highlight(null)}
        className={`flex h-full min-w-0 flex-1 items-center pl-2 text-left ${sel.detached ? 'opacity-70' : ''}`}
      >
        <ElementPreview sel={sel} role={role} className="flex-1" />
      </button>
      {modified > 0 && (
        <span className="shrink-0 rounded-[3px] bg-st-modified/12 px-1 text-3xs font-semibold tabular-nums text-st-modified" title={`${modified} modified propert${modified === 1 ? 'y' : 'ies'}`}>
          {modified}
        </span>
      )}
      {active && (
        <>
          <button
            type="button"
            className="ss-icon-btn sm"
            aria-expanded={detailsOpen}
            aria-label={`Details of #${sel.index}`}
            title="Element details: selector, size, ancestors"
            onClick={onToggleDetails}
          >
            <Info size={12} />
          </button>
          <Menu
            label={`Actions for #${sel.index}`}
            trigger={({ ref, toggle, open, ...aria }) => (
              <button ref={ref} type="button" className="ss-icon-btn sm" onClick={toggle} title="Element actions" {...aria}>
                <MoreHorizontal size={13} />
              </button>
            )}
            items={[
              { heading: 'Copy' },
              { label: 'Modified CSS', icon: Copy, onSelect: () => copy('modified'), disabled: !modified },
              { label: 'Declaration block', icon: FileCode2, onSelect: () => copy('declared') },
              { label: 'Computed CSS', icon: Copy, onSelect: () => copy('computed') },
              'separator',
              { label: 'Scroll to element', icon: LocateFixed, onSelect: () => api.focus(sel.id), disabled: sel.detached },
              { label: 'Select parent', icon: ArrowUpFromLine, onSelect: () => api.selectAncestor(sel.id, 1), disabled: sel.detached },
              sel.detached && !sel.previousPage && { label: 'Find on page again', icon: RefreshCw, onSelect: () => api.refind(sel.id) },
              { label: 'Reset element', icon: RotateCcw, onSelect: () => api.resetElement(sel.id), disabled: !modified || sel.detached },
            ]}
          />
        </>
      )}
      <span className={active ? 'flex' : 'hidden group-focus-within:flex group-hover:flex'}>
        <ConfirmIconButton
          icon={X}
          className="ss-icon-btn sm"
          label={`Remove #${sel.index} from the selection`}
          confirm={modified > 0}
          confirmLabel={`Discard ${modified} edit${modified > 1 ? 's' : ''}?`}
          onConfirm={() => api.remove(sel.id)}
        />
      </span>
    </li>
  )
}

/**
 * The selected elements, one compact line each: number, tag with class or
 * id, a short piece of text and a remove button. Clicking a line makes it the
 * element the inspector shows and scrolls the page to it; pointing at a line
 * highlights the element on the page. Selections are only ever added here by
 * picking and removed by the user: a new pick never replaces an older one.
 */
export function ElementSelectionList({ selections, activeId, pair, collapsed, detailsOpen, settings, onActivate, onToggleDetails }) {
  const api = useApi()
  if (!selections.length) return null
  const roleOf = (id) => (pair ? (pair[0].id === id ? 'A' : pair[1].id === id ? 'B' : null) : null)

  if (collapsed) {
    return (
      <div className="flex flex-wrap items-center gap-1 border-b border-line px-2 py-1" role="group" aria-label="Selected elements">
        {selections.map((sel) => (
          <button
            key={sel.id}
            type="button"
            data-selection={sel.id}
            aria-current={sel.id === activeId ? 'true' : undefined}
            aria-label={`#${sel.index} ${sel.label}`}
            title={`#${sel.index} ${sel.label}${sel.text ? ` · ${sel.text}` : ''}`}
            onClick={() => onActivate(sel.id, { scrollPage: true })}
            onMouseEnter={() => api.highlight(sel.id)}
            onMouseLeave={() => api.highlight(null)}
            className={`rounded-[5px] p-[2px] ${sel.id === activeId ? 'bg-warm ring-1 ring-line-strong' : 'hover:bg-hover'}`}
          >
            <SelectionBadge sel={sel} />
          </button>
        ))}
      </div>
    )
  }

  return (
    <ul className="m-0 max-h-[112px] list-none overflow-y-auto border-b border-line p-0" aria-label="Selected elements" data-testid="selection-list">
      {selections.map((sel) => (
        <Entry
          key={sel.id}
          sel={sel}
          active={sel.id === activeId}
          role={roleOf(sel.id)}
          detailsOpen={detailsOpen}
          settings={settings}
          onActivate={onActivate}
          onToggleDetails={onToggleDetails}
        />
      ))}
    </ul>
  )
}
