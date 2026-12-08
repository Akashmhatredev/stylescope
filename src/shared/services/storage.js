import { DEFAULT_SETTINGS, SETTINGS_KEY } from '../constants/settings.js'

// Per-tab inspection state lives in chrome.storage.session (memory only,
// cleared when the browser closes); settings live in chrome.storage.local.

export const tabKey = (tabId) => `tab:${tabId}`
export const uiKey = (tabId) => `ui:${tabId}`

export async function getTabState(tabId) {
  if (tabId == null) return null
  const key = tabKey(tabId)
  const result = await chrome.storage.session.get(key)
  return result[key] ?? null
}

export async function setTabState(tabId, state) {
  await chrome.storage.session.set({ [tabKey(tabId)]: state })
}

export async function removeTabState(tabId) {
  await chrome.storage.session.remove([tabKey(tabId), uiKey(tabId)])
}

export async function getSettings() {
  const result = await chrome.storage.local.get(SETTINGS_KEY)
  return { ...DEFAULT_SETTINGS, ...(result[SETTINGS_KEY] || {}) }
}

export async function saveSettings(patch) {
  const current = await getSettings()
  const next = { ...current, ...patch }
  await chrome.storage.local.set({ [SETTINGS_KEY]: next })
  return next
}

/** Calls back with the new value whenever `key` changes in `area`. */
export function subscribe(area, key, callback) {
  const listener = (changes, changedArea) => {
    if (changedArea === area && Object.prototype.hasOwnProperty.call(changes, key)) {
      callback(changes[key].newValue ?? null)
    }
  }
  chrome.storage.onChanged.addListener(listener)
  return () => chrome.storage.onChanged.removeListener(listener)
}
