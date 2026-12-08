// Zips dist/ for the Chrome Web Store (uses the system zip command).
import { execFileSync } from 'node:child_process'
import { readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const { version } = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))
const zip = path.join(root, `stylescope-${version}.zip`)
await rm(zip, { force: true })
execFileSync('zip', ['-qr', zip, '.'], { cwd: path.join(root, 'dist'), stdio: 'inherit' })
console.log(`StyleScope: packaged ${path.basename(zip)}`)
