import { CONTENT_TARGET, MSG } from '../constants/messages.js'

export class NoReceiverError extends Error {
  constructor(message = 'StyleScope is not connected to this page') {
    super(message)
    this.code = 'NO_RECEIVER'
  }
}

/** Sends a command to the content script in a tab's top frame. */
export function sendToTab(tabId, type, payload = {}, { timeout = 4000 } = {}) {
  return new Promise((resolve, reject) => {
    if (tabId == null) return reject(new NoReceiverError('No tab'))
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      reject(new NoReceiverError('The page did not respond'))
    }, timeout)
    try {
      chrome.tabs.sendMessage(tabId, { target: CONTENT_TARGET, type, ...payload }, { frameId: 0 }, (response) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        const err = chrome.runtime.lastError
        if (err) return reject(new NoReceiverError(err.message))
        if (response === undefined) return reject(new NoReceiverError('No response from the page'))
        if (response && response.ok === false && response.error) {
          const e = new Error(response.error)
          e.code = response.code || 'COMMAND_FAILED'
          return reject(e)
        }
        resolve(response)
      })
    } catch (error) {
      settled = true
      clearTimeout(timer)
      reject(new NoReceiverError(error.message))
    }
  })
}

/** Resolves to the content script's status or null when none is running. */
export async function ping(tabId, timeout = 600) {
  try {
    return await sendToTab(tabId, MSG.PING, {}, { timeout })
  } catch {
    return null
  }
}
