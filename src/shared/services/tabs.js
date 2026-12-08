import { MSG } from '../constants/messages.js'
import { classifyInjectError, classifyUrl, originPattern } from '../utils/url.js'
import { ping, sendToTab } from './messaging.js'
import { getTabState } from './storage.js'

export async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
  return tab || null
}

/**
 * Makes sure the content script runs in the tab, injecting it when needed and
 * handing it the stored state so selections survive reloads.
 * Resolves to { ok, reason?, injected? }.
 */
export async function ensureInjected(tabId) {
  if (tabId == null) return { ok: false, reason: 'no-tab' }
  if (await ping(tabId)) return { ok: true, injected: false }

  // Read the stored state before injecting so nothing can overwrite it first.
  const previous = await getTabState(tabId)
  let tab = null
  try {
    tab = await chrome.tabs.get(tabId)
  } catch {
    return { ok: false, reason: 'no-tab' }
  }
  if (classifyUrl(tab.url) === 'restricted') return { ok: false, reason: 'restricted', url: tab.url }

  try {
    await chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, files: ['content.js'] })
  } catch (error) {
    return { ok: false, reason: classifyInjectError(error), message: error.message, url: tab.url }
  }

  try {
    // Selections and the floating inspector's place both survive a reload.
    await sendToTab(tabId, MSG.INIT, { snapshot: previous && (previous.selections?.length || previous.panel) ? previous : null })
  } catch (error) {
    return { ok: false, reason: 'error', message: error.message }
  }
  return { ok: true, injected: true }
}

/** Opens the side panel. Must run synchronously inside a user gesture. */
export function openSidePanel({ windowId, tabId }) {
  try {
    const target = windowId != null ? { windowId } : { tabId }
    return chrome.sidePanel.open(target).catch(() => {})
  } catch {
    return Promise.resolve()
  }
}

export function popOutWorkspace(tabId) {
  const url = chrome.runtime.getURL(`workspace.html?tabId=${tabId}`)
  return chrome.windows.create({ url, type: 'popup', width: 480, height: 760 })
}

export async function focusTab(tabId) {
  const tab = await chrome.tabs.update(tabId, { active: true })
  if (tab?.windowId != null) await chrome.windows.update(tab.windowId, { focused: true })
}

/** Asks for optional host access to one site. Must run inside a user gesture. */
export function requestSiteAccess(url) {
  const pattern = originPattern(url)
  if (!pattern) return Promise.resolve(false)
  return chrome.permissions.request({ origins: [pattern] })
}

export async function hasSiteAccess(url) {
  const pattern = originPattern(url)
  if (!pattern) return false
  try {
    return await chrome.permissions.contains({ origins: [pattern] })
  } catch {
    return false
  }
}
