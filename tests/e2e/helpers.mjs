// Shared setup for the end-to-end suite: a static server for test-pages/,
// a Chrome with the e2e build of the extension, and small wait helpers.
//
// The floating inspector is an extension page in an iframe that sits in a
// closed shadow root on the inspected page. Playwright cannot find it with a
// selector, but it lists it in page.frames(): env.panel(page) returns that
// frame, and its locators work like any other.
import { chromium } from 'playwright'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer } from '../../scripts/serve-test-pages.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
export const EXTENSION_DIR = path.join(root, 'dist-e2e')
export const BASE = 'http://127.0.0.1:5190'
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export async function waitFor(fn, { timeout = 10000, interval = 100, message = 'condition' } = {}) {
  const start = Date.now()
  let last
  while (Date.now() - start < timeout) {
    try {
      last = await fn()
      if (last) return last
    } catch (error) {
      last = error
    }
    await sleep(interval)
  }
  throw new Error(`Timed out waiting for ${message}${last instanceof Error ? `: ${last.message}` : ''}`)
}

/**
 * Launches Chrome with the extension. Branded Chrome ignores --load-extension
 * since v137, so the unpacked extension is loaded over CDP instead
 * (Extensions.loadUnpacked, enabled by --enable-unsafe-extension-debugging).
 * Set PLAYWRIGHT_CHANNEL=chromium to use Playwright's own Chromium.
 */
export async function launch() {
  const server = await startServer(5190)
  const profile = await mkdtemp(path.join(tmpdir(), 'stylescope-e2e-'))
  const channel = process.env.PLAYWRIGHT_CHANNEL || 'chrome'
  const context = await chromium.launchPersistentContext(profile, {
    channel,
    headless: process.env.HEADED ? false : true,
    viewport: { width: 1280, height: 860 },
    acceptDownloads: true,
    ignoreDefaultArgs: ['--disable-extensions'],
    args: ['--enable-unsafe-extension-debugging', ...(channel === 'chromium' ? [`--disable-extensions-except=${EXTENSION_DIR}`, `--load-extension=${EXTENSION_DIR}`] : [])],
  })
  context.setDefaultTimeout(Number(process.env.E2E_TIMEOUT || 10000))
  let extensionId
  if (channel === 'chromium') {
    const worker = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'))
    extensionId = new URL(worker.url()).host
  } else {
    const cdp = await context.browser().newBrowserCDPSession()
    ;({ id: extensionId } = await cdp.send('Extensions.loadUnpacked', { path: EXTENSION_DIR }))
  }
  const worker = await waitFor(() => context.serviceWorkers().find((w) => w.url().includes(extensionId)), { message: 'service worker' })

  const errors = []
  const env = {
    context,
    extensionId,
    worker,
    errors,
    async serviceWorker() {
      return context.serviceWorkers().find((w) => w.url().includes(extensionId)) || (await context.waitForEvent('serviceworker'))
    },
    async tabIdFor(page) {
      const url = page.url()
      const sw = await env.serviceWorker()
      return waitFor(() => sw.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url === u)?.id ?? null, url), { message: `tab id for ${url}` })
    },
    async state(tabId) {
      const sw = await env.serviceWorker()
      return sw.evaluate(async (id) => (await chrome.storage.session.get(`tab:${id}`))[`tab:${id}`] ?? null, tabId)
    },
    async openPage(file) {
      const page = await context.newPage()
      page.on('pageerror', (e) => errors.push(`[page ${file}] ${e.message}`))
      await page.goto(`${BASE}/${file}`)
      return page
    },
    /** Sends a command to the content script of a tab, the way the popup and the shortcut do. */
    async send(tabId, type, payload = {}) {
      const sw = await env.serviceWorker()
      return sw.evaluate(([id, message]) => chrome.tabs.sendMessage(id, message, { frameId: 0 }), [tabId, { target: 'stylescope:content', type, ...payload }])
    },
    /**
     * Starts StyleScope on a tab as the toolbar popup does: injects the content
     * script, hands it the stored state, starts inspect mode and shows the
     * floating inspector.
     */
    async activate(tabId, { inspect = true } = {}) {
      const sw = await env.serviceWorker()
      await sw.evaluate(async (id) => {
        const alive = await chrome.tabs.sendMessage(id, { target: 'stylescope:content', type: 'ping' }, { frameId: 0 }).catch(() => null)
        if (alive) return
        const key = `tab:${id}`
        const previous = (await chrome.storage.session.get(key))[key] ?? null
        await chrome.scripting.executeScript({ target: { tabId: id, frameIds: [0] }, files: ['content.js'] })
        await chrome.tabs.sendMessage(id, { target: 'stylescope:content', type: 'init', snapshot: previous }, { frameId: 0 })
      }, tabId)
      return env.send(tabId, inspect ? 'inspect:start' : 'panel:open', { panel: true })
    },
    /** The floating inspector's frame inside a page, once its UI has rendered. */
    async panel(page, { minimized = false } = {}) {
      const frame = await waitFor(() => page.frames().find((f) => f.url().includes('/panel.html') && !f.isDetached()), { message: 'floating inspector frame' })
      if (!env.watched.has(page)) {
        env.watched.add(page)
        page.on('console', (m) => {
          if (m.type() === 'error' && m.location().url.startsWith('chrome-extension://')) errors.push(`[inspector console] ${m.text()}`)
        })
      }
      await frame.locator(minimized ? '[data-testid="minibar"]' : '[data-testid="inspector"]').waitFor()
      // A short record of where presses landed, printed when a step fails (see env.trace).
      await frame.evaluate(() => {
        if (window.__presses) return
        window.__presses = []
        for (const type of ['pointerdown', 'click']) {
          window.addEventListener(type, (e) => {
            const label = e.target.closest?.('button, input, select, [data-prop], li')
            window.__presses.push(`${type} ${(label?.getAttribute('aria-label') || label?.innerText || e.target.tagName || '').replace(/\s+/g, ' ').slice(0, 28)} @${Math.round(e.clientX)},${Math.round(e.clientY)}`)
            if (window.__presses.length > 12) window.__presses.shift()
          }, true)
        }
      }).catch(() => {})
      await page.evaluate(() => {
        if (window.__presses) return
        window.__presses = []
        window.addEventListener('pointerdown', (e) => {
          window.__presses.push(`pointerdown ${e.target.tagName.toLowerCase()}${e.target.id ? '#' + e.target.id : ''} @${Math.round(e.clientX)},${Math.round(e.clientY)}`)
          if (window.__presses.length > 8) window.__presses.shift()
        }, true)
      }).catch(() => {})
      return frame
    },
    /** For a failed step: where the last presses went (inspector vs page) and what the inspector shows. */
    async trace(page) {
      const frame = page.frames().find((f) => f.url().includes('/panel.html') && !f.isDetached())
      const inner = frame ? await frame.evaluate(() => ({ presses: window.__presses, view: document.querySelector('[data-testid="inspector"]')?.dataset.view, hover: document.querySelector(':hover:not(html):not(body)')?.tagName })).catch((e) => e.message) : 'no inspector frame'
      const outer = await page.evaluate(() => window.__presses).catch((e) => e.message)
      const rect = await env.panelRect(page).catch(() => null)
      return { inspector: inner, page: outer, rect }
    },
    /** Position and size of the floating inspector in the page's viewport, or null when it is not shown. */
    async panelRect(page) {
      const frame = page.frames().find((f) => f.url().includes('/panel.html') && !f.isDetached())
      if (!frame) return null
      const handle = await frame.frameElement()
      return handle.boundingBox()
    },
    watched: new WeakSet(),
    /**
     * Opens the docked inspector for a tab in a window of its own, the way the
     * inspector's "Open in a window" does (a popup window, not a tab).
     *
     * Keep it a window. In headless Chrome, opening and closing an extension
     * page as a tab of the inspected page's own window leaves pointer input
     * over the floating inspector going to the page instead of its frame.
     */
    async openWorkspace(tabId, { width = 480, height = 800 } = {}) {
      const sw = await env.serviceWorker()
      await sw.evaluate(
        ([id, w, h]) => chrome.windows.create({ url: chrome.runtime.getURL(`workspace.html?tabId=${id}`), type: 'popup', width: w, height: h }),
        [tabId, width, height],
      )
      const ws = await waitFor(() => context.pages().find((p) => p.url().includes(`/workspace.html?tabId=${tabId}`)), { message: 'docked inspector window' })
      ws.on('pageerror', (e) => errors.push(`[workspace] ${e.message}`))
      ws.on('console', (m) => m.type() === 'error' && errors.push(`[workspace console] ${m.text()}`))
      await ws.waitForLoadState('domcontentloaded')
      return ws
    },
    async close() {
      await context.close()
      await new Promise((r) => server.close(r))
      await rm(profile, { recursive: true, force: true })
    },
  }
  return env
}
