import { hostLabel } from '../../shared/utils/url.js'

const LABELS = {
  checking: ['Checking…', 'bg-line-strong'],
  connected: ['Connected', 'bg-ok'],
  idle: ['Ready', 'bg-line-strong'],
  reconnecting: ['Reconnecting…', 'bg-warn'],
  restricted: ['Not available here', 'bg-danger'],
  error: ['Not connected', 'bg-warn'],
}

export function PopupStatus({ url, status, inspecting }) {
  const [label, dot] = inspecting ? ['Inspecting', 'bg-accent'] : LABELS[status] || LABELS.idle
  return (
    <div className="flex items-center gap-2 text-2xs">
      <span className={`size-1.5 shrink-0 rounded-full ${dot}`} />
      <span className="min-w-0 flex-1 truncate font-mono text-muted" title={url}>
        {hostLabel(url) || 'this tab'}
      </span>
      <span className="shrink-0 text-muted">{label}</span>
    </div>
  )
}
