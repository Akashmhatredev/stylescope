import { createContext, useContext, useMemo, useRef } from 'react'
import { MSG } from '../../shared/constants/messages.js'
import { sendToTab } from '../../shared/services/messaging.js'
import { HOST } from './useHost.js'

export const ApiContext = createContext(null)
export const useApi = () => useContext(ApiContext)

/**
 * The inspector's command set: every button, shortcut and typed or spoken
 * command ends up in one of these calls to the content script. The returned
 * object is stable for the component's lifetime (it reads the current tab and
 * settings from a ref), so memoised rows never re-render because of it.
 */
export function useWorkspaceApi({ tabId, settings, toast, recheck }) {
  const ref = useRef(null)
  ref.current = { tabId, settings, toast, recheck }

  return useMemo(() => {
    const call = async (type, payload = {}, { quiet = false } = {}) => {
      const { tabId: target, toast: notify, recheck: check } = ref.current
      try {
        return await sendToTab(target, type, payload)
      } catch (error) {
        if (error.code === 'NO_RECEIVER') {
          check()
          if (!quiet) notify('StyleScope is not connected to this page. Reconnect from the banner above.', 'error')
        } else if (!quiet) {
          notify(error.message, 'error')
        }
        return null
      }
    }
    return {
      call,
      // A docked inspector starts picking without also opening the floating one.
      startInspect: () => call(MSG.INSPECT_START),
      stopInspect: () => call(MSG.INSPECT_STOP),
      toggleInspect: () => call(MSG.INSPECT_TOGGLE),
      remove: (id) => call(MSG.REMOVE, { id }),
      clear: () => call(MSG.CLEAR),
      removeDetached: () => call(MSG.REMOVE_DETACHED),
      refind: (id) => call(MSG.REFIND, { id }),
      highlight: (id) => {
        if (id && !ref.current.settings.hoverHighlight) return
        return call(MSG.HIGHLIGHT, { id: id || null }, { quiet: true })
      },
      focus: (id) => call(MSG.FOCUS, { id }),
      selectAncestor: (id, depth = 1) => call(MSG.SELECT_ANCESTOR, { id, depth }),
      setStyle: (id, prop, value, { commit = false, quiet = false } = {}) => call(MSG.SET_STYLE, { id, prop, value, commit }, { quiet }),
      seal: (id) => call(MSG.SEAL, { id }, { quiet: true }),
      resetProp: (id, prop) => call(MSG.RESET_PROP, { id, prop }),
      resetElement: (id) => call(MSG.RESET_ELEMENT, { id }),
      resetAll: () => call(MSG.RESET_ALL),
      /** Copies computed values of `props` from one selection to another, as one undo step. */
      copyStyles: (fromId, toId, props) => call(MSG.COPY_STYLES, { fromId, toId, props }),
      /** Starts reporting a property outside the catalogue for a selection. */
      watch: (id, prop) => call(MSG.WATCH_PROP, { id, prop }),
      undo: (id) => call(MSG.UNDO, id ? { id } : {}),
      redo: (id) => call(MSG.REDO, id ? { id } : {}),
      refresh: () => call(MSG.REFRESH),
      openPanel: () => call(MSG.PANEL_OPEN),
      closePanel: (opts = {}) => call(MSG.PANEL_CLOSE, opts, { quiet: true }),
      setPanel: (patch) => call(MSG.PANEL_SET, patch, { quiet: true }),
      toast: (...args) => ref.current.toast(...args),
      host: HOST,
    }
  }, [])
}
