/**
 * Site demo guard (docs/contracts/site-demo.md § 2, § 4), run after `vite build` by `npm run demo:build`.
 * Fails when the built demo (site/public/demo) prints a real name of the deny list, or names a network host the
 * demo must not call in a way that would work (a Supabase project URL or a key).
 */
import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ALLOWED, DENYLIST } from './names.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const out = path.join(here, '..', 'site', 'public', 'demo')

async function* files(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) yield* files(p)
    else yield p
  }
}

/** Every value of the repo's .env files long enough to be a secret (8 characters or more), with its name. */
const ENV = []
for (const name of ['.env', '.env.local', '.env.production']) {
  const text = await readFile(path.join(here, '..', name), 'utf8').catch(() => '')
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/)
    const value = m?.[2].trim().replace(/^(['"])(.*)\1$/, '$2')
    if (m && value && value.length >= 8 && !/^https?:\/\/[^/]*$/.test(value)) ENV.push([m[1], value])
  }
}
const KEY_SHAPES = [
  ['OpenAI-style key (sk-…)', /\bsk-[A-Za-z0-9_-]{16,}/],
  ['Google client secret (GOCSPX-…)', /GOCSPX-[A-Za-z0-9_-]{10,}/],
  ['GitHub token', /\b(ghp|gho|ghs|ghu)_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}/],
  ['Riot API key (RGAPI-…)', /RGAPI-[0-9a-f-]{20,}/i],
  ['Supabase key', /sb_(publishable|secret)_[A-Za-z0-9_-]{10,}/],
  ['JWT', /eyJhbGciOi[A-Za-z0-9_-]{20,}/],
]

const problems = []
let total = 0
for await (const f of files(out)) {
  total += (await stat(f)).size
  if (!/\.(js|html|css|json)$/.test(f)) continue
  let text = await readFile(f, 'utf8')
  for (const re of ALLOWED) text = text.replace(re, '')
  for (const name of DENYLIST) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'giu')
    const hits = text.match(re)
    if (hits) problems.push(`${path.relative(out, f)}: « ${name} » ×${hits.length}`)
  }
  // Cyber C4: no value of the repo's .env and nothing shaped like a key. Only the variable or pattern name is
  // printed, never the value.
  for (const [name, value] of ENV) if (text.includes(value)) problems.push(`${path.relative(out, f)}: contains the value of ${name} from .env`)
  for (const [label, re] of KEY_SHAPES) if (re.test(text)) problems.push(`${path.relative(out, f)}: contains a ${label}`)
}

if (problems.length) {
  console.error('Demo bundle refused:\n  ' + problems.join('\n  '))
  process.exit(1)
}
console.log(`Demo bundle OK (${(total / 1024 / 1024).toFixed(2)} MB in site/public/demo, no deny-listed name, no .env value (${ENV.length} checked), no key)`)
