/**
 * Dataset of the minimap ward network (03/12, RAPPORT_03-12_minimap_contexte.md § 3.2 quater, user's go « Tente le
 * réseau »). Read-only on a COPY of the cache, no network. Usage:
 *   npx tsx scripts/minimap-ward-dataset.ts <db copy> <recordings dir> <cache dir of calibrate-minimap-wards> <learned templates dir> <out dir>
 *
 * For each recorded Riot game (match-v5 gives the recorder's team's ward placements: time, placer, type):
 * 1. Localisation. At the placement, the placer's icon is read on the minimap (±2 s). Within 18 px of it, the pixel whose
 *    ward look (correlation with the learned templates) rises most from before (t − 4 … t − 1) to after (median of
 *    t + 3 … t + 15) is the ward. Kept when the rise is clear; otherwise the place is only kept out of the negatives.
 * 2. Cuts of 19 × 19 px:
 *    - positives: the ward at t + 3 … t + 33 (every 2 s), its type as the label;
 *    - near misses: 4-6 px beside a positive (label none), so the network learns to point at the icon;
 *    - hard negatives: places the old colour detector takes for a ward, away from every known ward;
 *    - random negatives: anywhere on the minimap, away from every known ward;
 *    - second round (env MINED = peaks dir of scripts/eval-ward-net.ts scan): the false peaks of the network itself.
 * Writes <out dir>/<matchId>.bin (records of 8 header bytes + 19 × 19 × 3 RGB) and <out dir>/<matchId>.png (the first
 * localisations, to check them by eye).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import sharp from 'sharp'
import { MINIMAP_SPEC, changeMap, locateSquare, type Detection, type PixelMap, type Rgb } from '../electron/main/minimap/minimapCore'
import { probeVideo, readFrames } from '../electron/main/minimap/ffmpegFrames'
import { WARD_KINDS, type WardCandidate, type WardKind } from './lib/minimapWards'
import { alignRead, recordedGames, truthWards, type TruthWard } from './lib/wardCalib'

const [dbPath, recDir, cacheDir, tplDir, outDir] = process.argv.slice(2)
if (!dbPath || !recDir || !cacheDir || !tplDir || !outDir) throw new Error('usage: minimap-ward-dataset.ts <db copy> <recordings dir> <cache dir> <templates dir> <out dir>')
const ffmpeg: string = createRequire(__filename)('ffmpeg-static')

export const DATASET = {
  patch: 19,
  searchPx: 18,
  before: [-4, -1] as const,
  after: [3, 15] as const,
  minAfter: 0.45,
  minRise: 0.2,
  posFrom: 3, posTo: 33, posStep: 2,
  nearMin: 4, nearMax: 6,
  negEverySec: 3, randomPerFrame: 12, hardPerFrame: 8, hardMinScore: 0.45,
  /** Second round: the false peaks of the network's own scan (env MINED = its peaks dir), P ≥ minedMin. */
  minedPerFrame: 12, minedMin: 0.5,
  /** Seconds a ward is kept out of the negatives: stealth ones live 90-150 s; control and farsight until killed (unknown place). */
  lifeSec: { stealth: 160, control: 100000, farsight: 100000 } as Record<WardKind, number>,
  keepOutPx: 8,
  unlocatedKeepOutPx: 22,
  ringSec: 24,
}
const P = DATASET.patch, H = P >> 1, REC = 8 + P * P * 3
export const LABEL: Record<'none' | WardKind, number> = { none: 0, stealth: 1, control: 2, farsight: 3 }
export const SOURCE = { random: 0, hard: 1, near: 2, positive: 3, mined: 4 } as const

/** Mean-centred template on a disc of radius 5 around the centre (the icon), for a plain correlation. */
interface Tpl { kind: WardKind; dx: Int8Array; dy: Int8Array; v: Float32Array }
async function loadTemplates(): Promise<Tpl[]> {
  const out: Tpl[] = []
  for (const kind of WARD_KINDS) {
    const { data, info } = await sharp(join(tplDir, `ward_${kind}.png`)).raw().toBuffer({ resolveWithObject: true })
    const c = info.width >> 1, ch = info.channels
    const dx: number[] = [], dy: number[] = [], v: number[] = []
    for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
      if ((x - c) ** 2 + (y - c) ** 2 > 25) continue
      for (let k = 0; k < 3; k++) { dx.push(x - c); dy.push(y - c); v.push(data[(y * info.width + x) * ch + k]) }
    }
    const m = v.reduce((a, b) => a + b, 0) / v.length
    const vv = v.map((q) => q - m), n = Math.hypot(...vv)
    out.push({ kind, dx: Int8Array.from(dx), dy: Int8Array.from(dy), v: Float32Array.from(vv.map((q) => q / n)) })
  }
  return out
}

/** Best normalised correlation of the templates at (cx, cy); the channel of each value is its index mod 3. */
function lookAt(f: Rgb, tpls: Tpl[], cx: number, cy: number): number {
  let best = -1
  for (const t of tpls) {
    const n = t.v.length
    let s = 0, ss = 0, st = 0
    for (let i = 0; i < n; i++) {
      const x = cx + t.dx[i], y = cy + t.dy[i]
      if (x < 0 || y < 0 || x >= f.w || y >= f.h) return -1
      const p = f.data[(y * f.w + x) * 3 + (i % 3)]
      s += p; ss += p * p; st += p * t.v[i]
    }
    const varI = ss - (s * s) / n
    if (varI > 1e-6) best = Math.max(best, st / Math.sqrt(varI))
  }
  return best
}

const median = (xs: number[]) => { const a = [...xs].sort((p, q) => p - q); return a.length ? a[a.length >> 1] : -1 }

interface Known { x: number; y: number; from: number; to: number; r: number }
interface Located { w: TruthWard; T: number; x: number; y: number; rise: number }

async function gameDataset(g: ReturnType<typeof recordedGames>[number], c: any, tpls: Tpl[], fallback: PixelMap | null): Promise<{ recs: Buffer[]; located: Located[]; unlocated: number; sheet: Buffer[] }> {
  const det = new Map<number, Detection[]>(c.det)
  const al = alignRead(det, c.size, c.guess, g.timeline, fallback)
  if (!al.a) throw new Error(`${g.matchId}: not aligned`)
  const truth = truthWards(g)
  const byT = new Map<number, TruthWard[]>()
  for (const w of truth) { const T = Math.round(w.t + al.offset); byT.set(T + DATASET.after[1] + 1, [...(byT.get(T + DATASET.after[1] + 1) ?? []), w]) }
  const hard = new Map<number, WardCandidate[]>(c.cands.cdragon)
  const minedFile = process.env.MINED ? join(process.env.MINED, `${g.matchId}.json`) : null
  const mined = new Map<number, number[][]>(minedFile && existsSync(minedFile) ? JSON.parse(readFileSync(minedFile, 'utf8')).peaks : [])
  const placerPx = (pid: number, T: number) => { for (const k of [0, -1, 1, -2, 2]) { const d = det.get(T + k)?.find((q) => q.pid === pid); if (d) return d } return null }

  const probe = (await probeVideo(ffmpeg, g.file))!
  if (!Number.isFinite(probe.durationSec)) probe.durationSec = 3600
  const Hh = MINIMAP_SPEC.normHeight, W = Math.round((probe.w * Hh) / probe.h / 2) * 2, C = Math.min(MINIMAP_SPEC.cornerSize, W, Hh)
  const loc: Rgb[] = []
  await readFrames({ ffmpeg, file: g.file, height: Hh, fromSec: 400, durationSec: 360, fps: 1 / 6, crop: { x: W - C, y: Hh - C, w: C, h: C }, onFrame: (f) => { loc.push(f) } }).done
  const sq = locateSquare(changeMap(loc), C, C, 'right')!
  const crop = { x: W - C + sq.x, y: Hh - C + sq.y, w: sq.size, h: sq.size }

  const ring = new Map<number, Rgb>()
  const known: Known[] = []
  const located: Located[] = []
  const posAt = new Map<number, Array<{ x: number; y: number; label: number }>>()
  const recs: Buffer[] = []
  const sheet: Buffer[] = []
  let unlocated = 0
  let rnd = 12345
  const rand = () => { rnd = (rnd * 1103515245 + 12345) & 0x7fffffff; return rnd / 0x7fffffff }
  const cut = (f: Rgb, x: number, y: number, label: number, source: number, sec: number): void => {
    if (x - H < 0 || y - H < 0 || x + H >= f.w || y + H >= f.h) return
    const b = Buffer.alloc(REC)
    b[0] = label; b[1] = source; b.writeUInt16LE(sec, 2); b.writeUInt16LE(x, 4); b.writeUInt16LE(y, 6)
    for (let yy = 0; yy < P; yy++) for (let xx = 0; xx < P; xx++) for (let k = 0; k < 3; k++) b[8 + (yy * P + xx) * 3 + k] = f.data[((y - H + yy) * f.w + (x - H + xx)) * 3 + k]
    recs.push(b)
  }
  const keptOut = (sec: number, x: number, y: number) => known.some((k) => sec >= k.from && sec <= k.to && (k.x - x) ** 2 + (k.y - y) ** 2 <= k.r * k.r)
  const addPositive = (f: Rgb, sec: number, p: { x: number; y: number; label: number }) => {
    // Covered by a champion's icon (centre within 11 px): the ward is not visible enough to learn from.
    if ((det.get(sec) ?? []).some((d) => (d.x - p.x) ** 2 + (d.y - p.y) ** 2 < 11 * 11)) return
    cut(f, p.x, p.y, p.label, SOURCE.positive, sec)
    const a = rand() * 2 * Math.PI, r = DATASET.nearMin + rand() * (DATASET.nearMax - DATASET.nearMin)
    cut(f, Math.round(p.x + r * Math.cos(a)), Math.round(p.y + r * Math.sin(a)), LABEL.none, SOURCE.near, sec)
  }

  await readFrames({
    ffmpeg, file: g.file, height: Hh, fromSec: 0, crop, spanSec: probe.durationSec,
    onFrame: (f, i) => {
      ring.set(i, f)
      ring.delete(i - DATASET.ringSec)
      // 1. Localise the wards placed at i − 16.
      for (const w of byT.get(i) ?? []) {
        const T = Math.round(w.t + al.offset)
        const d = placerPx(w.creator, T)
        if (!d) { unlocated++; continue }
        let best: { x: number; y: number; after: number; rise: number } | null = null
        const R = DATASET.searchPx
        for (let y = Math.round(d.y) - R; y <= Math.round(d.y) + R; y++) for (let x = Math.round(d.x) - R; x <= Math.round(d.x) + R; x++) {
          if ((x - d.x) ** 2 + (y - d.y) ** 2 > R * R) continue
          const after: number[] = [], before: number[] = []
          for (let s = T + DATASET.after[0]; s <= T + DATASET.after[1]; s++) { const fr = ring.get(s); if (fr) after.push(lookAt(fr, tpls, x, y)) }
          for (let s = T + DATASET.before[0]; s <= T + DATASET.before[1]; s++) { const fr = ring.get(s); if (fr) before.push(lookAt(fr, tpls, x, y)) }
          const a = median(after), b = before.length ? Math.max(...before) : -1, rise = a - b
          if (a >= DATASET.minAfter && rise >= DATASET.minRise && (!best || rise > best.rise)) best = { x, y, after: a, rise }
        }
        if (!best) {
          unlocated++
          known.push({ x: d.x, y: d.y, from: T - 2, to: T + DATASET.lifeSec[w.kind], r: DATASET.unlocatedKeepOutPx })
          continue
        }
        located.push({ w, T, x: best.x, y: best.y, rise: best.rise })
        known.push({ x: best.x, y: best.y, from: T - 2, to: T + DATASET.lifeSec[w.kind], r: DATASET.keepOutPx })
        const p = { x: best.x, y: best.y, label: LABEL[w.kind] }
        for (let s = T + DATASET.posFrom; s <= T + DATASET.posTo; s += DATASET.posStep) {
          if (s <= i) { const fr = ring.get(s); if (fr) addPositive(fr, s, p) } else posAt.set(s, [...(posAt.get(s) ?? []), p])
        }
        if (sheet.length < 48) { const fr = ring.get(T + 8); if (fr) { const b = Buffer.alloc(31 * 31 * 3); for (let yy = 0; yy < 31; yy++) for (let xx = 0; xx < 31; xx++) { const sx = Math.min(fr.w - 1, Math.max(0, best.x - 15 + xx)), sy = Math.min(fr.h - 1, Math.max(0, best.y - 15 + yy)); for (let k = 0; k < 3; k++) b[(yy * 31 + xx) * 3 + k] = fr.data[(sy * fr.w + sx) * 3 + k] } sheet.push(b) } }
      }
      // 2. Positives due now.
      for (const p of posAt.get(i) ?? []) addPositive(f, i, p)
      posAt.delete(i)
      // 3. Negatives of the frame 17 s back: every ward placed before it is localised by now.
      const s = i - (DATASET.after[1] + 2)
      const fr = ring.get(s)
      if (fr && s % DATASET.negEverySec === 0 && s > al.offset + 60) {
        for (let k = 0; k < DATASET.randomPerFrame; k++) {
          const x = H + Math.floor(rand() * (fr.w - 2 * H)), y = H + Math.floor(rand() * (fr.h - 2 * H))
          if (!keptOut(s, x, y)) cut(fr, x, y, LABEL.none, SOURCE.random, s)
        }
        const hs = (hard.get(s) ?? []).filter((q) => q.score >= DATASET.hardMinScore && !keptOut(s, q.x, q.y))
        for (let k = 0; k < Math.min(DATASET.hardPerFrame, hs.length); k++) { const q = hs[Math.floor(rand() * hs.length)]; cut(fr, q.x, q.y, LABEL.none, SOURCE.hard, s) }
        const ms = (mined.get(s) ?? []).filter((q) => q[2] >= DATASET.minedMin && !keptOut(s, q[0], q[1]))
        for (let k = 0; k < Math.min(DATASET.minedPerFrame, ms.length); k++) { const q = ms[Math.floor(rand() * ms.length)]; cut(fr, q[0], q[1], LABEL.none, SOURCE.mined, s) }
      }
    },
  }).done
  return { recs, located, unlocated, sheet }
}

async function main(): Promise<void> {
  mkdirSync(outDir, { recursive: true })
  const tpls = await loadTemplates()
  const games = recordedGames(dbPath, recDir)
  const caches = games.map((g) => ({ g, c: existsSync(join(cacheDir, `${g.matchId}.json`)) ? JSON.parse(readFileSync(join(cacheDir, `${g.matchId}.json`), 'utf8')) : null })).filter((x) => x.c)
  const only = process.env.ONLY
  for (const { g, c } of caches) {
    if (only && g.matchId !== only) continue
    if (existsSync(join(outDir, `${g.matchId}.bin`)) && !only) { console.log(`${g.matchId}: already done`); continue }
    try {
      const t0 = Date.now()
      const r = await gameDataset(g, c, tpls, null)
      writeFileSync(join(outDir, `${g.matchId}.bin`), Buffer.concat(r.recs))
      const n = [0, 0, 0, 0, 0]
      for (const b of r.recs) n[b[1]]++
      const tiles = await Promise.all(r.sheet.map(async (b, k) => ({ input: await sharp(b, { raw: { width: 31, height: 31, channels: 3 } }).resize(93, 93, { kernel: 'nearest' }).png().toBuffer(), left: (k % 8) * 96, top: Math.floor(k / 8) * 96 })))
      if (tiles.length) await sharp({ create: { width: 8 * 96, height: Math.ceil(tiles.length / 8) * 96, channels: 3, background: '#400' } }).composite(tiles).png().toFile(join(outDir, `${g.matchId}.png`))
      const kinds = WARD_KINDS.map((k) => `${k[0]}${r.located.filter((x) => x.w.kind === k).length}`).join(' ')
      console.log(`${g.matchId}: located ${r.located.length}/${r.located.length + r.unlocated} (${kinds}), cuts pos ${n[3]} near ${n[2]} hard ${n[1]} mined ${n[4]} random ${n[0]}, ${Math.round((Date.now() - t0) / 1000)} s`)
    } catch (e) { console.log(`${g.matchId}: ${(e as Error).message}`) }
  }
}
void main()
