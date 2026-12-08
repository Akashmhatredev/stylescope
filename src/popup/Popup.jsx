import { useEffect, useState } from 'react'
import { Crosshair, PanelRight, PictureInPicture, Square, Trash2 } from 'lucide-react'
import { LogoMark, Wordmark } from '../shared/components/Logo.jsx'
import { MSG } from '../shared/constants/messages.js'
import { useSettings } from '../shared/hooks/useSettings.js'
import { useTabState } from '../shared/hooks/useTabState.js'
import { useTheme } from '../shared/hooks/useTheme.js'
import { ping, sendToTab } from '../shared/services/messaging.js'
import { removeTabState } from '../shared/services/storage.js'
import { ensureInjected, getActiveTab, openSidePanel } from '../shared/services/tabs.js'
import { classifyUrl } from '../shared/utils/url.js'
import { PopupStatus } from './components/PopupStatus.jsx'

const REASONS = {
  restricted: 'Chrome does not allow extensions on this page (browser pages, the Web Store, the PDF viewer).',
  file: 'For local files, turn on “Allow access to file URLs” for StyleScope in chrome://extensions.',
  'error-page': 'This tab is showing an error page.',
  permission: 'Chrome did not grant access to this tab. Reload the page and try again.',
}

/** The toolbar popup: start or stop inspecting on the current tab, and see what is selected there. */
export default function Popup() {
  const [settings] = useSettings()
  useTheme(settings.theme)
  const [tab, setTab] = useState(null)
  const [status, setStatus] = useState('checking')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const snapshot = useTabState(tab?.id)

  const selections = snapshot?.selections || []
  const modified = selections.reduce((n, s) => n + Object.keys(s.overrides || {}).length, 0)
  const connected = status === 'connected'
  const inspecting = connected && !!snapshot?.inspecting
  const panelOpen = connected && !!snapshot?.panel?.open
  const restricted = status === 'restricted'

  useEffect(() => {
    let alive = true
    ;(async () => {
      const active = await getActiveTab()
      if (!alive) return
      setTab(active)
      if (!active) return setStatus('restricted')
      if (await ping(active.id)) return alive && setStatus('connected')
      if (classifyUrl(active.url) === 'restricted') return alive && setStatus('restricted')
      // Opening the popup grants activeTab, so reconnect a tab that still has
      // selections from before a reload.
      const stored = await chrome.storage.session.get(`tab:${active.id}`)
      if (stored[`tab:${active.id}`]?.selections?.length) {
        setStatus('reconnecting')
        const result = await ensureInjected(active.id)
        if (!alive) return
        if (result.ok) setStatus('connected')
        else {
          setStatus(result.reason === 'restricted' ? 'restricted' : 'error')
          setError(result.reason)
        }
        return
      }
      setStatus('idle')
    })()
    return () => {
      alive = false
    }
  }, [])

  const run = async (fn) => {
    setBusy(true)
    setError(null)
    try {
      const result = await ensureInjected(tab.id)
      if (!result.ok) {
        setError(result.reason)
        if (result.reason === 'restricted') setStatus('restricted')
        return false
      }
      setStatus('connected')
      await fn()
      return true
    } catch (e) {
      setError(e.message)
      return false
    } finally {
      setBusy(false)
    }
  }

  // Starts picking and shows the floating inspector on the page.
  const startInspecting = () => tab && run(() => sendToTab(tab.id, MSG.INSPECT_START, { panel: true })).then((ok) => ok && window.close())
  const stopInspecting = () => run(() => sendToTab(tab.id, MSG.INSPECT_STOP))
  const showInspector = () => tab && run(() => sendToTab(tab.id, MSG.PANEL_OPEN)).then((ok) => ok && window.close())

  const openSide = () => {
    if (!tab) return
    // sidePanel.open must run inside the click, before any await.
    openSidePanel({ windowId: tab.windowId })
    if (restricted) return window.close()
    run(() => sendToTab(tab.id, MSG.PANEL_CLOSE, { keepInspecting: true })).then(() => window.close())
  }

  const clear = async () => {
    if (modified && !confirmClear) {
      setConfirmClear(true)
      return
    }
    setConfirmClear(false)
    if (connected) await sendToTab(tab.id, MSG.CLEAR).catch(() => {})
    else {
      await removeTabState(tab.id)
      chrome.action.setBadgeText({ tabId: tab.id, text: '' }).catch(() => {})
    }
  }

  return (
    <div className="flex flex-col">
      <header className="flex items-center gap-2 border-b border-line px-3 py-2.5">
        <LogoMark size={24} />
        <div className="min-w-0 flex-1">
          <Wordmark className="block text-sm" />
          <p className="m-0 text-2xs text-muted">Inspect. Edit. Compare. Perfect.</p>
        </div>
      </header>

      <div className="space-y-2.5 px-3 py-2.5">
        <PopupStatus url={tab?.url || snapshot?.url} status={status} inspecting={inspecting} />

        <div className="flex items-end gap-3 rounded-md border border-line bg-raised px-3 py-2">
          <div>
            <div className="text-2xl font-semibold leading-none tabular-nums text-fg" data-testid="popup-count">
              {selections.length}
            </div>
            <div className="mt-1 text-2xs text-muted">selected element{selections.length === 1 ? '' : 's'}</div>
          </div>
          {modified > 0 && (
            <div className="ml-auto text-right">
              <div className="text-sm font-semibold tabular-nums text-st-modified">{modified}</div>
              <div className="text-2xs text-muted">modified</div>
            </div>
          )}
        </div>
        {selections.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {selections.slice(0, 10).map((s) => (
              <span key={s.id} className={`inline-flex h-5 items-center gap-1 rounded-[4px] border border-line pr-1.5 font-mono text-3xs text-muted ${s.detached ? 'opacity-60' : ''}`}>
                <span className="flex h-full min-w-4 items-center justify-center rounded-l-[3px] px-1 font-sans font-bold text-[#0b0c0e]" style={{ background: s.hue }}>
                  {s.index}
                </span>
                <span className="max-w-[110px] truncate">{s.label}</span>
              </span>
            ))}
            {selections.length > 10 && <span className="text-3xs text-muted">+{selections.length - 10}</span>}
          </div>
        )}

        {restricted ? (
          <p className="m-0 rounded-md border border-line bg-raised px-3 py-2 text-2xs text-muted">{REASONS.restricted}</p>
        ) : (
          <div className="space-y-1.5">
            {inspecting ? (
              <button type="button" className="ss-btn h-8 w-full" onClick={stopInspecting} disabled={busy}>
                <Square size={12} /> Stop Inspecting
              </button>
            ) : (
              <button type="button" className="ss-btn ss-btn-primary h-8 w-full" onClick={startInspecting} disabled={busy || !tab}>
                <Crosshair size={13} /> {busy ? 'Starting…' : 'Start Inspecting'}
                <span className="ml-auto rounded-[3px] bg-white/20 px-1.5 py-0.5 font-mono text-3xs font-medium">Alt+Shift+S</span>
              </button>
            )}
            {!panelOpen && (selections.length > 0 || inspecting) && (
              <button type="button" className="ss-btn h-7 w-full" onClick={showInspector} disabled={busy || !tab}>
                <PictureInPicture size={13} /> Show the inspector on the page
              </button>
            )}
            <button type="button" className="ss-btn h-7 w-full" onClick={openSide} disabled={!tab}>
              <PanelRight size={13} /> Open in the side panel
            </button>
            <button type="button" className={`ss-btn h-7 w-full ${confirmClear ? 'ss-btn-danger' : ''}`} onClick={clear} disabled={!selections.length}>
              <Trash2 size={13} /> {confirmClear ? `Discard ${modified} edit${modified > 1 ? 's' : ''} and clear?` : 'Clear Selection'}
            </button>
          </div>
        )}
        {error && REASONS[error] && !restricted && <p className="m-0 text-2xs text-warn">{REASONS[error]}</p>}
        {error && !REASONS[error] && <p className="m-0 text-2xs text-warn">Could not connect: {error}</p>}
      </div>

      <footer className="border-t border-line px-3 py-2 text-3xs text-muted">
        Click elements to add them; earlier selections stay. <span className="font-mono">Esc</span> stops inspecting.
      </footer>
    </div>
  )
}
