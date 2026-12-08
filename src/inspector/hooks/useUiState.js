import { useCallback, useEffect, useRef, useState } from 'react'
import { uiKey } from '../../shared/services/storage.js'

export const DEFAULT_UI = {
  /** inspect | compare | history | settings */
  view: 'inspect',
  /** Selection shown in the inspector. */
  focusedId: null,
  /** [idA, idB] once the user (or having exactly two selections) decided the pair. */
  pair: null,
  /** diff | all */
  compareMode: 'diff',
  /** id from COMPARE_GROUPS */
  compareGroup: 'all',
  /** Category ids expanded in the inspector. */
  openCats: {},
  listCollapsed: false,
  detailsOpen: false,
  /** Suggestion situations the user dismissed. */
  dismissed: {},
  /** Selection waiting for a second element to compare with. */
  compareIntent: null,
}

/** Per-tab view state, kept for the browser session and shared by the floating and docked inspectors. */
export function useUiState(tabId) {
  const [ui, setUi] = useState(DEFAULT_UI)
  const [loaded, setLoaded] = useState(false)
  const timer = useRef(0)

  useEffect(() => {
    setUi(DEFAULT_UI)
    setLoaded(false)
    if (tabId == null) return
    let alive = true
    chrome.storage.session.get(uiKey(tabId)).then(
      (r) => {
        if (!alive) return
        if (r[uiKey(tabId)]) setUi({ ...DEFAULT_UI, ...r[uiKey(tabId)] })
        setLoaded(true)
      },
      () => alive && setLoaded(true),
    )
    return () => {
      alive = false
    }
  }, [tabId])

  const update = useCallback(
    (patch) => {
      setUi((prev) => {
        const next = typeof patch === 'function' ? patch(prev) : { ...prev, ...patch }
        clearTimeout(timer.current)
        if (tabId != null) {
          timer.current = setTimeout(() => chrome.storage.session.set({ [uiKey(tabId)]: next }).catch(() => {}), 150)
        }
        return next
      })
    },
    [tabId],
  )

  return [ui, update, loaded]
}
