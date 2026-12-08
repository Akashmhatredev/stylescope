// Which pages StyleScope can run on.

const RESTRICTED_SCHEMES = /^(chrome|chrome-extension|chrome-search|chrome-untrusted|devtools|edge|brave|opera|vivaldi|about|view-source|data|blob|javascript):/i
const WEB_STORE = /^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore)/i

/** ok | restricted | file | unknown (no URL visible without host access) */
export function classifyUrl(url) {
  if (!url) return 'unknown'
  if (RESTRICTED_SCHEMES.test(url) || WEB_STORE.test(url)) return 'restricted'
  if (/^file:/i.test(url)) return 'file'
  if (/^https?:/i.test(url)) return 'ok'
  return 'restricted'
}

/** Match pattern for chrome.permissions, e.g. https://example.com/* */
export function originPattern(url) {
  try {
    const u = new URL(url)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    return `${u.protocol}//${u.hostname}/*`
  } catch {
    return null
  }
}

export function hostLabel(url) {
  try {
    const u = new URL(url)
    if (u.protocol === 'file:') return u.pathname.split('/').pop() || 'local file'
    return u.host || url
  } catch {
    return url || ''
  }
}

/** Same document identity for restoring selections: origin + path. */
export function samePage(a, b) {
  try {
    const x = new URL(a)
    const y = new URL(b)
    return x.origin === y.origin && x.pathname === y.pathname
  } catch {
    return false
  }
}

/** Turns a chrome.scripting error into a reason the UI can explain. */
export function classifyInjectError(error) {
  const message = String(error?.message || error || '')
  if (/cannot be scripted|chrome:\/\/|edge:\/\/|extensions gallery|chrome-extension:\/\/|Cannot access a chrome|devtools/i.test(message)) {
    return 'restricted'
  }
  if (/file:\/\/|allow access to file urls/i.test(message)) return 'file'
  if (/error page/i.test(message)) return 'error-page'
  if (/permission|Cannot access contents|must request permission|activeTab/i.test(message)) return 'permission'
  if (/No tab with id|tab was closed/i.test(message)) return 'no-tab'
  return 'error'
}
