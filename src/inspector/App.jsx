import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Crosshair, ExternalLink, MousePointerClick } from 'lucide-react'
import { MSG, UI_PORT } from '../shared/constants/messages.js'
import { useSettings } from '../shared/hooks/useSettings.js'
import { useTabState } from '../shared/hooks/useTabState.js'
import { useTheme } from '../shared/hooks/useTheme.js'
import { sendToTab } from '../shared/services/messaging.js'
import { ensureInjected, focusTab, popOutWorkspace, requestSiteAccess } from '../shared/services/tabs.js'
import { copyText, downloadText } from '../shared/utils/clipboard.js'
import { buildComparison, isDefaultPair, resolvePair } from '../shared/utils/compare.js'
import { exportCss, exportJson, fileStamp } from '../shared/utils/export.js'
import { suggestActions } from '../shared/utils/suggestions.js'
import { hostLabel } from '../shared/utils/url.js'
import { ComparisonView } from './components/ComparisonView.jsx'
import { ConfirmDialog } from './components/ConfirmDialog.jsx'
import { ConnectionBanner } from './components/ConnectionBanner.jsx'
import { ContextualToolbar, MiniBar } from './components/ContextualToolbar.jsx'
import { ElementInspector } from './components/ElementInspector.jsx'
import { ElementSelectionList } from './components/ElementSelectionList.jsx'
import { SuggestedActions } from './components/SuggestedActions.jsx'
import { Toasts } from './components/Toasts.jsx'
import { Empty, Kbd } from './components/ui.jsx'
import { VoiceCommandInput } from './components/VoiceCommandInput.jsx'
import { useActions } from './hooks/useActions.js'
import { useConnection } from './hooks/useConnection.js'
import { HOST, LayoutContext, PANEL_WIDTH, postToPage, usePanelDrag, usePanelLayout } from './hooks/useHost.js'
import { useTargetTab } from './hooks/useTargetTab.js'
import { useToasts } from './hooks/useToasts.js'
import { useUiState } from './hooks/useUiState.js'
import { ApiContext, useWorkspaceApi } from './hooks/useWorkspaceApi.js'
import { HistoryPage } from './pages/HistoryPage.jsx'
import { SettingsPage } from './pages/SettingsPage.jsx'

const VIEWS = ['inspect', 'compare', 'history', 'settings']

/**
 * The inspector. One component tree for all three hosts (floating over the
 * page, side panel, window); HOST says which one this is. Everything it shows
 * comes from the snapshot the content script publishes for the tab, and
 * everything it does is a command sent back to that content script.
 */
export default function App() {
  const [settings, updateSettings] = useSettings()
  useTheme(settings.theme)
  const { tabId, windowId, pinned, closed } = useTargetTab()

  // Floating over a page, first prove to the content script that it created this frame.
  const [verified, setVerified] = useState(!HOST.floating)
  useEffect(() => {
    if (!HOST.floating || tabId == null) return
    let alive = true
    sendToTab(tabId, MSG.PANEL_HELLO, { nonce: HOST.nonce }).then(
      () => alive && setVerified(true),
      () => alive && setVerified(false),
    )
    return () => {
      alive = false
    }
  }, [tabId])

  const snapshot = useTabState(verified ? tabId : null)
  const [conn, recheck] = useConnection(verified ? tabId : null, snapshot)
  const { toasts, toast, dismiss } = useToasts()
  const api = useWorkspaceApi({ tabId, settings, toast, recheck })
  const [ui, updateUi, uiLoaded] = useUiState(verified ? tabId : null)

  const [connectState, setConnectState] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const [reveal, setReveal] = useState(null)
  const [announcement, setAnnouncement] = useState('')
  const searchRef = useRef(null)
  const commandRef = useRef(null)

  const selections = useMemo(() => snapshot?.selections || [], [snapshot])
  const connected = conn.status === 'connected'
  const restricted = conn.status === 'restricted' || closed
  const inspecting = connected && !!snapshot?.inspecting
  const view = VIEWS.includes(ui.view) ? ui.view : 'inspect'
  // If the active selection was removed, fall back to the newest one.
  const active = selections.find((s) => s.id === ui.focusedId) || selections[selections.length - 1] || null
  const pair = useMemo(() => resolvePair(selections, ui.pair), [selections, ui.pair])
  const minimized = HOST.floating && !!snapshot?.panel?.minimized
  const pageUrl = snapshot?.url || conn.url || ''

  const ctx = useRef(null)
  ctx.current = { selections, active, pair, view, ui, settings, snapshot }

  const { topRef, contentRef, bottomRef, layout } = usePanelLayout({ width: minimized ? PANEL_WIDTH.minimized : PANEL_WIDTH[view] })
  const dragProps = usePanelDrag(tabId)

  const setView = useCallback((next) => updateUi({ view: next }), [updateUi])

  // A confirmation dialog as a promise: resolves true when confirmed.
  const ask = useCallback(
    (question) =>
      new Promise((resolve) => {
        setConfirm({ ...question, resolve })
      }),
    [],
  )
  const answer = (value) => {
    confirm?.resolve(value)
    setConfirm(null)
  }

  const actions = useActions({ api, ctx, updateUi, ask, setReveal })

  useEffect(() => setConnectState(null), [tabId])
  useEffect(() => {
    if (connected) setConnectState(null)
  }, [connected])

  // A docked inspector tells the page it is there, so the page keeps its markers while it is open.
  const instance = snapshot?.instance
  useEffect(() => {
    if (HOST.floating || !connected || tabId == null) return
    let port = null
    try {
      port = chrome.tabs.connect(tabId, { name: UI_PORT, frameId: 0 })
      port.onDisconnect.addListener(() => void chrome.runtime.lastError)
    } catch {
      port = null
    }
    return () => {
      try {
        port?.disconnect()
      } catch {
        // already closed
      }
    }
  }, [connected, tabId, instance])

  // Each newly picked element becomes the active one. If a comparison was
  // waiting for its second element, this is it.
  const known = useRef(null)
  useEffect(() => {
    if (snapshot === undefined || !uiLoaded) return
    const ids = selections.map((s) => s.id)
    if (known.current?.tabId === tabId) {
      const fresh = ids.filter((id) => !known.current.ids.has(id))
      if (fresh.length) {
        const last = fresh[fresh.length - 1]
        const added = selections.find((s) => s.id === last)
        const base = ui.compareIntent && ui.compareIntent !== last && ids.includes(ui.compareIntent) ? ui.compareIntent : null
        if (base) {
          updateUi({ focusedId: last, pair: [base, last], view: 'compare', compareIntent: null })
          api.stopInspect()
        } else {
          updateUi({ focusedId: last })
        }
        setAnnouncement(
          `Selected ${added?.label || 'element'}. ${ids.length} element${ids.length === 1 ? '' : 's'} selected.${ids.length === 2 ? ' Compare is available.' : ''}`,
        )
      } else if (ids.length < known.current.ids.size) {
        setAnnouncement(`${ids.length} element${ids.length === 1 ? '' : 's'} selected.`)
      }
    }
    known.current = { tabId, ids: new Set(ids) }
  }, [snapshot, selections, tabId, uiLoaded, ui.compareIntent, updateUi, api])

  const connect = useCallback(async () => {
    const result = await ensureInjected(tabId)
    setConnectState(result.ok ? null : result)
    await recheck()
    return result
  }, [tabId, recheck])

  const onGrant = useCallback(
    (url) => {
      requestSiteAccess(url).then((granted) => {
        if (granted) connect()
        else toast('Access was not granted', 'error')
      })
    },
    [connect, toast],
  )

  const onInspect = useCallback(async () => {
    if (!connected) {
      const result = await connect()
      if (!result.ok) return
      api.startInspect()
      return
    }
    api.toggleInspect()
  }, [connected, connect, api])

  const onActivate = useCallback(
    (id, { scrollPage = false } = {}) => {
      updateUi({ focusedId: id })
      if (scrollPage) {
        const sel = ctx.current.selections.find((s) => s.id === id)
        if (sel && !sel.detached) api.focus(id)
      }
    },
    [updateUi, api],
  )

  const onCompare = useCallback(() => {
    if (ctx.current.view === 'compare') return setView('inspect')
    actions.run({ type: 'compare' }).then((result) => !result.ok && toast(result.message, 'error'))
  }, [actions, setView, toast])

  const onExport = useCallback(
    async (kind, mode) => {
      if (!snapshot) return
      const opts = { colorFormat: settings.colorFormat, hidden: settings.hiddenCategories, version: chrome.runtime.getManifest().version }
      const slug = hostLabel(snapshot.url).replace(/[^\w.-]+/g, '-') || 'page'
      const n = selections.length
      if (kind === 'copy') {
        const ok = await copyText(exportCss(snapshot, mode, opts))
        const what = mode === 'modified' ? 'modified' : mode === 'declared' ? 'declaration' : 'computed'
        toast(ok ? `Copied ${what} CSS for ${n} element${n > 1 ? 's' : ''}` : 'Copy failed', ok ? 'info' : 'error')
        return
      }
      if (mode === 'json') {
        downloadText(`stylescope-${slug}-${fileStamp()}.json`, JSON.stringify(exportJson(snapshot, opts), null, 2), 'application/json')
      } else {
        downloadText(`stylescope-${slug}-${fileStamp()}${mode === 'modified' ? '-modified' : ''}.css`, exportCss(snapshot, mode, opts), 'text/css')
      }
      toast('Download started')
    },
    [snapshot, settings, selections.length, toast],
  )

  const runAction = useCallback(
    async (action) => {
      const result = await actions.run(action)
      if (result?.message && (!result.ok || action.type === 'compare-next' || action.type === 'copy' || action.type === 'copy-css')) {
        toast(result.message, result.ok ? 'info' : 'error')
      }
    },
    [actions, toast],
  )

  const onBulkCopy = useCallback((from, to, props) => runAction({ type: 'copy', from: from.id, to: to.id, props }), [runAction])

  const onDock = useCallback(() => {
    // sidePanel.open needs the click's user gesture, so nothing is awaited before it.
    let opening
    try {
      opening = chrome.sidePanel.open(windowId != null ? { windowId } : { tabId })
    } catch (error) {
      toast(`Could not open the side panel: ${error.message}`, 'error')
      return
    }
    opening.then(
      () => api.closePanel({ keepInspecting: true }),
      (error) => toast(`Could not open the side panel: ${error.message}`, 'error'),
    )
  }, [windowId, tabId, api, toast])

  const onFloat = useCallback(async () => {
    const result = await api.openPanel()
    if (result) window.close()
  }, [api])

  const onPopOut = useCallback(async () => {
    if (tabId == null) return
    await popOutWorkspace(tabId)
    if (HOST.floating) api.closePanel({ keepInspecting: true })
  }, [tabId, api])

  // Keyboard shortcuts inside the inspector.
  useEffect(() => {
    const onKey = (e) => {
      if (e.defaultPrevented) return
      const typing = e.target.closest?.('input, textarea, select, [contenteditable="true"]')
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        commandRef.current?.focus()
        return
      }
      if (typing) return
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) api.redo()
        else api.undo()
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        api.redo()
      } else if (e.key === '/' && ctx.current.view === 'inspect') {
        e.preventDefault()
        searchRef.current?.focus()
      } else if (e.key === 'Escape' && !document.querySelector('dialog[open], [role="menu"]')) {
        if (ctx.current.snapshot?.inspecting) api.stopInspect()
        else if (ctx.current.view !== 'inspect') updateUi({ view: 'inspect' })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [api, updateUi])

  // While inspecting, the page takes keyboard focus back when the pointer
  // returns to it (so ↑ ↓ Enter Esc reach the picker), unless a field here is
  // being typed in. Tell the content script which it is.
  useEffect(() => {
    if (!HOST.floating) return
    const report = () => postToPage('focus', { typing: !!document.activeElement?.closest?.('input, textarea, select, [contenteditable="true"]') })
    const later = () => setTimeout(report, 0)
    document.addEventListener('focusin', report)
    document.addEventListener('focusout', later)
    return () => {
      document.removeEventListener('focusin', report)
      document.removeEventListener('focusout', later)
    }
  }, [])

  // Never leave a page highlight behind when the pointer leaves the inspector.
  useEffect(() => {
    const clear = () => api.highlight(null)
    window.addEventListener('blur', clear)
    document.documentElement.addEventListener('mouseleave', clear)
    return () => {
      window.removeEventListener('blur', clear)
      document.documentElement.removeEventListener('mouseleave', clear)
    }
  }, [api])

  const differing = useMemo(
    () => (view === 'compare' && pair ? buildComparison(pair[0], pair[1], { mode: 'diff', group: ui.compareGroup, hidden: settings.hiddenCategories }).rows.length : 0),
    [view, pair, ui.compareGroup, settings.hiddenCategories],
  )
  const suggestions = useMemo(() => suggestActions({ selections, active, pair, view, differing }), [selections, active, pair, view, differing])
  const showSuggestions = settings.suggestions && connected && !ui.dismissed?.[suggestions.key] && suggestions.items.length > 0

  if (!verified) return null

  if (minimized) {
    return (
      <ApiContext.Provider value={api}>
        <div ref={contentRef} data-host={HOST.kind} data-minimized="true">
          <MiniBar snapshot={snapshot} dragProps={dragProps} onInspect={onInspect} onExpand={() => api.setPanel({ minimized: false })} onClose={() => api.closePanel()} />
        </div>
      </ApiContext.Provider>
    )
  }

  return (
    <ApiContext.Provider value={api}>
      <LayoutContext.Provider value={layout}>
        <div className="flex h-full flex-col overflow-hidden" data-host={HOST.kind} data-view={view} data-testid="inspector">
          <div ref={topRef} className="shrink-0">
            <ContextualToolbar
              snapshot={snapshot}
              connected={connected}
              canInspect={!restricted}
              view={view}
              setView={setView}
              active={active}
              canCompare={selections.length >= 2}
              promoteCompare={view !== 'compare' && isDefaultPair(selections)}
              listCollapsed={ui.listCollapsed}
              panelSide={snapshot?.panel?.side}
              pinned={pinned}
              dragProps={dragProps}
              onInspect={onInspect}
              onCompare={onCompare}
              onToggleList={() => updateUi({ listCollapsed: !ui.listCollapsed })}
              onExport={onExport}
              onClear={() => runAction({ type: 'clear' })}
              onMinimize={() => api.setPanel({ minimized: true })}
              onClose={() => api.closePanel()}
              onDock={onDock}
              onFloat={onFloat}
              onPopOut={onPopOut}
              onFocusPage={() => tabId != null && focusTab(tabId)}
            />
            {pinned && !closed && (
              <div className="flex h-6 items-center gap-2 whitespace-nowrap border-b border-line px-2.5 text-2xs text-muted">
                <span className="min-w-0 truncate">
                  Inspecting <span className="text-fg">{snapshot?.title || 'tab'}</span>
                  {pageUrl ? ` · ${hostLabel(pageUrl)}` : ''}
                </span>
                <button type="button" className="ml-auto inline-flex shrink-0 items-center gap-1 text-accent-text hover:underline" onClick={() => focusTab(tabId)}>
                  Go to tab <ExternalLink size={10} />
                </button>
              </div>
            )}
            {!HOST.floating && <ConnectionBanner conn={conn} snapshot={snapshot} closed={closed} connectState={connectState} onConnect={connect} onGrant={onGrant} />}
          </div>

          <main id="main" className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
            <div ref={contentRef}>
              {view === 'inspect' && (
                <>
                  <ElementSelectionList
                    selections={selections}
                    activeId={active?.id}
                    pair={selections.length === 2 || ui.pair ? pair : null}
                    collapsed={ui.listCollapsed}
                    detailsOpen={ui.detailsOpen}
                    settings={settings}
                    onActivate={onActivate}
                    onToggleDetails={() => updateUi({ detailsOpen: !ui.detailsOpen })}
                  />
                  {active ? (
                    <ElementInspector
                      key={active.id}
                      sel={active}
                      settings={settings}
                      openCats={ui.openCats || {}}
                      onOpenCats={(openCats) => updateUi({ openCats })}
                      detailsOpen={ui.detailsOpen}
                      reveal={reveal}
                      searchRef={searchRef}
                    />
                  ) : (
                    <Empty
                      icon={inspecting ? MousePointerClick : Crosshair}
                      title={inspecting ? 'Click an element on the page' : 'Select an element'}
                      action={
                        !restricted &&
                        !inspecting && (
                          <button type="button" className="ss-btn ss-btn-primary h-7" onClick={onInspect}>
                            <Crosshair size={13} /> Start inspecting
                          </button>
                        )
                      }
                    >
                      {inspecting ? (
                        <p className="m-0">Each click adds to the selection; earlier picks stay. Drag across text to add the elements that hold it.</p>
                      ) : (
                        <p className="m-0">Its typography, colour and spacing show up here, ready to edit. Pick a second one to compare them.</p>
                      )}
                      <p className="m-0 mt-1.5">
                        <Kbd>Alt</Kbd>+<Kbd>Shift</Kbd>+<Kbd>S</Kbd> toggles inspecting · <Kbd>Esc</Kbd> stops
                      </p>
                    </Empty>
                  )}
                </>
              )}
              {view === 'compare' && (
                <ComparisonView
                  selections={selections}
                  pair={pair}
                  picked={ui.pair}
                  mode={ui.compareMode === 'all' ? 'all' : 'diff'}
                  group={ui.compareGroup || 'all'}
                  settings={settings}
                  onBack={() => setView('inspect')}
                  onPick={(next) => updateUi({ pair: next })}
                  onMode={(compareMode) => updateUi({ compareMode })}
                  onGroup={(compareGroup) => updateUi({ compareGroup })}
                  onBulkCopy={onBulkCopy}
                  onInspect={() => {
                    if (active) runAction({ type: 'compare-next' })
                    else api.startInspect()
                  }}
                />
              )}
              {view === 'history' && <HistoryPage selections={selections} connected={connected} onFocus={onActivate} onBack={() => setView('inspect')} />}
              {view === 'settings' && <SettingsPage settings={settings} updateSettings={updateSettings} pageUrl={pageUrl} onBack={() => setView('inspect')} />}
            </div>
          </main>

          <div ref={bottomRef} className="shrink-0">
            {showSuggestions && (
              <SuggestedActions
                items={suggestions.items}
                onRun={runAction}
                onDismiss={() => updateUi((prev) => ({ ...prev, dismissed: { ...prev.dismissed, [suggestions.key]: true } }))}
              />
            )}
            {settings.commandBar && connected && <VoiceCommandInput onRun={actions.runText} windowId={windowId} inputRef={commandRef} />}
          </div>

          <div className="ss-sr" aria-live="polite" role="status" data-testid="announcer">
            {announcement}
          </div>
          <Toasts toasts={toasts} dismiss={dismiss} />
          <ConfirmDialog
            open={!!confirm}
            title={confirm?.title}
            body={confirm?.body}
            list={confirm?.list}
            confirmLabel={confirm?.confirmLabel}
            danger={confirm?.danger}
            onCancel={() => answer(false)}
            onConfirm={() => answer(true)}
          />
        </div>
      </LayoutContext.Provider>
    </ApiContext.Provider>
  )
}
