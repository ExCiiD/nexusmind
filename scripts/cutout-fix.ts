/**
 * Cuts out skins again, aimed at the right champion (05/12/2026). The pack (cutout-pack.ts) cuts the most salient
 * figure of the whole splash; on a group splash that can be another champion. Here the models only see the part of
 * the splash where Riot's own crops of that skin (its tile and its loading art, located by cutoutVerifyCore) put the
 * champion, and every result must then pass the same check as the hosted pack (cutout-verify.ts): a cut-out that
 * cannot be proven to show the champion of its key is not kept.
 *
 *   npm run cutout:fix -- --keys Braum_24,Gragas_7
 *   npm run cutout:fix -- --from D:\DEV\NexusMind\cutout-audit\todo.json   ({ "keys": [...] })
 *   npm run cutout:fix -- --keys Braum_24 --crop Braum_24=380-760   columns chosen by a person (splash px)
 *   npm run cutout:fix -- --out D:\DEV\NexusMind\cutout-fix                 (default)
 *
 * Output: <out>/<Key>_<num>.webp for each kept cut-out, <out>/fix.json (every result: kept or why not) and
 * <out>/review.html (every kept cut-out on the card's violet, next to its splash with the boxes, for a person to
 * look at before anything is hosted). Resumable: keys already in fix.json are skipped unless --redo.
 */
import { spawnSync } from 'child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { constants, homedir, setPriority } from 'os'
import { join, resolve } from 'path'
import * as ort from 'onnxruntime-node'
import sharp from 'sharp'
import { CUTOUT_MODELS, buildCutout, composeRgba, maskFromLogits, toInputTensor, type Rect } from '../src/lib/championCutoutCore'
import { SUBJECT_RULES, type Box, type RefMatch } from '../src/lib/cutoutVerifyCore'
import { ddImage, grayOf, proofImage, references, skinIndex, verifyCutout, type VerifyResult } from './cutout-verify'

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] : undefined
}
const OUT = resolve(arg('out') ?? join(__dirname, '..', '..', 'cutout-fix'))
const REDO = process.argv.includes('--redo')
const PAUSE_MS = Math.max(0, Number(arg('pause') ?? 1500))
const HOME = join(process.env.LOCALAPPDATA ?? join(homedir(), '.cache'), 'AscendCutout')

interface FixEntry extends Partial<VerifyResult> { key: string; kept: boolean; why: string; crop?: Rect; w?: number; h?: number; attempt?: string }

/** The columns where the champion is, from the references found (the loading art first: it frames the whole body). */
export function champCrops(loading: RefMatch | null, tile: RefMatch | null, W: number, H: number, centered: RefMatch | null = null): Array<{ name: string; rect: Rect }> {
  const clip = (x0: number, x1: number): Rect => {
    const a = Math.max(0, Math.round(x0))
    const b = Math.min(W, Math.round(x1))
    return { x: a, y: 0, w: Math.max(1, b - a), h: H }
  }
  const out: Array<{ name: string; rect: Rect }> = []
  const lb: Box | null = loading && loading.score >= SUBJECT_RULES.minRefScore ? loading.box : null
  const tb: Box | null = tile && tile.score >= SUBJECT_RULES.minRefScore ? tile.box : null
  // Riot's own frame first, in both directions (06/12, the user: "you have the right character zoomed in, then the
  // cut-out zooms out"): widening the columns brings the other characters of a group splash back in.
  const box = (b: Box): Rect => {
    const x = Math.max(0, Math.round(b.x))
    const y = Math.max(0, Math.round(b.y))
    return { x, y, w: Math.max(1, Math.min(W, Math.round(b.x + b.w)) - x), h: Math.max(1, Math.min(H, Math.round(b.y + b.h)) - y) }
  }
  if (lb) out.push({ name: 'loading-exact', rect: box(lb) })
  // The centered splash first: Riot's own framing of the whole art on this champion (05/12, the Braum_33 case).
  // Only to aim the crop, a weaker match is enough (0.7); the result must still pass the check (0.8) to be kept.
  const cb: Box | null = centered && centered.score >= 0.7 ? centered.box : null
  // Only to aim (the check still decides): a loading art redrawn a little still points at the champion.
  if (!lb && loading && loading.score >= 0.6) out.push({ name: 'loading-aim', rect: box(loading.box) })
  // The middle of the centered splash, in both directions: the whole of it is wider than the champion.
  if (cb) out.push({ name: 'centered-core', rect: box({ x: cb.x + cb.w * 0.25, y: cb.y, w: cb.w * 0.5, h: cb.h }) })
  if (cb) out.push({ name: 'centered-70%', rect: clip(cb.x + cb.w * 0.15, cb.x + cb.w * 0.85) })
  if (lb) out.push({ name: 'loading+15%', rect: clip(lb.x - lb.w * 0.15, lb.x + lb.w * 1.15) })
  if (tb) out.push({ name: 'tile±1w', rect: clip(tb.x - tb.w, tb.x + tb.w * 2) })
  if (lb) out.push({ name: 'loading', rect: clip(lb.x, lb.x + lb.w) })
  if (tb) out.push({ name: 'tile±0.5w', rect: clip(tb.x - tb.w * 0.5, tb.x + tb.w * 1.5) })
  return out
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true })
  const from = arg('from')
  const keys = arg('keys')?.split(',').map((s) => s.trim()).filter(Boolean)
    ?? (from ? (JSON.parse(readFileSync(from, 'utf8')) as { keys: string[] }).keys : [])
  if (!keys.length) throw new Error('--keys ou --from requis')
  const version = arg('ddragon') ?? '16.23.1'
  const index = await skinIndex(version)
  const fixFile = join(OUT, 'fix.json')
  const fix: { ddragon: string; entries: Record<string, FixEntry> } = existsSync(fixFile) ? JSON.parse(readFileSync(fixFile, 'utf8')) : { ddragon: version, entries: {} }
  const todo = keys.filter((k) => REDO || !fix.entries[k])
  console.log(`${todo.length} skins à refaire → ${OUT}`)

  // Light on the PC (05/12: a full-speed run froze it): low priority and 2 threads by default (--threads N).
  try { setPriority(constants.priority.PRIORITY_LOW) } catch { /* not allowed: keep the default */ }
  const threads = Math.max(1, Number(arg('threads') ?? 2))
  const opts = {
    graphOptimizationLevel: 'all' as const, enableCpuMemArena: false, enableMemPattern: false,
    intraOpNumThreads: threads, interOpNumThreads: 1, executionMode: 'sequential' as const,
    // Processor only, always: never the graphics card without the user's explicit permission (DECISIONS 05/12).
    executionProviders: ['cpu'],
  }
  const sessions: ort.InferenceSession[] = []
  for (const m of CUTOUT_MODELS) sessions.push(await ort.InferenceSession.create(join(HOME, 'models', `${m.id}.onnx`), opts))
  console.log(`Fournisseur : CPU seul, ${threads} threads, priorité basse, pause ${PAUSE_MS} ms entre les images`)

  // If the PC answers slowly (a trivial command takes over 3 s), wait before going on.
  const pcIsSlow = (): boolean => {
    const t = Date.now()
    spawnSync('cmd', ['/c', 'ver'], { timeout: 30_000 })
    return Date.now() - t > 3000
  }

  const save = (): void => {
    writeFileSync(`${fixFile}.part`, JSON.stringify(fix, null, 1))
    renameSync(`${fixFile}.part`, fixFile)
  }

  for (const [i, key] of todo.entries()) {
    await new Promise((r) => setTimeout(r, PAUSE_MS))
    while (pcIsSlow()) {
      console.log('PC lent : pause de 60 s')
      await new Promise((r) => setTimeout(r, 60_000))
    }
    const known = index.get(key)
    const [champ, numS] = key.split(/_(?=\d+$)/)
    const num = Number(numS)
    let entry: FixEntry
    const jpg = known && !known.chroma ? await ddImage('splash', champ, num) : null
    if (!known || known.chroma) entry = { key, kept: false, why: 'pas un skin avec splash dans championFull.json' }
    else if (!jpg) entry = { key, kept: false, why: 'splash introuvable sur Data Dragon' }
    else {
      const splashGray = await grayOf(jpg)
      const refs = await references(champ, num, splashGray)
      // A person may give the columns (after looking at the splash); the result still has to pass the check.
      const manual = (arg('crop') ?? '').split(',').map((c) => /^(\w+)=(\d+)-(\d+)$/.exec(c.trim())).find((m) => m && m[1] === key)
      const crops = manual
        ? [{ name: `manuel ${manual[2]}-${manual[3]}`, rect: { x: Number(manual[2]), y: 0, w: Number(manual[3]) - Number(manual[2]), h: splashGray.h } }]
        : champCrops(refs.loading, refs.tile, splashGray.w, splashGray.h, refs.centered)
      entry = { key, kept: false, why: 'ni l’art de chargement ni la vignette retrouvés dans la splash : impossible de garantir le champion' }
      if (crops.length) {
        const { data, info } = await sharp(jpg).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
        const { width: w, height: h } = info
        const bgra = new Uint8Array(data.length)
        for (let p = 0; p < data.length; p += 4) { bgra[p] = data[p + 2]; bgra[p + 1] = data[p + 1]; bgra[p + 2] = data[p]; bgra[p + 3] = 255 }
        const tries: string[] = []
        for (const c of crops) {
          const masks: Uint8Array[] = []
          for (const [k, m] of CUTOUT_MODELS.entries()) {
            const n = m.inputSize
            const res = await sessions[k].run({ [sessions[k].inputNames[0]]: new ort.Tensor('float32', toInputTensor(bgra, w, h, c.rect, n, m.mean, m.std), [1, 3, n, n]) })
            const part = maskFromLogits(res[sessions[k].outputNames[0]].data as Float32Array, n, c.rect.w, c.rect.h)
            // Pasted back into the whole splash; a crop edge inside the splash fades out instead of cutting straight.
            const full = new Uint8Array(w * h)
            const band = Math.max(1, Math.round(c.rect.w * 0.08))
            const fade = (x: number, y: number): number => {
              const l = c.rect.x > 0 ? Math.min(1, x / band) : 1
              const r = c.rect.x + c.rect.w < w ? Math.min(1, (c.rect.w - 1 - x) / band) : 1
              // Top edge stays sharp (heads are often framed right under it); only an inner bottom edge fades.
              const b = c.rect.y + c.rect.h < h ? Math.min(1, (c.rect.h - 1 - y) / band) : 1
              const t = Math.max(0, Math.min(l, r, b))
              return t * t * (3 - 2 * t)
            }
            for (let y = 0; y < c.rect.h; y++) {
              for (let x = 0; x < c.rect.w; x++) full[(c.rect.y + y) * w + c.rect.x + x] = Math.round(part[y * c.rect.w + x] * fade(x, y))
            }
            masks.push(full)
          }
          const cut = buildCutout(bgra, w, h, masks)
          if (!cut) { tries.push(`${c.name}: refusé par l’algorithme (fond gardé ou fragment)`); continue }
          const rgba = composeRgba(bgra, w, cut.rect, cut.alpha)
          const webp = await sharp(Buffer.from(rgba), { raw: { width: cut.rect.w, height: cut.rect.h, channels: 4 } })
            .webp({ quality: 85, alphaQuality: 90, effort: 5 }).toBuffer()
          const v = await verifyCutout(key, webp, index, known.champion)
          if (!v.pass) { tries.push(`${c.name}: ${v.reason}`); continue }
          writeFileSync(join(OUT, `${key}.webp`), webp)
          entry = { ...v, key, kept: true, why: 'ok', crop: c.rect, w: cut.rect.w, h: cut.rect.h, attempt: c.name }
          break
        }
        if (!entry.kept && tries.length) entry.why = tries.join(' ; ')
      }
    }
    fix.entries[key] = entry
    save()
    console.log(`[${i + 1}/${todo.length}] ${key.padEnd(18)} ${entry.kept ? `gardé (${entry.attempt})` : `NON — ${entry.why}`}`)
  }
  for (const s of sessions) await s.release()

  // Review page: every kept cut-out on the card's violet, beside its splash with the boxes.
  const figs: string[] = []
  for (const e of Object.values(fix.entries).filter((x) => x.kept)) {
    const img = await proofImage(e.key, e)
    figs.push(`<figure><div><img class="cut" src="${e.key}.webp">${img ? `<img src="${img}">` : ''}</div><figcaption><b>${e.key}</b> ${e.name ?? ''} (${e.attempt})</figcaption></figure>`)
  }
  writeFileSync(join(OUT, 'review.html'), `<!doctype html><meta charset="utf-8"><title>cutout-fix</title>
<style>body{background:#120b19;color:#E4C285;font:13px system-ui}figure{display:inline-block;margin:6px;border:1px solid #E4C28555;padding:4px;vertical-align:top}figure div{display:flex;gap:4px;align-items:flex-end}img.cut{height:240px;background:radial-gradient(130% 80% at 50% 0,#432a5e,#1f1430 48%,#0c0812)}figure img+img{height:240px}</style>
<h1>${figs.length} détourés refaits</h1>${figs.join('\n')}`)
  const kept = Object.values(fix.entries).filter((x) => x.kept).length
  console.log(`\nTerminé : ${kept} gardés / ${Object.keys(fix.entries).length}. Relire : ${join(OUT, 'review.html')}`)
}

if (require.main === module) {
  main().catch((err) => {
    console.error('\nÉchec :', err instanceof Error ? err.message : err)
    process.exit(1)
  })
}
