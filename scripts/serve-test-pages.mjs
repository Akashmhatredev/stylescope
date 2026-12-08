// Static server for test-pages/ on http://127.0.0.1:5190. The same server
// answers on http://localhost:5190, which the pages use as a second origin
// for the cross-origin stylesheet and iframe. No CORS headers on purpose.
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../test-pages')
const port = Number(process.env.PORT || 5190)
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png' }

/** Response headers that make a page hostile to extensions in a particular way. */
const PAGE_HEADERS = {
  // A strict policy: no inline styles, no frames. StyleScope's overrides and its floating inspector must still work.
  'strict-csp.html': { 'content-security-policy': "default-src 'self'; style-src 'self'; frame-src 'none'; script-src 'self'" },
  // Cross-origin isolated, like apps that need SharedArrayBuffer.
  'isolated.html': { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' },
}

export function startServer(listenPort = port) {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x')
      let file = path.normalize(path.join(root, decodeURIComponent(url.pathname)))
      if (!file.startsWith(root)) throw new Error('outside root')
      if ((await stat(file)).isDirectory()) file = path.join(file, 'index.html')
      const body = await readFile(file)
      res.writeHead(200, {
        'content-type': TYPES[path.extname(file)] || 'application/octet-stream',
        'cache-control': 'no-store',
        ...PAGE_HEADERS[path.basename(file)],
      })
      res.end(body)
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain' })
      res.end('not found')
    }
  })
  return new Promise((resolve) => server.listen(listenPort, '127.0.0.1', () => resolve(server)))
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await startServer()
  console.log(`StyleScope test pages: http://127.0.0.1:${port}/`)
}
