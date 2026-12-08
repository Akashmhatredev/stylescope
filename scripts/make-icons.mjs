// Renders public/icons/icon-{16,32,48,128}.png from the logo SVG using
// Playwright (Chromium, or the installed Chrome via PLAYWRIGHT_CHANNEL=chrome).
import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const out = path.join(root, 'public/icons')

// Small sizes drop the inner lines so the lens stays crisp.
const svg = (size) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32">
  <rect x="1" y="1" width="30" height="30" rx="7" fill="#18191c"/>
  <circle cx="14" cy="14" r="7.5" fill="none" stroke="#3b82f6" stroke-width="${size < 32 ? 3.2 : 2.6}"/>
  <path d="M19.6 19.6 25.5 25.5" stroke="#3b82f6" stroke-width="${size < 32 ? 3.6 : 3}" stroke-linecap="round"/>
  ${size >= 32 ? '<path d="M10.8 12h6.4M10.8 16h4" stroke="#fafafa" stroke-width="1.8" stroke-linecap="round"/>' : ''}
</svg>`

await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined })
const page = await browser.newPage({ deviceScaleFactor: 1 })
for (const size of [16, 32, 48, 128]) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg(size)}</body></html>`)
  await page.locator('svg').screenshot({ path: path.join(out, `icon-${size}.png`), omitBackground: true })
}
await browser.close()
console.log('icons written to public/icons')
