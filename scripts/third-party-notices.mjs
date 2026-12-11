#!/usr/bin/env node
/**
 * Writes build/THIRD_PARTY_NOTICES.txt: the licenses of everything the installer ships that is not ExCiiD's own code
 * (12/12, docs/notes/PLAN_ANTI_COPIE.md § 2). electron-builder.yml copies it into the installed app's resources folder.
 *
 *   - every production npm dependency (`npm ls --omit=dev --all`): electron-builder packs node_modules, so their MIT /
 *     BSD / Apache notices must travel with them; each package's own license file is copied in full;
 *   - the two FFmpeg builds (gyan.dev « essentials », configured with --enable-gpl --enable-version3: GPL v3), with
 *     where their source is;
 *   - Electron and Chromium ship their own files next to Ascend.exe (LICENSE.electron.txt, LICENSES.chromium.html).
 *
 * Run before a release build: `node scripts/third-party-notices.mjs` (scripts/release.ps1 does it). Exits 1 when a
 * shipped package has no license at all, so nothing goes out unlabelled.
 */
import { execSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(repo, 'build/THIRD_PARTY_NOTICES.txt')

// A fixed command line, no user input in it.
const parseable = execSync('npm ls --omit=dev --all --parseable', { cwd: repo, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
const dirs = [...new Set(parseable.split(/\r?\n/).map((l) => l.trim()).filter(Boolean))].filter((d) => d !== repo && /node_modules/.test(d))

const LICENSE_FILE = /^(licen[cs]e|copying|notice)(\.|-|$)/i
const packages = []
const missing = []
for (const dir of dirs) {
  const pj = join(dir, 'package.json')
  if (!existsSync(pj)) continue
  const p = JSON.parse(readFileSync(pj, 'utf8'))
  const license = typeof p.license === 'string' ? p.license : (p.license?.type ?? (Array.isArray(p.licenses) ? p.licenses.map((l) => l.type ?? l).join(' OR ') : ''))
  const files = readdirSync(dir).filter((f) => LICENSE_FILE.test(f)).sort()
  const texts = files.map((f) => readFileSync(join(dir, f), 'utf8').trim())
  if (!license && !texts.length) missing.push(`${p.name}@${p.version}`)
  packages.push({ name: p.name, version: p.version, license: license || 'see license text', homepage: p.homepage ?? p.repository?.url ?? p.repository ?? '', texts })
}
packages.sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version))
const unique = packages.filter((p, i) => i === 0 || p.name !== packages[i - 1].name || p.version !== packages[i - 1].version)

const ffmpegGpl = readFileSync(join(repo, 'node_modules/ffmpeg-static/ffmpeg.exe.LICENSE'), 'utf8').trim()
const rule = '='.repeat(100)

const parts = [
  'Ascend: third-party notices',
  '',
  'Ascend itself is proprietary (see LICENSE). It ships the third-party components below, each under its own',
  'license. Nothing in Ascend\'s license restricts your rights under these licenses.',
  '',
  rule,
  'FFmpeg (two builds)',
  rule,
  '',
  '  resources/ffmpeg-bin/ffmpeg.exe                              FFmpeg 8.1, « essentials » build by gyan.dev',
  '  resources/app.asar.unpacked/node_modules/ffmpeg-static/      FFmpeg 6.1.1, « essentials » build by gyan.dev',
  '',
  'Both are configured with --enable-gpl --enable-version3 and are therefore distributed under the GNU General',
  'Public License version 3 (text below). Ascend runs them as separate programs; it does not link to them.',
  '',
  'Corresponding source: the FFmpeg source of each version is at https://ffmpeg.org/releases/ (ffmpeg-8.1 and',
  'ffmpeg-6.1.1), and the build scripts and the source of the libraries they include are published by gyan.dev at',
  'https://www.gyan.dev/ffmpeg/builds/. For three years from the date you received this copy of Ascend, you may also',
  'ask the publisher for the complete corresponding source, on a medium customarily used for software interchange,',
  'for no more than the cost of providing it: exciid501@gmail.com.',
  '',
  ffmpegGpl,
  '',
  rule,
  'Electron and Chromium',
  rule,
  '',
  'See LICENSE.electron.txt and LICENSES.chromium.html next to Ascend.exe.',
  '',
  rule,
  `npm packages (${unique.length})`,
  rule,
  '',
  ...unique.map((p) => `  ${p.name}@${p.version}  ${p.license}`),
  '',
  ...unique.flatMap((p) => [
    rule,
    `${p.name}@${p.version}  (${p.license})${p.homepage ? `  ${p.homepage}` : ''}`,
    rule,
    '',
    ...(p.texts.length ? p.texts.flatMap((t) => [t, '']) : [`Licensed under ${p.license}. No license file in the package.`, '']),
  ]),
]

mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, parts.join('\n').replace(/\r\n/g, '\n'))
console.log(`build/THIRD_PARTY_NOTICES.txt: ${unique.length} npm packages, FFmpeg 8.1 and 6.1.1 (GPL v3)`)
if (missing.length) {
  console.error(`No license found for: ${missing.join(', ')}`)
  process.exit(1)
}
