import { useEffect, useState } from 'react'
import { getTabState, subscribe, tabKey } from '../services/storage.js'

/** The stored snapshot for a tab, live. undefined while loading, null if none. */
export function useTabState(tabId) {
  const [state, setState] = useState(undefined)
  useEffect(() => {
    if (tabId == null) {
      setState(null)
      return
    }
    let alive = true
    let changed = false
    setState(undefined)
    getTabState(tabId).then((value) => {
      if (alive && !changed) setState(value)
    })
    const off = subscribe('session', tabKey(tabId), (value) => {
      changed = true
      if (alive) setState(value)
    })
    return () => {
      alive = false
      off()
    }
  }, [tabId])
  return state
}
