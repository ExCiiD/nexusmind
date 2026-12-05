/**
 * Review of the fight detection (05/12, docs/moteur/RAPPORT_REVUE_MOTEUR_05-12.md), read-only, on a COPY of the cache.
 * Usage: npx tsx scripts/calibrate-fights.ts <db copy>
 * A. Volume and types of the fights (sessionSheetRules.fightReads), and what the « other » ones are.
 * B. Presence against the truth: a kill within 3 s of a snapshot has the exact place of the ten players. Who was really
 *    within nearRadius of it, against who the kill events name (killer, victim, assists).
 * C. The same kills with their snapshot held out: what the presence rule (precise estimate within nearRadius) and the
 *    three-state reading (nearOf) say of the players the events do not name.
 * D. How often the presence rule can speak at all, on every kill (share of estimates under preciseRadius).
 * E. Games with a minimap reading: types with and without it.
 */
import { DatabaseSync } from 'node:sqlite'
import { gunzipSync } from 'node:zlib'
import { cachedCurrentGames } from './lib/cacheReadOnly'
import { buildLedgerTrack } from '../src/lib/microReview/ledgerCore'
import { buildAnchors, estimateFromAnchors, nearOf, setMinimapPoints, type MinimapPoints } from '../src/lib/microReview/positionTrack'
import { dist, type TeamId } from '../src/lib/microReview/geometry'
import { SESSION_SHEET_SPEC, fightReads, type FightRead } from '../src/lib/microReview/sessionSheetRules'
import { objectiveRules } from '../src/lib/microReview/objectiveRules'
import { wardReads } from '../src/lib/microReview/wardReads'

const path = process.argv[2]
if (!path) throw new Error('usage: calibrate-fights.ts <db copy>')
const F = SESSION_SHEET_SPEC.fights
const pct = (a: number, b: number) => (b ? `${(100 * a / b).toFixed(1)}%` : 'n/a')
const bump = (m: Map<string, number>, k: string, n = 1) => m.set(k, (m.get(k) ?? 0) + n)
const show = (m: Map<string, number>) => [...m].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join('  ')

/** The minimap tracks of the copy, when the table exists: matchId → packed points. */
function minimapTracks(): Map<string, MinimapPoints> {
  const out = new Map<string, MinimapPoints>()
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    const rows = db.prepare('SELECT matchId, points FROM "MinimapTrack" WHERE points IS NOT NULL').all() as Array<{ matchId: string; points: string }>
    for (const r of rows) {
      try {
        const raw = JSON.parse(r.points.startsWith('gz1:') ? gunzipSync(Buffer.from(r.points.slice(4), 'base64')).toString('utf-8') : r.points)
        const packed: MinimapPoints = {}
        for (const [pid, list] of Object.entries(raw as Record<string, any>)) {
          const flat: number[] = []
          if (Array.isArray(list) && typeof list[0] === 'number') flat.push(...(list as number[]))
          else for (const p of list as any[]) flat.push(p.t ?? p[0], p.x ?? p[1], p.y ?? p[2], p.s ?? p[3] ?? 0)
          packed[Number(pid)] = flat
        }
        out.set(r.matchId, packed)
      } catch { /* unreadable track: skipped */ }
    }
  } catch { /* no table in this copy */ } finally { db.close() }
  return out
}

const types = new Map<string, number>(), otherKinds = new Map<string, number>(), lostTypes = new Map<string, number>()
const trueNear = new Map<string, number>()
const C = { n: 0, truePresent: 0, ruleYes: 0, ruleYesRight: 0, triTrue: 0, triTrueRight: 0, triFalse: 0, triFalseRight: 0, triUnknown: 0, triUnknownPresent: 0 }
const D = { n: 0, precise: 0 }
const B = { kills: 0, named: 0, present: 0, presentNamed: 0, fullTen: 0, eightPlus: 0, namedTen: 0 }
let games = 0, riot = 0, fights = 0
const multi = { n: 0, ge8: 0, eq10: 0, namedGe6: 0, namedGe8: 0 }
const mm = { games: 0, base: new Map<string, number>(), withMap: new Map<string, number>() }
const tracks = minimapTracks()
const maxTypes = new Map<string, number>(), enemyLanes = new Map<string, number>(), gaps = new Map<string, number>()
const mmFight = new Map<string, number>(), mmPrio = new Map<string, number>(), mmWard = new Map<string, number>()
const rank = { other: 0, skirmish: 1, teamfight: 2 } as const
// I. Teamfight thresholds on the timeline alone (05/12, case EUW1_8064663264 at 25:46: 9 proven, the 10th not settled).
const RULES: Record<string, (f: FightRead) => boolean> = {
  'R0 10 proven (today)': (f) => f.involvedOurs + f.involvedTheirs >= 10,
  'R1 4+ proven on each side': (f) => f.involvedOurs >= 4 && f.involvedTheirs >= 4,
  'R2 proven + unsettled ≥ 10 and 4+ proven on each side': (f) => f.involvedOurs + f.involvedTheirs + (f.maybeOurs ?? 0) + (f.maybeTheirs ?? 0) >= 10 && f.involvedOurs >= 4 && f.involvedTheirs >= 4,
  'R3 proven + unsettled ≥ 10, 4+ proven on one side, deaths on both sides or 3+ kills apart': (f) => f.involvedOurs + f.involvedTheirs + (f.maybeOurs ?? 0) + (f.maybeTheirs ?? 0) >= 10 && (f.involvedOurs >= 4 || f.involvedTheirs >= 4) && ((f.kills > 0 && f.deaths > 0) || Math.abs(f.kills - f.deaths) >= 3),
  'U1 one team complete, 5 proven (user, 05/12)': (f) => f.involvedOurs >= 5 || f.involvedTheirs >= 5,
  'U2 one team complete: 5 proven, or 4 proven + its 5th not settled': (f) => f.involvedOurs >= 5 || f.involvedTheirs >= 5 || (f.involvedOurs >= 4 && f.involvedOurs + (f.maybeOurs ?? 0) >= 5) || (f.involvedTheirs >= 4 && f.involvedTheirs + (f.maybeTheirs ?? 0) >= 5),
  'R4 9+ proven and proven + unsettled ≥ 10': (f) => f.involvedOurs + f.involvedTheirs >= 9 && f.involvedOurs + f.involvedTheirs + (f.maybeOurs ?? 0) + (f.maybeTheirs ?? 0) >= 10,
}
const u1Other = new Map<string, number>()
const ruleN = new Map<string, number>(), ruleFrom = new Map<string, number>(), ruleMm = new Map<string, number>()

const afterOf = (tr: NonNullable<ReturnType<typeof buildLedgerTrack>>) => {
  const objectives = tr.events.filter((e) => e.type === 'ELITE_MONSTER_KILL' || (e.type === 'BUILDING_KILL' && e.buildingType === 'TOWER_BUILDING'))
    .map((e) => ({ t: e.timestamp, teamId: e.type === 'ELITE_MONSTER_KILL' ? Number(e.killerTeamId ?? tr.teamOf(e.killerId)) : (e.teamId === 100 ? 200 : 100) }))
  const plates = tr.events.filter((e) => e.type === 'TURRET_PLATE_DESTROYED')
    .map((e) => ({ t: e.timestamp, teamId: e.teamId === 100 ? 200 : 100, lane: (String(e.laneType ?? '').replace('_LANE', '') as 'TOP' | 'MID' | 'BOT') }))
  return { objectives, plates }
}

for (const g of cachedCurrentGames(path)) {
  const matchId = g.match?.metadata?.matchId
  setMinimapPoints(matchId, null)
  const tr = buildLedgerTrack(g.match, g.timeline)
  if (!tr || tr.parts.length !== 10) continue
  games++
  if (g.match?.metadata?.dataVersion !== 'lcu') riot++
  const ids = tr.parts.map((p) => p.participantId as number)
  const after = afterOf(tr)

  // A. Types, from team 100 (the grouping is the same for both).
  const reads: FightRead[] = fightReads(tr, 100 as TeamId, after)
  fights += reads.length
  for (const f of reads) {
    const n = f.kills + f.deaths
    bump(types, f.type)
    if (f.status === 'lost') bump(lostTypes, f.type)
    if (f.type === 'other') bump(otherKinds, n === 1 ? '1 kill' : f.lanes.length < 2 ? `${n >= 3 ? '3+' : 2} kills, 1 of our lanes` : `${n} kills, 2+ lanes`)
    for (const [name, rule] of Object.entries(RULES)) if (rule(f)) { bump(ruleN, name); bump(ruleFrom, `${name} ← ${f.type}, ${f.kills + f.deaths >= 3 ? '3+ kills' : f.kills + f.deaths + ' kill(s)'}`) }
    if (f.involvedOurs >= 5 || f.involvedTheirs >= 5) bump(u1Other, `the other team has ${Math.min(f.involvedOurs, f.involvedTheirs) >= 5 ? 5 : Math.min(f.involvedOurs, f.involvedTheirs)} proven, ${f.kills + f.deaths >= 2 ? '2+ kills' : '1 kill'}`)
    bump(maxTypes, `${f.type}→${f.typeMax}`)
    if (f.type === 'other' && n >= 2) bump(enemyLanes, `${n >= 3 ? '3+' : 2} kills, enemy lanes ${(f.lanesTheirs ?? []).length >= 2 ? '2+' : '≤1'}`)
    if (n >= 3) {
      multi.n++
      const inv = f.involvedOurs + f.involvedTheirs
      if (inv >= 8) multi.ge8++
      if (inv >= 10) multi.eq10++
    }
  }

  // A'. Fights that start soon after another one ended nearby: what a longer gap would merge.
  for (let i = 0; i < reads.length; i++) {
    const f = reads[i]
    if (f.x == null) continue
    let best = Infinity
    for (let j = 0; j < reads.length; j++) {
      const p = reads[j]
      if (j === i || p.x == null || p.t1 > f.t0) continue
      if (dist({ x: p.x, y: p.y! }, { x: f.x, y: f.y! }) <= F.linkRadius) best = Math.min(best, (f.t0 - p.t1) / 1000)
    }
    bump(gaps, best <= 20 ? '15-20 s' : best <= 25 ? '20-25 s' : best <= 30 ? '25-30 s' : best <= 45 ? '30-45 s' : 'later or none')
  }

  // B / C / D. Kills against the snapshots.
  for (const k of tr.kills) {
    const pos = k.position
    if (!pos || typeof k.victimId !== 'number') continue
    const named = new Set<number>([k.victimId, ...(k.killerId > 0 ? [k.killerId] : []), ...((k.assistingParticipantIds ?? []) as number[])])
    for (const id of ids) {
      if (named.has(id) || tr.deadAt(id, k.timestamp)) continue
      const e = tr.posInfoAt(id, k.timestamp)
      D.n++
      if (e && e.radius <= F.preciseRadius) D.precise++
    }
    const fi = Math.round(k.timestamp / 60000)
    const fts = tr.clock.ts(fi)
    if (fi < 1 || fi >= tr.clock.last || Math.abs(fts - k.timestamp) > 3000) continue
    B.kills++
    B.named += named.size
    let present = 0
    const held = buildAnchors(tr.frames, tr.clock.ts, tr.events, tr.lives as any, tr.teamOf, { exclude: (_id, a) => a.kind === 'frame' && a.ts === fts })
    for (const id of ids) {
      const fp = tr.pframe(fi, id)?.position
      const alive = !tr.deadAt(id, fts) && !tr.deadAt(id, k.timestamp)
      const truth = named.has(id) || (alive && fp && dist(fp, pos) <= F.nearRadius)
      if (truth) present++
      if (named.has(id)) { if (alive && fp && dist(fp, pos) <= F.nearRadius) B.presentNamed++; continue }
      if (!alive || !fp) continue
      // C. Held out.
      const own = tr.lives.get(id)
      let start = 0, end = Infinity
      if (own) for (const d of own) { if (d.respawn <= k.timestamp && d.respawn > start) start = d.respawn; if (d.ts > k.timestamp && d.ts < end) end = d.ts }
      const e = estimateFromAnchors(held.get(id), k.timestamp, start, end)
      const isNear = dist(fp, pos) <= F.nearRadius
      C.n++
      if (isNear) C.truePresent++
      if (e && e.radius <= F.preciseRadius && dist(e.pos, pos) <= F.nearRadius) { C.ruleYes++; if (isNear) C.ruleYesRight++ }
      const tri = nearOf(e, pos, F.nearRadius)
      if (tri === true) { C.triTrue++; if (isNear) C.triTrueRight++ }
      else if (tri === false) { C.triFalse++; if (!isNear) C.triFalseRight++ }
      else { C.triUnknown++; if (isNear) C.triUnknownPresent++ }
    }
    B.present += present
    bump(trueNear, String(present).padStart(2, '0'))
    if (present >= 10) B.fullTen++
    if (present >= 8) B.eightPlus++
    if (named.size >= 10) B.namedTen++
  }

  // E. With the minimap reading of this game.
  const track = matchId ? tracks.get(matchId) : undefined
  if (track) {
    mm.games++
    for (const f of reads) bump(mm.base, f.type)
    setMinimapPoints(matchId, track)
    const tr2 = buildLedgerTrack(g.match, g.timeline)!
    const withMap = fightReads(tr2, 100 as TeamId, after)
    for (const f of withMap) bump(mm.withMap, f.type)
    // F. Fight by fight: the type on the timeline alone, its upper bound, and the type with the minimap.
    for (const f of reads) {
      const m = withMap.find((x) => x.t0 === f.t0 && x.t1 === f.t1)
      if (!m) { bump(mmFight, 'not matched'); continue }
      for (const [name, rule] of Object.entries(RULES)) bump(ruleMm, `${name}: timeline says ${rule(f) ? 'teamfight' : 'no'}, minimap (10 proven) says ${m.type === 'teamfight' ? 'teamfight' : 'no'}`)
      bump(mmFight, f.type === m.type ? `same (${f.type})` : `${f.type} → ${m.type} with the minimap; bound ${rank[f.typeMax!] >= rank[m.type] ? 'held' : 'broken'}`)
    }
    // G. Prio of each objective: timeline alone against the minimap, by proof.
    for (const team of [100, 200] as TeamId[]) {
      const a = objectiveRules(g.match, g.timeline, team, tr)?.objectives ?? []
      const b = objectiveRules(g.match, g.timeline, team, tr2)?.objectives ?? []
      for (const o of a) {
        const p = b.find((x) => x.kind === o.kind && x.atSec === o.atSec)
        if (!p) continue
        for (const lane of ['sideLane', 'mid'] as const) {
          const x = o[lane], y = p[lane]
          bump(mmPrio, `${x.state === 'even' || x.state === 'unknown' ? x.state : 'side'}/${x.proof ?? '-'}: ${x.state === y.state ? 'same' : `minimap says ${y.state === 'ours' || y.state === 'theirs' ? (x.state === 'even' || x.state === 'unknown' ? 'a side' : 'the other side') : y.state}`}`)
        }
      }
    }
    // H. Wards: the zone read on the timeline alone against the zone with the minimap, by precision.
    const wa = wardReads(g.match, g.timeline, { track: tr }) ?? [], wb = wardReads(g.match, g.timeline, { track: tr2 }) ?? []
    for (const w of wa) {
      const m = wb.find((x) => x.pid === w.pid && x.tSec === w.tSec && x.wardType === w.wardType)
      if (!m || m.precision !== 'spot') continue
      const d = w.at && m.at ? dist(w.at, m.at) : null
      bump(mmWard, `${w.precision}: ${w.zone === m.zone ? 'same zone' : w.zone === 'uncertain' ? 'said uncertain' : 'WRONG zone'}`)
      if (d != null) bump(mmWard, `${w.precision}: within its radius ${d <= (w.radius ?? 0) ? 'yes' : 'no'}`)
    }
    setMinimapPoints(matchId, null)
  }
}

const NL = String.fromCharCode(10) + '   '
console.log(`games ${games} (Riot ${riot}, customs ${games - riot}), fights ${fights} = ${(fights / games).toFixed(1)} per game`)
console.log('A. types:', show(types), '| lost:', show(lostTypes))
console.log('A. « other »:', show(otherKinds))
console.log(`A. fights of 3+ kills: ${multi.n}; involved ≥ 8: ${pct(multi.ge8, multi.n)}; involved 10 (teamfight): ${pct(multi.eq10, multi.n)}`)
console.log('A. type → type if every unsettled player was there:', show(maxTypes))
console.log('A. « other » of 2+ kills by enemy lanes:', show(enemyLanes))
console.log('A. gap to the previous fight within linkRadius:', show(gaps))
console.log('F. minimap games, fight by fight:', show(mmFight))
console.log('I. teamfights by rule, 500 games (per game):' + NL + [...ruleN].map(([k, v]) => `${k} = ${v} (${(v / games).toFixed(2)})`).join(NL))
console.log('I. U1, by the other team:', show(u1Other))
console.log('I. where they come from:' + NL + [...ruleFrom].sort().map(([k, v]) => `${k} = ${v}`).join(NL))
console.log('I. against the minimap (5 games):' + NL + [...ruleMm].sort().map(([k, v]) => `${k} = ${v}`).join(NL))
console.log('G. minimap games, prio (timeline state/proof: against the minimap):' + NL + [...mmPrio].sort().map(([k, v]) => `${k} = ${v}`).join(NL))
console.log('H. minimap games, wards (against a spot-precise minimap place):' + NL + [...mmWard].sort().map(([k, v]) => `${k} = ${v}`).join(NL))
console.log(`B. kills within 3 s of a snapshot: ${B.kills}; named by the events ${(B.named / B.kills).toFixed(2)} per kill; truly involved (named or within ${F.nearRadius}) ${(B.present / B.kills).toFixed(2)}`)
console.log(`B. truly involved per kill: ${show(trueNear)}`)
console.log(`B. kills with 10 truly involved: ${B.fullTen} (${pct(B.fullTen, B.kills)}); with ≥ 8: ${B.eightPlus} (${pct(B.eightPlus, B.kills)}); with 10 named by events: ${B.namedTen}`)
console.log(`C. held-out snapshot, players the events do not name: ${C.n}, truly within ${F.nearRadius}: ${C.truePresent} (${pct(C.truePresent, C.n)})`)
console.log(`C. current rule (radius ≤ ${F.preciseRadius} and within ${F.nearRadius}): says present ${C.ruleYes}, right ${pct(C.ruleYesRight, C.ruleYes)}, finds ${pct(C.ruleYesRight, C.truePresent)} of the present`)
console.log(`C. nearOf: true ${C.triTrue} (right ${pct(C.triTrueRight, C.triTrue)}), false ${C.triFalse} (right ${pct(C.triFalseRight, C.triFalse)}), unknown ${C.triUnknown} (${pct(C.triUnknownPresent, C.triUnknown)} of them present)`)
console.log(`D. every kill, players not named and alive: ${D.n}; estimate under ${F.preciseRadius}: ${pct(D.precise, D.n)}`)
console.log(`E. games with a minimap reading: ${mm.games}; without it: ${show(mm.base)}; with it: ${show(mm.withMap)}`)
