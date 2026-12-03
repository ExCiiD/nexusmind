/**
 * Trains the minimap ward network (03/12, RAPPORT_03-12_minimap_contexte.md § 3.2 quater) on the cuts of
 * scripts/minimap-ward-dataset.ts, with a cross-validation by game: fold k leaves out the games i with i % FOLDS === k.
 * Local only, no network, no dependency. Usage:
 *   npx tsx scripts/train-ward-net.ts <dataset dir> <out dir>      env FOLD=k (one fold) | FOLD=all (every game), FOLDS, EPOCHS, NEG
 * Writes <out dir>/fold-<k>.wnet (+ .json: the games left out and the patch-level measures).
 */
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { WARD_NET, encodeWardNet, wardNetActs, wardNetForward, type WardNetWeights } from './lib/wardNet'
import { Adam, initWardNet, makeGrads, seeded, wardNetBackward } from './lib/wardNetTrain'

const [dataDir, outDir] = process.argv.slice(2)
if (!dataDir || !outDir) throw new Error('usage: train-ward-net.ts <dataset dir> <out dir>')
const FOLDS = Number(process.env.FOLDS ?? 7), EPOCHS = Number(process.env.EPOCHS ?? 8), NEG = Number(process.env.NEG ?? 3)
const FOLD = process.env.FOLD ?? '0'
const SRC = 19, REC = 8 + SRC * SRC * 3, P = WARD_NET.patch

interface Rec { game: number; label: number; source: number; px: Uint8Array }

function load(): { games: string[]; recs: Rec[] } {
  const games = readdirSync(dataDir).filter((f) => f.endsWith('.bin')).sort()
  const recs: Rec[] = []
  games.forEach((f, gi) => {
    const b = readFileSync(join(dataDir, f))
    for (let o = 0; o + REC <= b.length; o += REC) recs.push({ game: gi, label: b[o], source: b[o + 1], px: new Uint8Array(b.buffer, b.byteOffset + o + 8, SRC * SRC * 3) })
  })
  return { games: games.map((f) => f.replace('.bin', '')), recs }
}

/** 17 × 17 cut of a 19 × 19 record, shifted by (dx, dy) ∈ 0…2 (1 = centred), mirrored when asked. */
function fill(x: Float32Array, px: Uint8Array, dx: number, dy: number, flip: boolean): void {
  let k = 0
  for (let y = 0; y < P; y++) for (let xx = 0; xx < P; xx++) {
    const sx = flip ? dx + (P - 1 - xx) : dx + xx
    const o = ((dy + y) * SRC + sx) * 3
    x[k++] = px[o] / 255 - 0.5; x[k++] = px[o + 1] / 255 - 0.5; x[k++] = px[o + 2] / 255 - 0.5
  }
}

function measure(w: WardNetWeights, recs: Rec[]): Record<string, unknown> {
  const acts = wardNetActs()
  const th = [0.5, 0.7, 0.9]
  const pos = recs.filter((r) => r.label > 0), neg = recs.filter((r) => r.label === 0)
  const out: Record<string, unknown> = { positives: pos.length, negatives: neg.length }
  const pWard = (r: Rec) => { fill(acts.x, r.px, 1, 1, false); const p = wardNetForward(w, acts); return { ward: 1 - p[0], kind: 1 + [p[1], p[2], p[3]].indexOf(Math.max(p[1], p[2], p[3])) } }
  const ps = pos.map((r) => ({ r, ...pWard(r) })), ns = neg.map((r) => ({ r, ...pWard(r) }))
  for (const t of th) {
    const hit = ps.filter((q) => q.ward >= t)
    out[`recall@${t}`] = +(hit.length / Math.max(1, ps.length)).toFixed(3)
    out[`type@${t}`] = +(hit.filter((q) => q.kind === q.r.label).length / Math.max(1, hit.length)).toFixed(3)
    for (const [name, s] of [['random', 0], ['hard', 1], ['near', 2], ['mined', 4]] as const) {
      const sub = ns.filter((q) => q.r.source === s)
      out[`fp-${name}@${t}`] = +(sub.filter((q) => q.ward >= t).length / Math.max(1, sub.length)).toFixed(4)
    }
  }
  return out
}

function main(): void {
  mkdirSync(outDir, { recursive: true })
  const { games, recs } = load()
  const test = (g: number) => FOLD !== 'all' && g % FOLDS === Number(FOLD)
  const train = recs.filter((r) => !test(r.game)), held = recs.filter((r) => test(r.game))
  const pos = train.filter((r) => r.label > 0), neg = train.filter((r) => r.label === 0)
  console.log(`fold ${FOLD}: train ${pos.length} positives / ${neg.length} negatives, held out ${held.length} cuts of ${games.filter((_, i) => test(i)).join(', ')}`)
  const rand = seeded(1 + (FOLD === 'all' ? 99 : Number(FOLD)))
  const w = initWardNet(rand)
  const acts = wardNetActs(), gr = makeGrads(w, acts)
  const opt = new Adam(w, 2e-3)
  const BATCH = 32
  for (let ep = 0; ep < EPOCHS; ep++) {
    opt.setLr(2e-3 * (ep < EPOCHS - 2 ? 1 : 0.3))
    const t0 = Date.now()
    const items: Rec[] = [...pos]
    for (let i = 0; i < NEG * pos.length; i++) items.push(neg[Math.floor(rand() * neg.length)])
    for (let i = items.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [items[i], items[j]] = [items[j], items[i]] }
    let loss = 0, inBatch = 0
    for (const r of items) {
      fill(acts.x, r.px, Math.floor(rand() * 3), Math.floor(rand() * 3), rand() < 0.5)
      wardNetForward(w, acts)
      loss += wardNetBackward(w, acts, r.label, 1, gr)
      if (++inBatch === BATCH) { opt.step(w, gr.g, BATCH); inBatch = 0 }
    }
    if (inBatch) opt.step(w, gr.g, inBatch)
    console.log(`fold ${FOLD} epoch ${ep + 1}/${EPOCHS}: loss ${(loss / items.length).toFixed(4)}, ${Math.round((Date.now() - t0) / 1000)} s`)
  }
  const m = held.length ? measure(w, held) : {}
  console.log(`fold ${FOLD} held out:`, JSON.stringify(m))
  writeFileSync(join(outDir, `fold-${FOLD}.wnet`), encodeWardNet(w))
  writeFileSync(join(outDir, `fold-${FOLD}.json`), JSON.stringify({ fold: FOLD, folds: FOLDS, heldOut: games.filter((_, i) => test(i)), measures: m }, null, 1))
}
main()
