import { useEffect, useState } from 'react'
import { ExternalLink, ShieldCheck, ShieldOff } from 'lucide-react'
import { CATEGORIES } from '../../shared/constants/properties.js'
import { hasSiteAccess, requestSiteAccess } from '../../shared/services/tabs.js'
import { hostLabel, originPattern } from '../../shared/utils/url.js'
import { StatusLegend } from '../components/StatusLegend.jsx'
import { Kbd, SectionTitle, ViewHeader } from '../components/ui.jsx'

function Switch({ checked, onChange, label, description }) {
  return (
    <div className="flex items-start justify-between gap-3 px-2.5 py-1.5">
      <span className="min-w-0">
        <span className="block text-xs text-fg">{label}</span>
        {description && <span className="mt-0.5 block text-2xs text-muted">{description}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-[18px] w-8 shrink-0 rounded-full transition-colors ${checked ? 'bg-accent-strong' : 'bg-line-strong'}`}
      >
        <span className={`absolute left-0 top-[2px] size-[14px] rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-[16px]' : 'translate-x-[2px]'}`} />
      </button>
    </div>
  )
}

function Choice({ label, description, value, options, onChange }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5">
      <span className="min-w-0">
        <span className="block text-xs text-fg">{label}</span>
        {description && <span className="mt-0.5 block text-2xs text-muted">{description}</span>}
      </span>
      <div className="ss-segment" role="group" aria-label={label}>
        {options.map(([id, text]) => (
          <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  )
}

const Group = ({ children }) => <div className="mx-2 divide-y divide-line rounded-md border border-line bg-raised">{children}</div>

export function SettingsPage({ settings, updateSettings, pageUrl, onBack }) {
  const [shortcuts, setShortcuts] = useState([])
  const [access, setAccess] = useState(null)
  const pattern = originPattern(pageUrl)

  useEffect(() => {
    chrome.commands?.getAll?.().then(setShortcuts).catch(() => {})
  }, [])
  useEffect(() => {
    if (!pattern) return setAccess(null)
    hasSiteAccess(pageUrl).then(setAccess)
  }, [pageUrl, pattern])

  const hidden = settings.hiddenCategories || []
  const version = chrome.runtime.getManifest().version

  return (
    <div className="pb-3" data-testid="settings">
      <ViewHeader title="Settings" onBack={onBack} />

      <SectionTitle>Appearance</SectionTitle>
      <Group>
        <Choice label="Theme" value={settings.theme} onChange={(theme) => updateSettings({ theme })} options={[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']]} />
        <Choice
          label="Colour format"
          description="How colours are shown, copied and exported."
          value={settings.colorFormat}
          onChange={(colorFormat) => updateSettings({ colorFormat })}
          options={[['hex', 'Hex'], ['rgb', 'RGB'], ['raw', 'As computed']]}
        />
      </Group>

      <SectionTitle>On the page</SectionTitle>
      <Group>
        <Choice
          label="Numbered outlines"
          description="Mark each selected element on the page."
          value={settings.markers}
          onChange={(markers) => updateSettings({ markers })}
          options={[['always', 'While open'], ['inspecting', 'Inspecting'], ['never', 'Never']]}
        />
        <Switch
          label="Highlight on hover"
          description="Pointing at a selection or a compared element highlights it on the page."
          checked={settings.hoverHighlight}
          onChange={(hoverHighlight) => updateSettings({ hoverHighlight })}
        />
      </Group>

      <SectionTitle>Inspector</SectionTitle>
      <Group>
        <Switch
          label="Suggested actions"
          description="A strip of actions that fit what is selected or edited."
          checked={settings.suggestions}
          onChange={(suggestions) => updateSettings({ suggestions })}
        />
        <Switch
          label="Command bar"
          description="Type a command, or speak one with the microphone button. ⌘/Ctrl+K focuses it."
          checked={settings.commandBar}
          onChange={(commandBar) => updateSettings({ commandBar })}
        />
        <div className="px-2.5 py-1.5">
          <span className="text-xs text-fg">Property categories</span>
          <div className="mt-1 flex flex-wrap gap-1">
            {CATEGORIES.map((c) => {
              const on = !hidden.includes(c.id)
              return (
                <button
                  key={c.id}
                  type="button"
                  className="ss-chip"
                  aria-pressed={on}
                  onClick={() => updateSettings({ hiddenCategories: on ? [...hidden, c.id] : hidden.filter((h) => h !== c.id) })}
                >
                  {c.label}
                </button>
              )
            })}
          </div>
        </div>
      </Group>

      <SectionTitle>Where a value comes from</SectionTitle>
      <div className="mx-2">
        <StatusLegend />
      </div>

      <SectionTitle>Site access</SectionTitle>
      <div className="mx-2 rounded-md border border-line bg-raised px-2.5 py-2 text-2xs text-muted">
        <p className="m-0">
          StyleScope only runs on a tab after you start it there (toolbar icon, shortcut or context menu). Allowing a site lets it come back by itself after a
          reload, with your selections and edits re-applied.
        </p>
        {pattern ? (
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5 text-fg">
              {access ? <ShieldCheck size={13} className="shrink-0 text-ok" /> : <ShieldOff size={13} className="shrink-0 text-muted" />}
              <span className="truncate">
                {hostLabel(pageUrl)}: {access ? 'allowed' : 'ask each time'}
              </span>
            </span>
            {access ? (
              <button type="button" className="ss-btn h-6 px-2 text-2xs" onClick={() => chrome.permissions.remove({ origins: [pattern] }).then(() => setAccess(false))}>
                Revoke
              </button>
            ) : (
              <button type="button" className="ss-btn h-6 px-2 text-2xs" onClick={() => requestSiteAccess(pageUrl).then(setAccess)}>
                Allow on this site
              </button>
            )}
          </div>
        ) : (
          <p className="m-0 mt-1.5">Open a web page to manage its access.</p>
        )}
      </div>

      <SectionTitle>Keyboard</SectionTitle>
      <div className="mx-2 space-y-1 rounded-md border border-line bg-raised px-2.5 py-2 text-2xs">
        {shortcuts
          .filter((c) => c.name === 'toggle-inspect')
          .map((c) => (
            <div key={c.name} className="flex items-center justify-between gap-2">
              <span className="text-muted">Toggle inspecting</span>
              {c.shortcut ? <Kbd>{c.shortcut}</Kbd> : <span className="text-muted">not set</span>}
            </div>
          ))}
        {[
          ['Stop inspecting', ['Esc']],
          ['Parent / child of the hovered element', ['↑', '↓']],
          ['Undo / redo', ['⌘/Ctrl Z', '⇧⌘/Ctrl Z']],
          ['Step a number (×10 Shift, ×0.1 Alt)', ['↑', '↓']],
          ['Search properties', ['/']],
          ['Command bar', ['⌘/Ctrl K']],
        ].map(([label, keys]) => (
          <div key={label} className="flex items-center justify-between gap-2">
            <span className="text-muted">{label}</span>
            <span className="flex shrink-0 gap-1">
              {keys.map((k) => (
                <Kbd key={k}>{k}</Kbd>
              ))}
            </span>
          </div>
        ))}
        <button type="button" className="ss-btn mt-1 h-6 px-2 text-2xs" onClick={() => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })}>
          Change shortcuts <ExternalLink size={11} />
        </button>
      </div>

      <p className="m-0 px-3 pt-3 text-3xs text-muted">
        StyleScope {version}. Selections and edits live in this browser session and are cleared when the browser closes. Nothing is sent anywhere, except audio
        to the browser&apos;s speech service while you use the microphone.
      </p>
    </div>
  )
}
