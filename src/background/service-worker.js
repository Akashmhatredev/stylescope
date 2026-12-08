// Background service worker: stores each tab's snapshot in
// chrome.storage.session, keeps the toolbar badge in sync, and handles the
// keyboard shortcut, context menus, navigation and tab cleanup.

import { BACKGROUND_TARGET, MSG } from '../shared/constants/messages.js'
import { ping, sendToTab } from '../shared/services/messaging.js'
import { getTabState, removeTabState, setTabState } from '../shared/services/storage.js'
import { ensureInjected, getActiveTab, hasSiteAccess } from '../shared/services/tabs.js'

const MENU_TEXT = 'stylescope-inspect-text'
const MENU_START = 'stylescope-start'

/** Last snapshot sequence per tab, to drop out-of-order writes. */
const lastSeq = new Map()

function updateBadge(tabId, snapshot) {
  const count = snapshot?.selections?.length || 0
  const inspecting = !!snapshot?.inspecting
  const text = count ? String(count) : inspecting ? '●' : ''
  chrome.action.setBadgeText({ tabId, text }).catch(() => {})
  chrome.action.setBadgeBackgroundColor({ tabId, color: inspecting ? '#2563eb' : '#3a3d43' }).catch(() => {})
  chrome.action.setBadgeTextColor?.({ tabId, color: '#ffffff' })?.catch?.(() => {})
}

async function handleState(tab, snapshot) {
  const previous = lastSeq.get(tab.id)
  if (previous && previous.instance === snapshot.instance && snapshot.seq <= previous.seq) return
  lastSeq.set(tab.id, { instance: snapshot.instance, seq: snapshot.seq })
  await setTabState(tab.id, { ...snapshot, tabId: tab.id, connected: true })
  updateBadge(tab.id, snapshot)
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.target !== BACKGROUND_TARGET) return
  if (message.type === MSG.STATE && sender.tab?.id != null && (sender.frameId ?? 0) === 0) {
    handleState(sender.tab, message.snapshot).then(
      () => sendResponse({ ok: true }),
      (error) => sendResponse({ ok: false, error: error.message }),
    )
    return true
  }
  sendResponse({ ok: false, error: 'Unknown message' })
})

/**
 * Whether an inspector is already docked for this tab (side panel of its
 * window, or a window pinned to it). If so, starting from the shortcut should
 * not also put the floating inspector on the page.
 */
async function hasDockedInspector(tab) {
  try {
    const contexts = await chrome.runtime.getContexts({ contextTypes: ['SIDE_PANEL', 'TAB', 'POPUP'] })
    return contexts.some((context) => {
      if (context.contextType === 'SIDE_PANEL') return context.windowId === tab.windowId
      return (context.documentUrl || '').includes(`workspace.html?tabId=${tab.id}`)
    })
  } catch {
    return false
  }
}

function flashUnavailable(tabId) {
  chrome.action.setBadgeText({ tabId, text: '!' }).catch(() => {})
  setTimeout(() => chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {}), 1500)
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: MENU_TEXT, title: 'Inspect selected text with StyleScope', contexts: ['selection'] })
    chrome.contextMenus.create({
      id: MENU_START,
      title: 'Start inspecting with StyleScope',
      contexts: ['page', 'link', 'image', 'video', 'audio', 'frame'],
    })
  })
})

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (tab?.id == null) return
  ;(async () => {
    const result = await ensureInjected(tab.id)
    if (!result.ok) return flashUnavailable(tab.id)
    const panel = !(await hasDockedInspector(tab))
    if (info.menuItemId === MENU_TEXT) {
      await sendToTab(tab.id, MSG.ADD_TEXT_SELECTION).catch(() => {})
      if (panel) await sendToTab(tab.id, MSG.PANEL_OPEN).catch(() => {})
    } else {
      await sendToTab(tab.id, MSG.INSPECT_START, { panel }).catch(() => {})
    }
  })()
})

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== 'toggle-inspect') return
  const target = tab?.id != null ? tab : await getActiveTab()
  if (target?.id == null) return
  const result = await ensureInjected(target.id)
  if (!result.ok) return flashUnavailable(target.id)
  const panel = !(await hasDockedInspector(target))
  await sendToTab(target.id, MSG.INSPECT_TOGGLE, { panel }).catch(() => {})
})

chrome.tabs.onRemoved.addListener((tabId) => {
  lastSeq.delete(tabId)
  removeTabState(tabId).catch(() => {})
})

/**
 * After a full page load the old content script is gone. Keep the selections
 * (marked detached) so an inspector still shows them, and come back on the
 * new page when that is allowed: the user granted the site, or the floating
 * inspector was open and Chrome still honours the tab's activeTab grant
 * (it does for a reload or a same-origin navigation).
 */
chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.status !== 'complete') return
  handleLoaded(tabId, tab).catch(() => {})
})

async function handleLoaded(tabId, tab) {
  const state = await getTabState(tabId)
  if (!state) return
  if (await ping(tabId)) return
  lastSeq.delete(tabId)
  const next = {
    ...state,
    connected: false,
    inspecting: false,
    selections: (state.selections || []).map((s) => ({ ...s, detached: true })),
  }
  await setTabState(tabId, next)
  updateBadge(tabId, next)
  if (state.panel?.open || (tab?.url && (await hasSiteAccess(tab.url)))) await ensureInjected(tabId)
}
