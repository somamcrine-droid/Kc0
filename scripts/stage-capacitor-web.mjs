import { cp, readdir, rm, stat } from "node:fs/promises"
import { dirname, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const exportDir = resolve(root, ".next-capacitor")
const webDir = resolve(root, "www")
const requiredFiles = [
  "index.html",
  "workers/kc0-worker.js",
  "chess/classic/wk.png",
  "chess/neo/bk.png",
  "chess/provided/wp.png",
  "stockfish/sf_19_smallnet.js",
  "stockfish/sf_19_smallnet.wasm",
  "stockfish/nn-61e7af4bb97d.nnue",
  "mittens/mittens.js",
  "mittens/mittens_bg.wasm",
]

async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  const nested = await Promise.all(entries.map(async (entry) => {
    const fullPath = resolve(directory, entry.name)
    return entry.isDirectory() ? listFiles(fullPath) : [fullPath]
  }))
  return nested.flat()
}

if (!(await stat(exportDir).catch(() => null))) {
  throw new Error(`Next.js static export directory not found: ${exportDir}`)
}

for (const file of requiredFiles) {
  if (!(await stat(resolve(exportDir, file)).catch(() => null))) {
    throw new Error(`Required Capacitor export asset is missing: ${relative(root, resolve(exportDir, file))}`)
  }
}

await rm(webDir, { recursive: true, force: true })
await cp(exportDir, webDir, { recursive: true })

const missing = []
for (const file of requiredFiles) {
  if (!(await stat(resolve(webDir, file)).catch(() => null))) missing.push(file)
}
if (missing.length) throw new Error(`Capacitor webDir is incomplete: ${missing.join(", ")}`)

const files = await listFiles(webDir)
console.log(`Staged ${files.length} files from .next-capacitor into www for Capacitor.`)
