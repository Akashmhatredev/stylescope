// Builds the extension into dist/ (or dist-e2e/ with --e2e).
// Three Vite builds: extension pages (popup, inspector, voice), the background
// service worker (single ES module) and the content script (single IIFE,
// because chrome.scripting.executeScript runs files as classic scripts).
import { build } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises'
import { watch as fsWatch } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = new Set(process.argv.slice(2))
const watch = args.has('--watch')
const e2e = args.has('--e2e')
const outDir = path.join(root, e2e ? 'dist-e2e' : 'dist')
const mode = watch ? 'development' : 'production'

const base = {
  root,
  configFile: false,
  logLevel: 'warn',
  mode,
  define: { 'process.env.NODE_ENV': JSON.stringify(mode) },
}

const common = {
  outDir,
  emptyOutDir: false,
  target: 'chrome116',
  minify: !watch,
  sourcemap: watch ? 'inline' : false,
  reportCompressedSize: false,
  watch: watch ? {} : null,
}

/**
 * Chrome refuses content scripts that fail its strict UTF-8 check (which also
 * rejects noncharacters such as U+FFFF), so every non-ASCII UTF-16 unit in the
 * injected bundle is written as a \uXXXX escape. That is valid inside strings,
 * template literals, regular expressions and comments alike.
 */
async function asciiOnly(file) {
  const full = path.join(outDir, file)
  const source = await readFile(full, 'utf8')
  let out = ''
  for (let i = 0; i < source.length; i++) {
    const code = source.charCodeAt(i)
    out += code > 0x7e ? '\\u' + code.toString(16).padStart(4, '0') : source[i]
  }
  await writeFile(full, out)
}

async function writeManifest() {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))
  const manifest = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8'))
  manifest.version = pkg.version
  if (e2e) {
    // Test builds only: lets the Playwright suite inject into the local test
    // server without a toolbar click (activeTab cannot be granted headlessly).
    manifest.name = 'StyleScope (E2E)'
    manifest.host_permissions = ['http://127.0.0.1/*', 'http://localhost/*']
  }
  await writeFile(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2))
}

await rm(outDir, { recursive: true, force: true })
await mkdir(outDir, { recursive: true })

const builds = [
  build({
    ...base,
    plugins: [react(), tailwindcss()],
    publicDir: path.join(root, 'public'),
    build: {
      ...common,
      modulePreload: { polyfill: false },
      rolldownOptions: {
        input: {
          popup: path.join(root, 'popup.html'),
          // The inspector UI, three ways: floating over the page (panel),
          // docked in the side panel or a window (workspace).
          panel: path.join(root, 'panel.html'),
          workspace: path.join(root, 'workspace.html'),
          voice: path.join(root, 'voice.html'),
        },
      },
    },
  }),
  build({
    ...base,
    publicDir: false,
    build: {
      ...common,
      lib: {
        entry: path.join(root, 'src/background/service-worker.js'),
        formats: ['es'],
        fileName: () => 'background.js',
      },
    },
  }),
  build({
    ...base,
    publicDir: false,
    build: {
      ...common,
      lib: {
        entry: path.join(root, 'src/content/index.js'),
        formats: ['iife'],
        name: 'StyleScopeContent',
        fileName: () => 'content.js',
      },
    },
    plugins: [{ name: 'stylescope-ascii-content', writeBundle: () => asciiOnly('content.js') }],
  }),
]

await Promise.all(builds)
await writeManifest()

if (watch) {
  fsWatch(path.join(root, 'manifest.json'), () => writeManifest().catch(console.error))
  console.log(`StyleScope: watching. Load ${path.relative(root, outDir)}/ as an unpacked extension.`)
} else {
  console.log(`StyleScope: built ${path.relative(root, outDir)}/`)
}
