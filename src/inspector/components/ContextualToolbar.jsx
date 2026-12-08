import {
  ArrowLeftRight,
  ChevronsUpDown,
  Columns2,
  Copy,
  Crosshair,
  Download,
  ExternalLink,
  FileCode2,
  FileJson,
  History,
  Link2Off,
  Minus,
  MoreHorizontal,
  PanelRight,
  PictureInPicture2,
  Redo2,
  RefreshCw,
  RotateCcw,
  Settings2,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import { LogoMark } from '../../shared/components/Logo.jsx'
import { Menu } from '../../shared/components/Menu.jsx'
import { HOST } from '../hooks/useHost.js'
import { useApi } from '../hooks/useWorkspaceApi.js'

/**
 * The one bar the inspector always shows: inspect mode, how many elements
 * are selected, and whatever the current state calls for. Compare appears
 * with a second selection, undo and redo once there is history, reset once
 * something is modified. Everything else is behind "More".
 */
export function ContextualToolbar({
  snapshot,
  connected,
  canInspect = true,
  view,
  setView,
  active,
  canCompare,
  promoteCompare,
  listCollapsed,
  panelSide,
  pinned,
  dragProps,
  onInspect,
  onCompare,
  onToggleList,
  onExport,
  onClear,
  onMinimize,
  onClose,
  onDock,
  onFloat,
  onPopOut,
  onFocusPage,
}) {
  const api = useApi()
  const selections = snapshot?.selections || []
  const live = selections.filter((s) => !s.detached)
  const inspecting = connected && !!snapshot?.inspecting
  const canUndo = connected && live.some((s) => s.history?.undo?.length)
  const canRedo = connected && live.some((s) => s.history?.redo?.length)
  const modifiedTotal = selections.reduce((n, s) => n + Object.keys(s.overrides || {}).length, 0)
  const detached = selections.length - live.length
  const activeEdits = active ? Object.keys(active.overrides || {}).length : 0

  return (
    <header className={`flex h-9 shrink-0 items-center gap-1 border-b border-line px-1.5 ${HOST.floating ? 'ss-drag' : ''}`} {...dragProps} data-testid="toolbar">
      <span className="flex shrink-0 items-center" title={HOST.floating ? 'StyleScope · drag to move' : 'StyleScope'}>
        <LogoMark size={16} />
      </span>
      <button
        type="button"
        onClick={onInspect}
        disabled={!canInspect}
        aria-pressed={inspecting}
        title={inspecting ? 'Stop inspecting (Esc)' : 'Inspect: click elements on the page to select them (Alt+Shift+S)'}
        className={`ss-btn h-6 gap-1 px-1.5 text-2xs ${inspecting ? 'border-accent/50 bg-accent/14 text-accent-text' : ''}`}
      >
        <Crosshair size={12} className={inspecting ? 'animate-[spin_6s_linear_infinite] motion-reduce:animate-none' : ''} />
        Inspect
      </button>
      {selections.length > 0 && (
        <button
          type="button"
          onClick={onToggleList}
          aria-expanded={!listCollapsed}
          aria-label={`${selections.length} element${selections.length === 1 ? '' : 's'} selected${modifiedTotal ? `, ${modifiedTotal} modified properties` : ''}. ${listCollapsed ? 'Show' : 'Hide'} the list`}
          title={`${selections.length} selected${modifiedTotal ? ` · ${modifiedTotal} modified` : ''}`}
          data-testid="selection-count"
          className="inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-[5px] border border-line-strong px-1 text-2xs font-semibold tabular-nums text-fg hover:bg-active"
        >
          {selections.length}
        </button>
      )}
      {canCompare && (
        <button
          type="button"
          onClick={onCompare}
          aria-pressed={view === 'compare'}
          title={view === 'compare' ? 'Back to the inspector' : selections.length === 2 ? 'Compare the two selected elements' : 'Compare two of the selected elements'}
          className={`ss-btn h-6 gap-1 px-1.5 text-2xs ${view === 'compare' ? 'border-accent/50 bg-accent/14 text-accent-text' : promoteCompare ? 'ss-btn-primary' : ''}`}
        >
          <Columns2 size={12} />
          Compare
        </button>
      )}
      <div className="min-w-0 flex-1" />
      <div className="flex shrink-0 items-center">
      {(canUndo || canRedo) && (
        <>
          <button type="button" className="ss-icon-btn" disabled={!canUndo} onClick={() => api.undo()} title="Undo the last edit (⌘/Ctrl+Z)" aria-label="Undo">
            <Undo2 size={13} />
          </button>
          <button type="button" className="ss-icon-btn" disabled={!canRedo} onClick={() => api.redo()} title="Redo (⌘/Ctrl+Shift+Z)" aria-label="Redo">
            <Redo2 size={13} />
          </button>
        </>
      )}
      {modifiedTotal > 0 && (
        <Menu
          label="Reset"
          trigger={({ ref, toggle, open, ...aria }) => (
            <button ref={ref} type="button" className="ss-icon-btn" onClick={toggle} disabled={!connected} title="Reset edits" {...aria}>
              <RotateCcw size={13} />
            </button>
          )}
          items={[
            {
              label: active ? `Reset #${active.index} ${active.label}` : 'Reset this element',
              icon: RotateCcw,
              disabled: !active || !activeEdits || active.detached,
              hint: activeEdits ? `${activeEdits}` : undefined,
              onSelect: () => api.resetElement(active.id),
            },
            { label: 'Reset all elements', icon: RotateCcw, onSelect: () => api.resetAll(), hint: `${modifiedTotal}` },
          ]}
        />
      )}
      <Menu
        label="More actions"
        trigger={({ ref, toggle, open, ...aria }) => (
          <button ref={ref} type="button" className="ss-icon-btn" onClick={toggle} title="More actions" {...aria}>
            <MoreHorizontal size={14} />
          </button>
        )}
        items={[
          { heading: 'Copy' },
          { label: 'Modified CSS', icon: Copy, onSelect: () => onExport('copy', 'modified'), disabled: !modifiedTotal },
          { label: 'Declaration blocks', icon: FileCode2, onSelect: () => onExport('copy', 'declared'), disabled: !selections.length },
          { label: 'Computed CSS', icon: Copy, onSelect: () => onExport('copy', 'computed'), disabled: !selections.length },
          { heading: 'Export' },
          { label: 'Selected elements as CSS', icon: Download, onSelect: () => onExport('download', 'declared'), disabled: !selections.length },
          { label: 'Modified CSS file', icon: Download, onSelect: () => onExport('download', 'modified'), disabled: !modifiedTotal },
          { label: 'Inspection data as JSON', icon: FileJson, onSelect: () => onExport('download', 'json'), disabled: !selections.length },
          'separator',
          { label: 'History', icon: History, onSelect: () => setView('history') },
          { label: 'Settings', icon: Settings2, onSelect: () => setView('settings') },
          { label: 'Re-read styles', icon: RefreshCw, onSelect: () => api.refresh(), disabled: !connected || !selections.length },
          detached > 0 && { label: `Remove ${detached} detached`, icon: Link2Off, onSelect: () => api.removeDetached() },
          'separator',
          HOST.kind === 'page' && {
            label: panelSide === 'left' ? 'Move to the right side' : 'Move to the left side',
            icon: ArrowLeftRight,
            onSelect: () => api.setPanel({ dock: panelSide === 'left' ? 'right' : 'left' }),
          },
          HOST.kind === 'page' && { label: 'Dock in the side panel', icon: PanelRight, onSelect: onDock },
          HOST.kind === 'side' && { label: 'Float over the page', icon: ChevronsUpDown, onSelect: onFloat, disabled: !connected },
          HOST.kind === 'window' ? { label: 'Go to the inspected tab', icon: ExternalLink, onSelect: onFocusPage } : { label: 'Open in a window', icon: PictureInPicture2, onSelect: onPopOut },
          'separator',
          { label: 'Clear all selections', icon: Trash2, danger: true, onSelect: onClear, disabled: !selections.length || !connected },
        ]}
      />
      {HOST.floating && (
        <>
          <button type="button" className="ss-icon-btn" onClick={onMinimize} title="Minimize" aria-label="Minimize the inspector">
            <Minus size={13} />
          </button>
          <button type="button" className="ss-icon-btn" onClick={onClose} title="Close (selections and edits are kept)" aria-label="Close the inspector. Selections and edits are kept.">
            <X size={13} />
          </button>
        </>
      )}
      </div>
      {pinned && <span className="ss-sr">Inspecting another tab</span>}
    </header>
  )
}

/** The inspector reduced to a pill: still shows inspect mode and the selection count, one click from full size. */
export function MiniBar({ snapshot, dragProps, onInspect, onExpand, onClose }) {
  const selections = snapshot?.selections || []
  const inspecting = !!snapshot?.inspecting
  const modified = selections.reduce((n, s) => n + Object.keys(s.overrides || {}).length, 0)
  return (
    <div className="ss-drag flex h-9 items-center gap-1 px-1.5" {...dragProps} data-testid="minibar">
      <span className="flex shrink-0 items-center" title="StyleScope · drag to move">
        <LogoMark size={16} />
      </span>
      <button
        type="button"
        onClick={onInspect}
        aria-pressed={inspecting}
        title={inspecting ? 'Stop inspecting' : 'Inspect elements'}
        aria-label={inspecting ? 'Stop inspecting' : 'Inspect elements'}
        className="ss-icon-btn"
      >
        <Crosshair size={13} />
      </button>
      <button type="button" onClick={onExpand} className="min-w-0 flex-1 truncate rounded-[5px] px-1.5 py-1 text-left text-2xs text-fg hover:bg-active" title="Expand the inspector">
        <span className="font-semibold tabular-nums">{selections.length}</span> selected
        {modified > 0 && <span className="text-st-modified"> · {modified} edited</span>}
      </button>
      <button type="button" className="ss-icon-btn" onClick={onExpand} title="Expand" aria-label="Expand the inspector">
        <ChevronsUpDown size={13} />
      </button>
      <button type="button" className="ss-icon-btn" onClick={onClose} title="Close (selections and edits are kept)" aria-label="Close the inspector. Selections and edits are kept.">
        <X size={13} />
      </button>
    </div>
  )
}
