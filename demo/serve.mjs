/**
 * Local preview of the site with the demo (`site-demo` in the parent .claude/launch.json):
 *   npm run demo:build && npm run site:build && node demo/serve.mjs 5204
 *
 * Unlike site/serve.mjs (which applies the `/*` block only), this applies every block of site/public/_headers whose
 * path matches, in file order, with Cloudflare's rules: same-name headers are joined with a comma, and a
 * `! Name` line removes the header set by an earlier block. So the /demo/* CSP and frame-ancestors are the ones
 * Cloudflare would send, and an embed refused in production is refused here too.
 */
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'site', 'public')
const port = Number(process.argv[2] ?? 5204)

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.mp4': 'video/mp4',
}

/** [{ pattern, lines: [[name, value] | ['!', name]] }] from _headers. */
async function blocks() {
  const text = await readFile(path.join(root, '_headers'), 'utf8').catch(() => '')
  const out = []
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    if (!/^\s/.test(line)) { out.push({ pattern: line.trim(), lines: [] }); continue }
    const t = line.trim()
    if (t.startsWith('!')) { out.at(-1)?.lines.push(['!', t.slice(1).trim()]); continue }
    const at = t.indexOf(':')
    if (at > 0) out.at(-1)?.lines.push([t.slice(0, at).trim(), t.slice(at + 1).trim()])
  }
  return out
}

const matches = (pattern, p) => (pattern.endsWith('*') ? p.startsWith(pattern.slice(0, -1)) : p === pattern)

async function headersFor(p) {
  const h = new Map()
  for (const b of await blocks()) {
    if (!matches(b.pattern, p)) continue
    for (const [name, value] of b.lines) {
      const key = (name === '!' ? value : name).toLowerCase()
      if (name === '!') h.delete(key)
      else h.set(key, h.has(key) ? `${h.get(key)}, ${value}` : value)
    }
  }
  h.delete('strict-transport-security')
  return Object.fromEntries(h)
}

const isFile = async (f) => (await stat(f).catch(() => null))?.isFile() ?? false

async function resolveFile(urlPath) {
  const clean = path.normalize(decodeURIComponent(urlPath)).replace(/^([/\\])+/, '')
  const file = path.join(root, clean)
  if (!file.startsWith(root) || /^_(headers|redirects)$/.test(clean)) return null
  if (urlPath.endsWith('/')) return (await isFile(path.join(file, 'index.html'))) ? path.join(file, 'index.html') : null
  if (await isFile(file)) return file
  if (await isFile(`${file}.html`)) return `${file}.html`
  return null
}

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost')
  if (url.pathname === '/demo') { res.writeHead(307, { Location: '/demo/' + url.search }); res.end(); return }
  const file = await resolveFile(url.pathname)
  const target = file ?? path.join(root, '404.html')
  const body = await readFile(target).catch(() => null)
  if (!body) { res.writeHead(500); res.end('Build first: npm run demo:build && npm run site:build'); return }
  res.writeHead(file ? 200 : 404, { ...(await headersFor(url.pathname)), 'Content-Type': TYPES[path.extname(target)] ?? 'application/octet-stream' })
  res.end(req.method === 'HEAD' ? undefined : body)
}).listen(port, () => console.log(`Ascend site + demo preview: http://localhost:${port}`))
