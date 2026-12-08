import { useState } from 'react'
import { Lock, Plug, ShieldCheck, TriangleAlert, Unplug } from 'lucide-react'
import { hostLabel, originPattern } from '../../shared/utils/url.js'
import { Kbd } from './ui.jsx'

/** Shown by a docked inspector when it cannot talk to the page: explains why, and how to fix it. */
export function ConnectionBanner({ conn, snapshot, closed, connectState, onConnect, onGrant }) {
  const [busy, setBusy] = useState(false)
  if (conn.status === 'connected' || conn.status === 'checking') return null

  const base = 'flex items-start gap-2.5 border-b border-line px-3 py-2.5 text-2xs'
  if (closed || conn.status === 'no-tab') {
    return (
      <div className={`${base} bg-panel text-muted`} role="status">
        <Unplug size={14} className="mt-px shrink-0 text-faint" />
        <p>{closed ? 'The inspected tab was closed. Its selections are gone with it.' : 'No tab to inspect in this window.'}</p>
      </div>
    )
  }
  if (conn.status === 'restricted') {
    return (
      <div className={`${base} bg-panel text-muted`} role="status">
        <Lock size={14} className="mt-px shrink-0 text-faint" />
        <p>
          <span className="font-medium text-fg">Chrome does not let extensions run on this page.</span> Browser pages (chrome://, edge://), the Chrome Web Store and
          the PDF viewer can&apos;t be inspected. Switch to a regular web page.
        </p>
      </div>
    )
  }

  const url = conn.url || snapshot?.url
  const kept = snapshot?.selections?.length || 0
  const reason = connectState?.reason || conn.reason
  const canGrant = reason === 'permission' && url && originPattern(url)

  return (
    <div className={`${base} bg-warn/8`} role="status">
      <TriangleAlert size={14} className="mt-px shrink-0 text-warn" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="text-fg">
          {kept
            ? `The page reloaded or changed. Your ${kept} selection${kept > 1 ? 's are' : ' is'} kept; reconnect to re-attach ${kept > 1 ? 'them' : 'it'}.`
            : 'StyleScope is not running on this page yet.'}
        </p>
        {reason === 'permission' && (
          <p className="text-muted">
            Chrome needs you to invoke StyleScope on this tab first: click the toolbar icon or press <Kbd>Alt</Kbd>+<Kbd>Shift</Kbd>+<Kbd>S</Kbd>.
            {canGrant ? ' Or allow it on this site so it can reconnect by itself.' : ''}
          </p>
        )}
        {reason === 'file' && (
          <p className="text-muted">For local files, turn on “Allow access to file URLs” for StyleScope on the chrome://extensions page.</p>
        )}
        {reason && !['permission', 'file'].includes(reason) && connectState?.message && <p className="text-muted">{connectState.message}</p>}
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          <button
            type="button"
            disabled={busy}
            className="ss-btn h-6 px-2 text-2xs"
            onClick={async () => {
              setBusy(true)
              try {
                await onConnect()
              } finally {
                setBusy(false)
              }
            }}
          >
            <Plug size={12} /> {busy ? 'Connecting…' : 'Connect'}
          </button>
          {canGrant && (
            <button type="button" className="ss-btn h-6 px-2 text-2xs" onClick={() => onGrant(url)}>
              <ShieldCheck size={12} /> Allow on {hostLabel(url)}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
