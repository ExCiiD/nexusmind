#!/usr/bin/env node
/**
 * DECISIONS 07/12/2026 « Extension publiée sur le Chrome Web Store »: builds the Chrome package of browser-extension/
 * and checks it against the store's package rules before the user uploads it. Writes nothing outside release/.
 *
 *   node scripts/build-extension.mjs        → release/browser-extension/ascend-bracket-chrome-<version>.zip
 *
 * The Chrome manifest is the source one without the Firefox-only keys (browser_specific_settings, background.scripts),
 * so the dashboard shows no warning. Checks (the build fails on any):
 *  - MV3; permissions exactly activeTab + scripting; no host_permissions, content_scripts, externally_connectable,
 *    web_accessible_resources, content_security_policy override, update_url, key;
 *  - every file the manifest names exists; icons 16/32/48/128 are PNGs of that size;
 *  - name ≤ 75, short_name ≤ 12, description ≤ 132 characters in every locale; no Toornament / Leamateur in the name;
 *  - no remotely hosted code: no eval, new Function, string timers, importScripts, import(), <script src>, http(s) URL
 *    loaded from a script, fetch / XMLHttpRequest / WebSocket (the extension makes no network call at all);
 *  - only the listed files go in the zip (no README, STORE.md, PUBLISH.md, dot files).
 */
import { readFileSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const AdmZip = require('adm-zip')
const sharp = require('sharp')
const repo = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = join(repo, 'browser-extension')
const errors = []
const fail = (m) => errors.push(m)

const manifest = JSON.parse(readFileSync(join(src, 'manifest.json'), 'utf8'))
const chrome = structuredClone(manifest)
delete chrome.browser_specific_settings
if (chrome.background) chrome.background = { service_worker: chrome.background.service_worker }

// ── Manifest rules ───────────────────────────────────────────────────────────────────────────────────────────────────
if (chrome.manifest_version !== 3) fail('manifest_version must be 3')
if (!/^\d+(\.\d+){0,3}$/.test(chrome.version ?? '')) fail(`version « ${chrome.version} » is not 1 to 4 dot-separated integers`)
if (JSON.stringify([...(chrome.permissions ?? [])].sort()) !== JSON.stringify(['activeTab', 'scripting'])) fail(`permissions must be activeTab + scripting, got ${JSON.stringify(chrome.permissions)}`)
for (const k of ['host_permissions', 'optional_permissions', 'optional_host_permissions', 'content_scripts', 'externally_connectable', 'web_accessible_resources', 'content_security_policy', 'update_url', 'key', 'oauth2']) {
  if (k in chrome) fail(`unexpected manifest key ${k}`)
}
const files = new Set(['manifest.json', 'background.js', 'reader.js'])
const icons = { ...(chrome.icons ?? {}) }
for (const f of Object.values(icons)) files.add(f)
for (const f of Object.values(chrome.action?.default_icon ?? {})) files.add(f)
for (const size of ['16', '32', '48', '128']) if (!icons[size]) fail(`icon ${size} missing`)
for (const [size, f] of Object.entries(icons)) {
  if (!existsSync(join(src, f))) { fail(`${f} missing`); continue }
  const meta = await sharp(join(src, f)).metadata()
  if (meta.format !== 'png' || meta.width !== Number(size) || meta.height !== Number(size)) fail(`${f} must be a ${size}×${size} PNG (is ${meta.format} ${meta.width}×${meta.height})`)
}
if (chrome.background?.service_worker !== 'background.js') fail('background.service_worker must be background.js')

// ── Locales ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const locales = ['fr', 'en']
if (chrome.default_locale !== 'fr') fail('default_locale must be fr')
const msg = (loc, value) => {
  const m = /^__MSG_(\w+)__$/.exec(value ?? '')
  if (!m) return value
  const all = JSON.parse(readFileSync(join(src, '_locales', loc, 'messages.json'), 'utf8'))
  if (!all[m[1]]) fail(`_locales/${loc}: ${m[1]} missing`)
  return all[m[1]]?.message ?? ''
}
for (const loc of locales) {
  const f = join(src, '_locales', loc, 'messages.json')
  if (!existsSync(f)) { fail(`_locales/${loc}/messages.json missing`); continue }
  files.add(`_locales/${loc}/messages.json`)
  const name = msg(loc, chrome.name)
  const short = msg(loc, chrome.short_name)
  const desc = msg(loc, chrome.description)
  if (!name || name.length > 75) fail(`${loc}: name must be 1–75 characters (${name.length})`)
  if (!short || short.length > 12) fail(`${loc}: short_name must be 1–12 characters (${short.length})`)
  if (!desc || desc.length > 132) fail(`${loc}: description must be 1–132 characters (${desc.length})`)
  if (/toornament|leamateur/i.test(name) || /toornament|leamateur/i.test(short)) fail(`${loc}: no third-party site in the name`)
  // Every message key used by background.js exists in each locale.
  const all = JSON.parse(readFileSync(f, 'utf8'))
  for (const [, key] of readFileSync(join(src, 'background.js'), 'utf8').matchAll(/t\('(\w+)'\)/g)) if (key && !all[key]) fail(`${loc}: message ${key} missing`)
  for (const key of ['tooLarge', 'noBracket', 'needHttps', 'cannotRead', 'actionTitle']) if (!all[key]) fail(`${loc}: message ${key} missing`)
}

// ── No remotely hosted or dynamic code, no network ──────────────────────────────────────────────────────────────────
const FORBIDDEN = [
  [/\beval\s*\(/, 'eval'], [/\bnew\s+Function\b/, 'new Function'], [/\bFunction\s*\(\s*['"`]/, 'Function("…")'],
  [/\bset(?:Timeout|Interval)\s*\(\s*['"`]/, 'string timer'], [/\bimportScripts\s*\(/, 'importScripts'], [/\bimport\s*\(/, 'dynamic import'],
  [/<script[^>]*\bsrc\s*=/i, '<script src>'], [/\bfetch\s*\(/, 'fetch'], [/\bXMLHttpRequest\b/, 'XMLHttpRequest'], [/\bWebSocket\b/, 'WebSocket'],
  [/\bsendBeacon\b/, 'sendBeacon'], [/\bdocument\.write\b/, 'document.write'], [/https?:\/\/(?!\.)[a-z0-9.-]+\.[a-z]{2,}\/[^\s'"`]*\.js\b/i, 'remote script URL'],
]
for (const f of [...files].filter((x) => x.endsWith('.js'))) {
  const code = readFileSync(join(src, f), 'utf8')
  for (const [re, what] of FORBIDDEN) if (re.test(code)) fail(`${f}: ${what}`)
}
// The only scheme the extension opens is ours.
if (!/startsWith\('ascend:\/\/bracket-import\?d='\)/.test(readFileSync(join(src, 'background.js'), 'utf8'))) fail('background.js must only open ascend://bracket-import links')

for (const f of files) if (!existsSync(join(src, f))) fail(`${f} missing`)

if (errors.length) {
  console.error(`The package does not pass (${errors.length}):\n- ${errors.join('\n- ')}`)
  process.exit(1)
}

// ── Zip ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
const outDir = join(repo, 'release', 'browser-extension')
mkdirSync(outDir, { recursive: true })
const out = join(outDir, `ascend-bracket-chrome-${chrome.version}.zip`)
rmSync(out, { force: true })
const zip = new AdmZip()
zip.addFile('manifest.json', Buffer.from(JSON.stringify(chrome, null, 2) + '\n'))
for (const f of [...files].filter((x) => x !== 'manifest.json').sort()) zip.addFile(f, readFileSync(join(src, f)))
zip.writeZip(out)
const entries = new AdmZip(out).getEntries().map((e) => e.entryName).sort()
console.log(`OK ${out}\n${entries.map((e) => `  ${e}`).join('\n')}`)
