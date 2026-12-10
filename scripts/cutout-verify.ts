/**
 * Checks that every cut-out of a pack shows the champion and the skin of its key (05/12/2026, after Braum_24
 * "Sugar Rush" was found showing Evelynn). Run before any upload of the hosted pack:
 *
 *   npm run cutout:verify                                  the hosted pack (../cutout-pack-hosted)
 *   npm run cutout:verify -- --dir D:\DEV\NexusMind\cutout-pack
 *   npm run cutout:verify -- --keys Braum_24,Gragas_7      a few keys only
 *   npm run cutout:verify -- --all                         also entries the manifest marks refused
 *
 * For each manifest entry:
 *   - the key must be a skin of that champion in Data Dragon's championFull.json at the manifest's version, with a
 *     splash of its own (not a chroma), and the entry's champion name must be that champion's;
 *   - the WebP must be a crop of that skin's Data Dragon splash (match score), and must lie on the champion that
 *     Riot's loading-screen art of that skin is framed on (src/lib/cutoutVerifyCore.ts).
 * An entry passes only with verdict "ok", or "unproven" when the manifest records a reviewed exception
 * (`"proof": "reviewed"`, set by hand after looking at it, see docs/notes/RAPPORT_DETOURES_05-12.md).
 *
 * Writes <dir>/../cutout-audit/verify-<folder>.json (every result) and verify-<folder>.html (every failure, with
 * the splash, the loading art's box in green and the cut-out's box in red). Exit code 1 when anything fails.
 */
import { spawn } from 'child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { constants, homedir, setPriority } from 'os'
import { basename, join, resolve } from 'path'
import sharp from 'sharp'
import { SUBJECT_RULES, judgeSubject, looksLikeGroup, silhouetteAreas, locateCutout, locateCentered, locateLoading, locateTile, toGray, type Box, type Gray, type RefMatch, type SubjectCheck } from '../src/lib/cutoutVerifyCore'

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] : undefined
}
const DIR = resolve(arg('dir') ?? join(__dirname, '..', '..', 'cutout-pack-hosted'))
const KEYS = arg('keys')?.split(',').map((s) => s.trim()).filter(Boolean)
const ALL = process.argv.includes('--all')
// 2 processes at low priority by default: 12 at full speed made the PC lag (05/12). --jobs N to change it.
const JOBS = Math.max(1, Number(arg('jobs') ?? 2))
try { setPriority(constants.priority.PRIORITY_LOW) } catch { /* keep the default */ }
const HOME = join(process.env.LOCALAPPDATA ?? join(homedir(), '.cache'), 'AscendCutout')
const DDRAGON = 'https://ddragon.leagueoflegends.com'

async function fetchRetry(url: string, tries = 4): Promise<Response> {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url)
      if (res.ok || res.status === 403 || res.status === 404) return res
      throw new Error(`HTTP ${res.status}`)
    } catch (err) {
      if (i >= tries) throw err
      await new Promise((r) => setTimeout(r, 2000 * i))
    }
  }
}

/** A Data Dragon image, cached under %LOCALAPPDATA%\AscendCutout\<kind>. */
export async function ddImage(kind: 'splash' | 'loading' | 'tiles', key: string, num: number): Promise<Buffer | null> {
  const dir = join(HOME, kind)
  mkdirSync(dir, { recursive: true })
  const file = join(dir, `${key}_${num}.jpg`)
  if (existsSync(file)) return readFileSync(file)
  const res = await fetchRetry(`${DDRAGON}/cdn/img/champion/${kind}/${key}_${num}.jpg`)
  if (!res.ok) return null
  const buf = Buffer.from(await res.arrayBuffer())
  writeFileSync(file, buf)
  return buf
}

export async function grayOf(buf: Buffer | string): Promise<Gray> {
  const { data, info } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  return toGray(data, info.width, info.height, info.channels)
}

export type SkinIndex = Map<string, { champion: string; name: string; chroma: boolean }>

/** Data Dragon champion id → numeric key ("Braum" → 201), filled by skinIndex; CommunityDragon's skin ids use it. */
const championKeys = new Map<string, number>()

export async function skinIndex(version: string): Promise<SkinIndex> {
  const res = await fetchRetry(`${DDRAGON}/cdn/${version}/data/en_US/championFull.json`)
  const data = (await res.json()) as { data: Record<string, { id: string; key: string; name: string; skins: Array<{ num: number; name: string; parentSkin?: number }> }> }
  const out: SkinIndex = new Map()
  for (const c of Object.values(data.data)) {
    championKeys.set(c.id, Number(c.key))
    for (const s of c.skins) out.set(`${c.id}_${s.num}`, { champion: c.name, name: s.num === 0 ? c.name : s.name, chroma: s.parentSkin !== undefined })
  }
  return out
}

const CDRAGON = 'https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default'
let cdSkins: Promise<Record<string, { splashPath?: string }>> | null = null

/**
 * The skin's "centered" splash from CommunityDragon (Riot's re-framing of the art on the champion), cached under
 * %LOCALAPPDATA%\AscendCutout\centered. Null when it cannot be read.
 */
export async function centeredSplash(champ: string, num: number): Promise<Buffer | null> {
  const dir = join(HOME, 'centered')
  mkdirSync(dir, { recursive: true })
  const file = join(dir, `${champ}_${num}.jpg`)
  if (existsSync(file)) return readFileSync(file)
  const champKey = championKeys.get(champ)
  if (champKey === undefined) return null
  cdSkins ??= (async () => {
    const cache = join(HOME, 'cd-skins.json')
    if (existsSync(cache)) return JSON.parse(readFileSync(cache, 'utf8'))
    const res = await fetchRetry(`${CDRAGON}/v1/skins.json`)
    const text = await res.text()
    writeFileSync(cache, text)
    return JSON.parse(text)
  })()
  const path = (await cdSkins)[String(champKey * 1000 + num)]?.splashPath
  if (!path?.startsWith('/lol-game-data/assets/')) return null
  const res = await fetchRetry(`${CDRAGON}/${path.slice('/lol-game-data/assets/'.length).toLowerCase()}`)
  if (!res.ok) return null
  const buf = Buffer.from(await res.arrayBuffer())
  writeFileSync(file, buf)
  return buf
}

export interface VerifyResult extends Partial<SubjectCheck> {
  key: string
  name?: string
  pass: boolean
  reason: string
}

/** Grey level and alpha of a cut-out (a WebP with alpha). */
export async function cutoutBitmap(file: string | Buffer): Promise<{ gray: Gray; alpha: Uint8Array }> {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const alpha = new Uint8Array(info.width * info.height)
  for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3]
  return { gray: toGray(data, info.width, info.height, 4), alpha }
}

/** Where the skin's loading art, tile and centered splash sit in its splash (null when there is none). */
export async function references(champ: string, num: number, splash: Gray): Promise<{ loading: RefMatch | null; tile: RefMatch | null; centered: RefMatch | null }> {
  const lb = await ddImage('loading', champ, num)
  const tb = await ddImage('tiles', champ, num)
  const cb = await centeredSplash(champ, num).catch(() => null)
  return {
    loading: lb ? locateLoading(splash, await grayOf(lb)) : null,
    tile: tb ? locateTile(splash, await grayOf(tb)) : null,
    centered: cb ? locateCentered(splash, await grayOf(cb)) : null,
  }
}

export function reasonOf(c: SubjectCheck): string {
  if (c.verdict === 'ok') return 'ok'
  if (c.cutoutScore < 0.85) return 'le détouré ne vient pas de la splash de ce skin'
  if (c.verdict === 'unproven') return 'ni l’art de chargement ni la vignette retrouvés dans la splash : pas de preuve automatique'
  return 'le détouré n’est pas sur le champion cadré par Riot (autre personnage)'
}

/** The whole check for one cut-out file (a WebP with alpha) against its key. */
export async function verifyCutout(key: string, file: string | Buffer, index: SkinIndex, entryChampion?: string, source?: string): Promise<VerifyResult> {
  const known = index.get(key)
  if (!known) return { key, pass: false, reason: 'clé inconnue de championFull.json (numéro de skin faux)' }
  if (known.chroma) return { key, name: known.name, pass: false, reason: 'chroma : pas de splash propre' }
  if (entryChampion !== undefined && entryChampion !== known.champion) return { key, name: known.name, pass: false, reason: `champion du manifeste « ${entryChampion} » ≠ « ${known.champion} »` }
  const [champ, num] = key.split(/_(?=\d+$)/)
  // Cut from Riot's loading art of this skin (06/12, group splashes): it must be a cut of that very picture, which
  // Riot frames on the champion. Several silhouettes still go to a person (Kled and Skaarl are one champion).
  if (source === 'loading') {
    const buf = await ddImage('loading', champ, Number(num))
    if (!buf) return { key, name: known.name, pass: false, reason: 'art de chargement introuvable sur Data Dragon' }
    const { gray, alpha } = await cutoutBitmap(file)
    const at = locateCutout(await grayOf(buf), gray, alpha)
    const base = { cutoutScore: +at.score.toFixed(3), cutoutBox: { x: at.x, y: at.y, w: gray.w, h: gray.h }, loading: null, tile: null }
    if (at.score < SUBJECT_RULES.minCutoutScore) return { key, name: known.name, pass: false, reason: 'pas une découpe de l’art de chargement de ce skin', verdict: 'wrong', ...base }
    return { key, name: known.name, pass: false, reason: 'découpe de l’art de chargement : relecture à l’œil requise', verdict: 'unproven', ...base }
  }
  const splashBuf = await ddImage('splash', champ, Number(num))
  if (!splashBuf) return { key, name: known.name, pass: false, reason: 'splash introuvable sur Data Dragon' }
  const splash = await grayOf(splashBuf)
  const { gray, alpha } = await cutoutBitmap(file)
  const refs = await references(champ, Number(num), splash)
  const at = locateCutout(splash, gray, alpha)
  const check = judgeSubject(refs.loading, refs.tile, at, alpha, gray.w, gray.h, refs.centered)
  // Several characters standing apart (05/12): never passed automatically, a person decides.
  const areas = silhouetteAreas(alpha, gray.w, gray.h)
  if (check.verdict === 'ok' && looksLikeGroup(areas)) {
    return { key, name: known.name, pass: false, reason: 'plusieurs silhouettes séparées : plusieurs personnages probables, à relire', ...check, verdict: 'unproven' }
  }
  return { key, name: known.name, pass: check.verdict === 'ok', reason: reasonOf(check), ...check }
}

/** Splash preview: loading art's box in green, tile in blue, cut-out in red, head as a dot. JPEG data URL. */
export async function proofImage(key: string, r: Partial<SubjectCheck>): Promise<string | null> {
  const [champ, num] = key.split(/_(?=\d+$)/)
  const buf = await ddImage('splash', champ, Number(num))
  if (!buf) return null
  const meta = await sharp(buf).metadata()
  const k = 480 / (meta.width ?? 1215)
  const W = 480
  const H = Math.round((meta.height ?? 717) * k)
  const b = (x: Box | undefined, c: string): string => x ? `<rect x="${x.x * k}" y="${x.y * k}" width="${x.w * k}" height="${x.h * k}" fill="none" stroke="${c}" stroke-width="3"/>` : ''
  const dot = ''
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${r.loading?.found ? b(r.loading.box, '#3f3') : ''}${r.tile?.found ? b(r.tile.box, '#39f') : ''}${b(r.cutoutBox, '#f33')}${dot}</svg>`
  const out = await sharp(buf).resize(W, H).composite([{ input: Buffer.from(svg) }]).jpeg({ quality: 70 }).toBuffer()
  return `data:image/jpeg;base64,${out.toString('base64')}`
}

interface Manifest { ddragon: string; skins: Record<string, { champion: string; status?: string; proof?: string; source?: string }> }

async function main(): Promise<void> {
  const manifest = JSON.parse(readFileSync(join(DIR, 'manifest.json'), 'utf8')) as Manifest
  const index = await skinIndex(manifest.ddragon)
  const allKeys = Object.keys(manifest.skins).filter((k) => (KEYS ? KEYS.includes(k) : ALL || (manifest.skins[k].status ?? 'ok') === 'ok'))
  const outDir = join(DIR, '..', 'cutout-audit')
  mkdirSync(outDir, { recursive: true })
  const tag = basename(DIR)
  // --shard i/n: one of the child processes started below; checks every n-th key and writes its part.
  const shard = arg('shard')?.split('/').map(Number)
  const keys = shard ? allKeys.filter((_, i) => i % shard[1] === shard[0]) : allKeys
  if (!shard) console.log(`${keys.length} détourés à vérifier dans ${DIR} (Data Dragon ${manifest.ddragon}), ${JOBS} processus`)
  const results: VerifyResult[] = []
  if (!shard && JOBS > 1 && keys.length > JOBS * 4) {
    const parts = Array.from({ length: JOBS }, (_, j) => join(outDir, `verify-${tag}.part${j}.json`))
    const passOn = process.argv.slice(2).filter((a, i, all) => a !== '--jobs' && all[i - 1] !== '--jobs')
    await Promise.all(parts.map((_, j) => new Promise<void>((done, fail) => {
      const child = spawn(process.execPath, [...process.execArgv, __filename, ...passOn, '--shard', `${j}/${JOBS}`], { stdio: 'inherit' })
      child.on('exit', (code) => (code === 0 ? done() : fail(new Error(`processus ${j} : code ${code}`))))
    })))
    for (const p of parts) { results.push(...(JSON.parse(readFileSync(p, 'utf8')) as VerifyResult[])); rmSync(p) }
    const order = new Map(keys.map((k, i) => [k, i]))
    results.sort((a, b) => (order.get(a.key) ?? 0) - (order.get(b.key) ?? 0))
  } else for (const [i, key] of keys.entries()) {
    const file = join(DIR, `${key}.webp`)
    let r: VerifyResult
    if (!existsSync(file)) r = { key, pass: false, reason: 'fichier absent' }
    else r = await verifyCutout(key, file, index, manifest.skins[key].champion, manifest.skins[key].source)
    // A person looked at it next to the official tile (Annie with Tibbers, wide poses): that decides, as long as the
    // file really is a cut of this skin's splash.
    if (!r.pass && r.verdict !== undefined && (r.cutoutScore ?? 0) >= 0.85 && manifest.skins[key].proof === 'reviewed') { r.pass = true; r.reason = `exception relue (proof: reviewed, contrôle : ${r.verdict})` }
    results.push(r)
    if (!r.pass || (i + 1) % 50 === 0) console.log(`[${shard ? `${shard[0]}:` : ''}${i + 1}/${keys.length}] ${key.padEnd(18)} ${r.pass ? 'ok ' : 'NON'} ${r.reason} (load ${r.loading?.score ?? '-'}/${r.loading?.inside ?? '-'}/${r.loading?.cover ?? '-'}, tile ${r.tile?.score ?? '-'}/${r.tile?.inside ?? '-'}/${r.tile?.cover ?? '-'}, cut ${r.cutoutScore ?? '-'})`)
  }
  if (shard) {
    writeFileSync(join(outDir, `verify-${tag}.part${shard[0]}.json`), JSON.stringify(results))
    return
  }
  writeFileSync(join(outDir, `verify-${tag}.json`), JSON.stringify({ dir: DIR, ddragon: manifest.ddragon, at: new Date().toISOString(), results }, null, 1))
  const failed = results.filter((r) => !r.pass)
  const figs: string[] = []
  for (const r of failed) {
    const img = await proofImage(r.key, r)
    figs.push(`<figure><div><img src="${r.key}.webp" onerror="this.remove()">${img ? `<img src="${img}">` : ''}</div><figcaption><b>${r.key}</b> ${r.name ?? ''} — ${r.reason}<br>loading ${r.loading?.score ?? '-'} (corps ${r.loading?.inside ?? '-'}, visage ${r.loading?.cover ?? '-'}) · vignette ${r.tile?.score ?? '-'} (corps ${r.tile?.inside ?? '-'}, visage ${r.tile?.cover ?? '-'}) · cut ${r.cutoutScore ?? '-'}</figcaption></figure>`)
  }
  writeFileSync(join(outDir, `verify-${tag}.html`), `<!doctype html><meta charset="utf-8"><base href="${DIR.replace(/\\/g, '/')}/"><title>verify ${tag}</title>
<style>body{background:#120b19;color:#E4C285;font:13px system-ui}figure{display:inline-block;margin:6px;border:1px solid #E4C28555;padding:4px;vertical-align:top}figure div{display:flex;gap:4px;align-items:flex-end}figure img:first-child{height:260px;background:#2a1b3d}figure img+img{height:260px}figcaption{max-width:700px}</style>
<h1>${failed.length} échecs / ${results.length}</h1>${figs.join('\n')}`)
  console.log(`\n${results.length - failed.length} ok, ${failed.length} en échec → ${join(outDir, `verify-${tag}.html`)}`)
  if (failed.length) process.exit(1)
}

if (require.main === module) {
  main().catch((err) => {
    console.error('\nÉchec :', err instanceof Error ? err.message : err)
    process.exit(2)
  })
}
