import { useEffect, useMemo, useState } from 'react'
import { HOST } from './useHost.js'

/**
 * The tab the inspector works on. Floating over a page, that is the tab the
 * frame is in. In the side panel it is the active tab of the panel's window
 * (it follows tab switches); in its own window it is the tab id pinned in the
 * URL (?tabId=).
 */
export function useTargetTab() {
  const pinned = useMemo(() => {
    const value = new URLSearchParams(location.search).get('tabId')
    return value ? Number(value) : null
  }, [])
  const [tabId, setTabId] = useState(pinned)
  const [windowId, setWindowId] = useState(null)
  const [closed, setClosed] = useState(false)

  useEffect(() => {
    if (HOST.floating) {
      let alive = true
      chrome.tabs.getCurrent().then(
        (tab) => {
          if (!alive || !tab) return
          setTabId(tab.id)
          setWindowId(tab.windowId)
        },
        () => {},
      )
      return () => {
        alive = false
      }
    }
    if (pinned != null) {
      const onRemoved = (id) => {
        if (id === pinned) setClosed(true)
      }
      chrome.tabs.onRemoved.addListener(onRemoved)
      chrome.tabs.get(pinned).then(
        (tab) => setWindowId(tab.windowId),
        () => setClosed(true),
      )
      return () => chrome.tabs.onRemoved.removeListener(onRemoved)
    }
    let alive = true
    let win = null
    chrome.windows
      .getCurrent()
      .then((w) => {
        win = w.id
        if (alive) setWindowId(w.id)
        return chrome.tabs.query({ active: true, windowId: w.id })
      })
      .then(([tab]) => {
        if (alive && tab) setTabId(tab.id)
      })
      .catch(() => {})
    const onActivated = (info) => {
      if (win == null || info.windowId === win) setTabId(info.tabId)
    }
    chrome.tabs.onActivated.addListener(onActivated)
    return () => {
      alive = false
      chrome.tabs.onActivated.removeListener(onActivated)
    }
  }, [pinned])

  return { tabId: closed ? null : tabId, windowId, pinned: pinned != null, closed }
}
