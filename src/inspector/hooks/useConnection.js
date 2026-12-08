import { useCallback, useEffect, useRef, useState } from 'react'
import { ping } from '../../shared/services/messaging.js'
import { classifyInjectError, classifyUrl } from '../../shared/utils/url.js'

/**
 * Whether the content script is running in the target tab.
 * status: checking | connected | disconnected | restricted | no-tab
 */
export function useConnection(tabId, snapshot) {
  const [state, setState] = useState({ status: 'checking' })
  const token = useRef(0)

  const check = useCallback(async () => {
    const mine = ++token.current
    if (tabId == null) return setState({ status: 'no-tab' })
    const pong = await ping(tabId)
    if (mine !== token.current) return
    if (pong) return setState({ status: 'connected' })
    let tab = null
    try {
      tab = await chrome.tabs.get(tabId)
    } catch {
      return setState({ status: 'no-tab' })
    }
    if (mine !== token.current) return
    let kind = classifyUrl(tab.url || tab.pendingUrl)
    let reason = null
    if (kind !== 'restricted') {
      // Without host access Chrome hides the URL, so probe with a no-op
      // script: the error tells a browser page apart from a missing grant.
      try {
        await chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, func: () => true })
      } catch (error) {
        reason = classifyInjectError(error)
        if (reason === 'restricted') kind = 'restricted'
      }
    }
    if (mine !== token.current) return
    setState({ status: kind === 'restricted' ? 'restricted' : 'disconnected', url: tab.url || null, kind, reason })
  }, [tabId])

  useEffect(() => {
    setState({ status: 'checking' })
    check()
  }, [check])

  useEffect(() => {
    if (tabId == null) return
    const onUpdated = (id, info) => {
      if (id === tabId && (info.status === 'complete' || info.url)) check()
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') check()
    }
    chrome.tabs.onUpdated.addListener(onUpdated)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      chrome.tabs.onUpdated.removeListener(onUpdated)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [tabId, check])

  const seq = snapshot?.seq
  const connected = snapshot?.connected
  useEffect(() => {
    if (connected === true) setState((s) => (s.status === 'connected' ? s : { status: 'connected' }))
    else if (connected === false) check()
  }, [seq, connected, check])

  return [state, check]
}
