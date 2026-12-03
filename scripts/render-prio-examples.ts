/**
 * Examples of the median line prio (03/12, docs/moteur/RAPPORT_03-12_fiches_session.md § 2), drawn from the user's team
 * session of 01/12 (three custom games read by the League client), read-only on a COPY of the cache.
 * Usage: npx tsx scripts/render-prio-examples.ts <db copy> [outDir]
 * Writes 4 PNG (1200 × 900, theme colours): a proven prio on the objective's side lane, a prio in mid, an estimated
 * prio, a refused case (beyond the line less than 7 s in a row). The map is drawn from the engine's coordinates (no
 * image downloaded). Nothing is fetched; sharp renders the SVG.
 */
import { DatabaseSync } from 'node:sqlite'
import { gunzipSync } from 'node:zlib'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { BARON_PIT, DRAGON_PIT, OUTER_TURRETS, TURRETS, dist, inBaseBox, type Point, type TeamId } from '../src/lib/microReview/geometry'
import { buildLedgerTrack, type LedgerTrack } from '../src/lib/microReview/ledgerCore'
import { objectiveRules, type LaneRead, type ObjectiveRuleEntry } from '../src/lib/microReview/objectiveRules'
import { POSITION_SPEC, type PositionEstimate } from '../src/lib/microReview/positionTrack'
import { SESSION_SHEET_SPEC, lineLevel, medianLineDepth, type Lane } from '../src/lib/microReview/sessionSheetRules'

const dbPath = process.argv[2]
const outDir = process.argv[3] ?? 'docs/moteur/exemples-prio-03-12'
if (!dbPath) throw new Error('usage: render-prio-examples.ts <db copy> [outDir]')

/** The session of 01/12 (team_session_games.our_team_id). */
const GAMES: Array<{ matchId: string; us: TeamId; n: number }> = [
  { matchId: 'EUW1_8062676277', us: 200, n: 1 }, { matchId: 'EUW1_8062746185', us: 100, n: 2 }, { matchId: 'EUW1_8062816778', us: 200, n: 3 },
]

// ── Theme (src/index.css, default theme) ─────────────────────────────────────────────────────────────────────────
const C = {
  ground: '#110C07', surface: '#1B140D', raised: '#261F16', rule: '#4A423A', ruleStrong: '#5F574E', field: '#827A71',
  textLow: '#BBB4AD', text: '#D4CEC8', textHi: '#F3EFEB', accent: '#F3DE8C', fatale: '#FE9C8F', win: '#75D78D', blue: '#81BCEF',
  river: '#2B6E85', side: { 100: '#4E9BE0', 200: '#E24C3A' } as Record<TeamId, string>,
}

// ── Cache ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const decode = (s: string | null) => (s && s.startsWith('gz1:') ? gunzipSync(Buffer.from(s.slice(4), 'base64')).toString('utf-8') : s)
const db = new DatabaseSync(dbPath, { readOnly: true })
const row = (id: string) => db.prepare('SELECT matchJson, timelineJson FROM MatchCache WHERE matchId = ?').get(id) as { matchJson: string; timelineJson: string } | undefined

// ── Reading one lane in one window ───────────────────────────────────────────────────────────────────────────────
const ROLES: Record<Lane, string[]> = { TOP: ['TOP'], MID: ['MIDDLE'], BOT: ['BOTTOM', 'UTILITY'] }
interface Sample { t: number; e: PositionEstimate | null; level: number }
interface LanerTrack { pid: number; team: TeamId; champion: string; role: string; samples: Sample[]; best: { level: number; sec: number; from: number; to: number } }
interface Case {
  game: (typeof GAMES)[number]; tr: LedgerTrack; o: ObjectiveRuleEntry; lane: Lane; read: LaneRead
  laners: LanerTrack[]; title: string; verdict: 'prouvée' | 'estimée' | 'incertaine (≈)' | 'refusée'; why: string
}

function lanerTracks(tr: LedgerTrack, lane: Lane, from: number, to: number): LanerTrack[] {
  const out: LanerTrack[] = []
  for (const p of tr.parts) {
    if (!ROLES[lane].includes(tr.positionOf(p))) continue
    const team = p.teamId as TeamId
    const samples: Sample[] = []
    for (let t = from * 1000; t <= to * 1000; t += 1000) {
      const e = tr.posInfoAt(p.participantId, t)
      samples.push({ t, e, level: lineLevel(e, lane, team) })
    }
    // Longest stretch at each level (1 = estimate beyond, 2 = zone-precise, 3 = whole disc beyond), the best that lasts 7 s.
    let best = { level: 0, sec: 0, from: 0, to: 0 }, longest = { level: 0, sec: 0, from: 0, to: 0 }
    for (let L = 3; L >= 1; L--) {
      let start: number | null = null
      for (let i = 0; i <= samples.length; i++) {
        const ok = i < samples.length && samples[i].level >= L
        if (ok && start == null) start = i
        if (!ok && start != null) {
          const sec = i - start
          if (sec > longest.sec || (sec === longest.sec && L > longest.level)) longest = { level: L, sec, from: samples[start].t, to: samples[i - 1].t }
          if (sec >= SESSION_SHEET_SPEC.prio.holdSec && L > best.level) best = { level: L, sec, from: samples[start].t, to: samples[i - 1].t }
          start = null
        }
      }
    }
    out.push({ pid: p.participantId, team, champion: p.championName, role: tr.positionOf(p), samples, best: best.level ? best : longest })
  }
  return out
}

const KIND: Record<string, string> = { dragon: 'Drake', elder: 'Drake ancestral', grubs: 'Larves', herald: 'Héraut', baron: 'Baron' }
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec) % 60).padStart(2, '0')}`

// ── Picking the four cases ───────────────────────────────────────────────────────────────────────────────────────
const all: Array<Omit<Case, 'title' | 'verdict' | 'why'>> = []
for (const g of GAMES) {
  const r = row(g.matchId)
  if (!r) throw new Error(`${g.matchId} is not in the cache copy`)
  const match = JSON.parse(decode(r.matchJson)!), timeline = JSON.parse(decode(r.timelineJson)!)
  const tr = buildLedgerTrack(match, timeline)!
  const block = objectiveRules(match, timeline, g.us, tr)!
  for (const o of block.objectives) {
    if (!o.window) continue
    const side: Lane = o.side === 'top' ? 'TOP' : 'BOT'
    for (const [lane, read] of [[side, o.sideLane], ['MID', o.mid]] as Array<[Lane, LaneRead]>) {
      all.push({ game: g, tr, o, lane, read, laners: lanerTracks(tr, lane, o.window[0], o.window[1]) })
    }
  }
}
// Game 1 mislabels its roles (a support placed top, report § 6.2): its side lanes are left out of the examples.
const clean = (c: (typeof all)[number]) => !(c.game.n === 1 && c.lane !== 'MID')
const rank = (c: (typeof all)[number]) => (c.read.state === 'ours' ? 0 : 1)
const pick = (pred: (c: (typeof all)[number]) => boolean, used: Set<unknown>) => all.filter((c) => clean(c) && !used.has(c) && pred(c)).sort((a, b) => rank(a) - rank(b) || (b.read.holdSec ?? 0) - (a.read.holdSec ?? 0))[0]
const used = new Set<unknown>()
const holding = (c: (typeof all)[number]) => c.laners.find((l) => l.pid === c.read.holder)!
const c1 = pick((c) => c.lane !== 'MID' && c.read.proof === 'proven' && (c.read.state === 'ours' || c.read.state === 'theirs'), used); used.add(c1)
const c2 = pick((c) => c.lane === 'MID' && (c.read.proof === 'proven' || c.read.proof === 'probable') && (c.read.state === 'ours' || c.read.state === 'theirs'), used); used.add(c2)
const c3 = pick((c) => c.read.proof === 'probable' && (c.read.state === 'ours' || c.read.state === 'theirs'), used); used.add(c3)
const c4 = all.filter((c) => clean(c) && !used.has(c) && c.read.state === 'even')
  .map((c) => ({ c, l: c.laners.filter((l) => l.best.level > 0 && l.best.sec >= 2 && l.best.sec < SESSION_SHEET_SPEC.prio.holdSec).sort((a, b) => b.best.sec - a.best.sec)[0] }))
  .filter((x) => x.l).sort((a, b) => b.l.best.sec - a.l.best.sec)[0]
if (!c1 || !c2 || !c3 || !c4) throw new Error('a case is missing in the session')

const proofWord = (p: LaneRead['proof']): Case['verdict'] => (p === 'proven' ? 'prouvée' : p === 'probable' ? 'estimée' : 'incertaine (≈)')
const levelWhy: Record<number, string> = {
  3: 'tout le disque d’incertitude est au-delà de la ligne pendant ce temps : la position ne peut pas être de l’autre côté',
  2: 'la position estimée est au-delà de la ligne, avec un rayon ≤ 3 700 ; le disque mord sur la ligne, donc « estimée »',
  1: 'la position estimée est au-delà, mais le rayon dépasse 3 700 : « incertaine »',
}
const cases: Case[] = [
  { ...c1, title: 'Prio prouvée, lane du côté de l’objectif', verdict: proofWord(c1.read.proof), why: levelWhy[holding(c1).best.level] },
  { ...c2, title: 'Prio au mid', verdict: proofWord(c2.read.proof), why: levelWhy[holding(c2).best.level] },
  { ...c3, title: 'Prio « estimée »', verdict: proofWord(c3.read.proof), why: levelWhy[holding(c3).best.level] },
  {
    ...c4.c, title: 'Cas refusé : moins de 7 s au-delà', verdict: 'refusée',
    why: `${c4.l.champion} n’est au-delà de la ligne que ${c4.l.best.sec} s d’affilée (${clock(c4.l.best.from / 1000)}-${clock(c4.l.best.to / 1000)}) d’après ses positions, puis en deçà : il faut 7 s. Personne ne tient la lane : « égal ». Entre deux photos de minute la position est estimée en ligne droite, d’où un passage court quand il est au-delà sur une photo et en deçà sur la suivante.`,
  },
]

// ── Drawing ──────────────────────────────────────────────────────────────────────────────────────────────────────
const W = 1200, H = 900, MAP = 860, PAD = 20
const x0Ok = (_: unknown) => true
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
function wrap(s: string, n: number): string[] {
  const out: string[] = []
  let line = ''
  for (const w of s.split(' ')) { if ((line + ' ' + w).trim().length > n) { out.push(line.trim()); line = w } else line += ' ' + w }
  if (line.trim()) out.push(line.trim())
  return out
}

function render(c: Case, index: number): string {
  const [from, to] = c.o.window!
  const own = OUTER_TURRETS[100][c.lane], foe = OUTER_TURRETS[200][c.lane]
  const pit = c.o.kind === 'dragon' || c.o.kind === 'elder' ? DRAGON_PIT : BARON_PIT
  // The view: the lane's two outer turrets and the pit, with a margin (a recall to base leaves the view: clipped).
  const pts: Point[] = [own, foe, pit]
  const x0 = Math.min(...pts.map((p) => p.x)), x1 = Math.max(...pts.map((p) => p.x)), y0 = Math.min(...pts.map((p) => p.y)), y1 = Math.max(...pts.map((p) => p.y))
  const size = Math.max(6500, x1 - x0, y1 - y0) + 3000
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
  const vx = cx - size / 2, vy = cy - size / 2
  const k = MAP / size
  const P = (p: Point) => ({ x: PAD + (p.x - vx) * k, y: PAD + MAP - (p.y - vy) * k })
  const r = (u: number) => u * k

  const s: string[] = []
  s.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, Arial, sans-serif">`)
  s.push(`<rect width="${W}" height="${H}" fill="${C.ground}"/>`)
  s.push(`<defs><clipPath id="m"><rect x="${PAD}" y="${PAD}" width="${MAP}" height="${MAP}" rx="10"/></clipPath></defs>`)
  s.push(`<g clip-path="url(#m)"><rect x="${PAD}" y="${PAD}" width="${MAP}" height="${MAP}" fill="${C.surface}"/>`)
  // River, lanes, bases (schematic, the engine's coordinates).
  const line = (a: Point, b: Point, w: number, col: string, op = 1, extra = '') => { const A = P(a), B = P(b); s.push(`<line x1="${A.x}" y1="${A.y}" x2="${B.x}" y2="${B.y}" stroke="${col}" stroke-opacity="${op}" stroke-width="${r(w)}" stroke-linecap="round" ${extra}/>`) }
  line({ x: 2600, y: 12300 }, { x: 12300, y: 2600 }, 1900, C.river, 0.45)
  for (const [a, b] of [[{ x: 1100, y: 1100 }, { x: 1100, y: 13700 }], [{ x: 1100, y: 13700 }, { x: 13700, y: 13700 }], [{ x: 1100, y: 1100 }, { x: 13700, y: 1100 }], [{ x: 13700, y: 1100 }, { x: 13700, y: 13700 }], [{ x: 1100, y: 1100 }, { x: 13700, y: 13700 }]] as Array<[Point, Point]>) line(a, b, 1300, C.raised)
  for (const [team, p] of [[100, { x: 1000, y: 1000 }], [200, { x: 13800, y: 13800 }]] as Array<[TeamId, Point]>) { const A = P(p); s.push(`<circle cx="${A.x}" cy="${A.y}" r="${r(2300)}" fill="${C.side[team]}" fill-opacity="0.12"/>`) }
  // The pit and the objective.
  const pp = P(pit)
  s.push(`<circle cx="${pp.x}" cy="${pp.y}" r="${r(900)}" fill="${C.accent}" fill-opacity="0.12" stroke="${C.accent}" stroke-width="2"/>`)
  s.push(`<text x="${pp.x}" y="${pp.y + 5}" text-anchor="middle" font-size="15" font-weight="700" fill="${C.accent}">${esc(KIND[c.o.kind])}</text>`)
  s.push(`<text x="${pp.x}" y="${pp.y + 24}" text-anchor="middle" font-size="13" fill="${C.text}">pris à ${clock(c.o.atSec)}</text>`)
  // Turrets; the lane's two outer turrets are larger.
  for (const team of [100, 200] as TeamId[]) TURRETS[team].forEach((t) => { const A = P(t); s.push(`<rect x="${A.x - 5}" y="${A.y - 5}" width="10" height="10" rx="2" fill="${C.side[team]}" fill-opacity="0.55"/>`) })
  for (const [team, t] of [[100, own], [200, foe]] as Array<[TeamId, Point]>) {
    const A = P(t)
    s.push(`<rect x="${A.x - 10}" y="${A.y - 10}" width="20" height="20" rx="3" fill="${C.side[team]}" stroke="${C.ground}" stroke-width="2"/>`)
    s.push(`<text x="${A.x}" y="${A.y + 30}" text-anchor="middle" font-size="13" font-weight="600" fill="${C.textHi}" stroke="${C.ground}" stroke-width="3" paint-order="stroke">1re tour ${team === 100 ? 'bleue' : 'rouge'}</text>`)
  }
  // The median line: the bisector of the two outer turrets, dashed, long enough to cross the view.
  const mid = { x: (own.x + foe.x) / 2, y: (own.y + foe.y) / 2 }
  const d = dist(own, foe), ux = -(foe.y - own.y) / d, uy = (foe.x - own.x) / d
  const half = c.lane === 'MID' ? 2200 : 2600
  const L1 = P({ x: mid.x + ux * half, y: mid.y + uy * half }), L2 = P({ x: mid.x - ux * half, y: mid.y - uy * half })
  s.push(`<line x1="${L1.x}" y1="${L1.y}" x2="${L2.x}" y2="${L2.y}" stroke="${C.accent}" stroke-width="3" stroke-dasharray="14 10"/>`)
  const lab = L1.y < L2.y ? L1 : L2
  s.push(`<text x="${lab.x + 10}" y="${lab.y - 8}" font-size="15" font-weight="700" fill="${C.accent}" stroke="${C.ground}" stroke-width="3" paint-order="stroke">ligne médiane</text>`)
  // The laners: a sample every 5 s, linked, with its confidence disc; the 7 s stretch drawn thick; times on the ends and the minute snapshots.
  for (const l of c.laners) {
    const col = C.side[l.team]
    const live = l.samples.filter((x) => x.e && x.e.kind !== 'dead')
    // Discs every 10 s, outline only; one wider than a zone (3 700) is left out (it would cover the whole view).
    for (const x of live.filter((_, i) => i % 10 === 0 && x0Ok(_))) {
      if (x.e!.radius > POSITION_SPEC.zoneRadius) continue
      const A = P(x.e!.pos)
      s.push(`<circle cx="${A.x}" cy="${A.y}" r="${Math.max(3, r(x.e!.radius))}" fill="${col}" fill-opacity="0.04" stroke="${col}" stroke-opacity="0.5" stroke-width="1.2" stroke-dasharray="4 4"/>`)
    }
    const path = live.filter((_, i) => i % 5 === 0 || i === live.length - 1).map((x) => P(x.e!.pos))
    if (path.length) s.push(`<polyline points="${path.map((p) => `${p.x},${p.y}`).join(' ')}" fill="none" stroke="${col}" stroke-width="2.5" stroke-opacity="0.9"/>`)
    const held = live.filter((x) => x.t >= l.best.from && x.t <= l.best.to && l.best.sec > 0)
    if (held.length > 1) s.push(`<polyline points="${held.map((x) => { const A = P(x.e!.pos); return `${A.x},${A.y}` }).join(' ')}" fill="none" stroke="${c.verdict === 'refusée' ? C.fatale : C.win}" stroke-width="7" stroke-linecap="round" stroke-opacity="0.85"/>`)
    for (const x of live.filter((_, i) => i % 5 === 0)) { const A = P(x.e!.pos); s.push(`<circle cx="${A.x}" cy="${A.y}" r="4.5" fill="${x.level >= 1 ? col : C.surface}" stroke="${col}" stroke-width="2"/>`) }
    const labelled = [live[0], live[live.length - 1], ...live.filter((x) => x.t % 60000 === 0)].filter(Boolean)
    // Blue labels to the left and below, red ones to the right and above: the two laners' times do not overlap.
    const dx = l.team === 100 ? -8 : 8, anchor = l.team === 100 ? 'end' : 'start', dy = l.team === 100 ? 20 : -10
    for (const x of labelled) { const A = P(x.e!.pos); s.push(`<text x="${A.x + dx}" y="${A.y + dy}" text-anchor="${anchor}" font-size="13" font-weight="600" fill="${l.team === 100 ? C.blue : C.fatale}" stroke="${C.ground}" stroke-width="3" paint-order="stroke">${clock(x.t / 1000)}${x.t % 60000 === 0 ? ' (photo)' : ''}</text>`) }
    if (live.length) { const A = P(live[live.length - 1].e!.pos); s.push(`<text x="${A.x + dx}" y="${A.y + (l.team === 100 ? 38 : -28)}" text-anchor="${anchor}" font-size="14" font-weight="700" fill="${col}" stroke="${C.ground}" stroke-width="3" paint-order="stroke">${esc(l.champion)}</text>`) }
  }
  s.push(`</g><rect x="${PAD}" y="${PAD}" width="${MAP}" height="${MAP}" rx="10" fill="none" stroke="${C.rule}" stroke-width="1.5"/>`)

  // Side panel.
  const X = PAD + MAP + 22, PW = W - X - PAD
  let y = PAD + 28
  const text = (t: string, size = 15, col = C.text, weight = 400) => { s.push(`<text x="${X}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${col}">${esc(t)}</text>`); y += size + 8 }
  const para = (t: string, col = C.text) => { for (const l of wrap(t, 38)) text(l, 14, col) ; y += 4 }
  s.push(`<rect x="${X - 10}" y="${PAD}" width="${PW + 10}" height="${MAP}" rx="10" fill="${C.surface}" stroke="${C.rule}"/>`)
  text(`Exemple ${index}`, 13, C.textLow, 600)
  for (const l of wrap(c.title, 26)) text(l, 20, C.textHi, 700)
  y += 6
  const vcol = c.verdict === 'refusée' ? C.fatale : c.verdict === 'prouvée' ? C.win : C.accent
  s.push(`<rect x="${X}" y="${y - 6}" width="${PW - 10}" height="34" rx="6" fill="${vcol}" fill-opacity="0.14" stroke="${vcol}"/>`)
  y += 17; text(`Verdict : ${c.verdict}`, 16, vcol, 700); y += 6
  const us = c.game.us
  const sideName = (t: TeamId) => `${t === us ? 'nous' : 'eux'} (${t === 100 ? 'bleu' : 'rouge'})`
  text('Partie', 12, C.textLow, 600); para(`G${c.game.n} de la session du 01/12 · ${c.game.matchId}`)
  text('Objectif', 12, C.textLow, 600); para(`${KIND[c.o.kind]} pris à ${clock(c.o.atSec)} par ${c.o.ours ? 'nous' : 'eux'} ; fenêtre lue ${clock(from)}-${clock(to)} (la minute avant ${clock(c.o.refSec)})`)
  text('Lane', 12, C.textLow, 600); para(`${c.lane === 'TOP' ? 'Top' : c.lane === 'MID' ? 'Mid' : 'Bot'} · prio : ${c.read.state === 'ours' ? 'nous' : c.read.state === 'theirs' ? 'eux' : 'égal'}`)
  text('Laners, plus long passage au-delà', 12, C.textLow, 600)
  for (const l of c.laners) {
    const away = l.samples.filter((x) => !x.e || x.e.kind === 'dead' || inBaseBox(x.e.pos, l.team)).length
    const note = away >= l.samples.length / 2 ? ` ; en base ou mort ${away} s sur ${l.samples.length}` : ''
    para(`${l.champion}, ${sideName(l.team)} : ${l.best.sec > 0 ? `${l.best.sec} s (${clock(l.best.from / 1000)}-${clock(l.best.to / 1000)})` : 'jamais au-delà'}${note}`, l.pid === c.read.holder ? C.textHi : C.text)
  }
  text('Pourquoi', 12, C.textLow, 600); para(c.why)
  y = PAD + MAP - 150
  text('Légende', 12, C.textLow, 600)
  para('« Au-delà » = du côté de la tour adverse du laner. Point plein : au-delà · cercle pointillé : disque d’incertitude (10 s ; > 3 700 non dessiné) · trait épais : passage retenu. Positions : photo par minute + kills, monstres, tours.', C.textLow)
  s.push('</svg>')
  return s.join('\n')
}

async function main(): Promise<void> {
  mkdirSync(outDir, { recursive: true })
  const names = ['1-prio-prouvee-cote-objectif', '2-prio-mid', '3-prio-estimee', '4-cas-refuse']
  for (const [i, c] of cases.entries()) {
    const file = join(outDir, `${names[i]}.png`)
    await sharp(Buffer.from(render(c, i + 1))).png().toFile(file)
    console.log(file, '·', c.game.matchId, KIND[c.o.kind], clock(c.o.atSec), c.lane, c.read.state, c.read.proof, c.read.holdSec ?? '')
  }
  db.close()
}
void main()
void POSITION_SPEC; void medianLineDepth
