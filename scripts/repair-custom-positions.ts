/**
 * 03/12/2026 · repair of the positions of the custom games already in production (bug AscendTest: the League client's
 * lane / role guess). Writes the UPDATE part of docs/prod/REPARATION_POSTES_CUSTOMS_03-12.sql with THE SAME rule as the
 * app (src/lib/customPositionsCore.ts inferCustomPositions), so the SQL never re-implements it.
 *
 *   npx tsx scripts/repair-custom-positions.ts <games.json> <roster-roles.json> > updates.sql
 *
 * games.json: the result of the read query (step 1 of the SQL file), an array of
 *   { kind: 'session' | 'custom', id, matchId, players: [{ i, pid?, teamId, name, tag, pos, s1?, s2?, cs, jg, items? }],
 *     path?: { [pid]: { x: number[], y: number[] } } }   (path: minutes 2-10 from timeline_summary)
 * roster-roles.json: { "name#tag": "TOP" | "JUNGLE" | "MID" | "ADC" | "SUPPORT" } (the team's roster, last resort)
 * Only the players whose position changes get a statement; each statement checks the current value first, so a row
 * that changed since the read is left alone (0 row updated).
 */
import { readFileSync } from 'node:fs'
import { inferCustomPositions, type PositionFrame } from '../src/lib/customPositionsCore'

interface Player { i: number; pid?: number; teamId: number; name?: string | null; tag?: string | null; pos?: string | null; s1?: number; s2?: number; cs?: number; jg?: number; items?: Array<number | null> }
interface Game { kind: 'session' | 'custom'; id: string; matchId: string; players: Player[]; path?: Record<string, { x: number[]; y: number[] }> }

const key = (name: string | null | undefined, tag: string | null | undefined) =>
  `${String(name ?? '').replace(/\s+/g, '').toLowerCase()}#${String(tag ?? '').replace(/\s+/g, '').toLowerCase()}`
const lit = (s: string) => `'${s.replace(/'/g, "''")}'`

/** minutes 2-10 (x[0] = minute 2) → frames 0-10 as the rule reads them. */
function framesOf(path: Game['path']): PositionFrame[] | null {
  if (!path || Object.keys(path).length === 0) return null
  return Array.from({ length: 11 }, (_, minute) => ({
    participantFrames: minute < 2 ? {} : Object.fromEntries(Object.entries(path).map(([pid, p]) => [pid, { position: { x: p.x?.[minute - 2], y: p.y?.[minute - 2] } }])),
  }))
}

export function repairStatements(games: Game[], roles: Record<string, string>): string[] {
  const roleOf = new Map(Object.entries(roles).map(([k, v]) => [key(...(k.split('#') as [string, string])), v]))
  const out: string[] = []
  for (const g of games) {
    const decisions = inferCustomPositions(g.players.map((p) => ({
      participantId: p.pid, teamId: p.teamId, summoner1Id: p.s1, summoner2Id: p.s2, totalMinionsKilled: p.cs, neutralMinionsKilled: p.jg,
      ...Object.fromEntries((p.items ?? []).map((it, k) => [`item${k}`, it])),
      teamPosition: p.pos ?? '', name: p.name, tag: p.tag,
    })), framesOf(g.path), (p) => roleOf.get(key(p.name, p.tag)))
    const changed = decisions.filter((d) => (g.players[d.index].pos ?? '') !== d.position)
    out.push(`-- ${g.kind} ${g.matchId} (${g.id}): ${decisions.map((d) => `${g.players[d.index].name ?? '?'} ${g.players[d.index].pos || '-'}→${d.position}[${d.decidedBy.join('+')}]`).join(', ')}`)
    if (changed.length === 0) { out.push('--   no change'); continue }
    const guard = changed.map((d) => g.kind === 'session'
      ? `coalesce(match_json->'info'->'participants'->${d.index}->>'teamPosition', '') = ${lit(g.players[d.index].pos ?? '')}`
      : `coalesce(participants->${d.index}->>'teamPosition', '') = ${lit(g.players[d.index].pos ?? '')}`).join(' and ')
    if (g.kind === 'session') {
      let expr = 'match_json'
      for (const d of changed) {
        for (const field of ['teamPosition', 'individualPosition', 'lane']) expr = `jsonb_set(${expr}, '{info,participants,${d.index},${field}}', to_jsonb(${lit(d.position)}::text))`
      }
      const diagnosis = JSON.stringify(decisions.map((d) => ({ participantId: d.participantId, position: d.position, decidedBy: d.decidedBy })))
      expr = `jsonb_set(${expr}, '{metadata,positionInference}', ${lit(diagnosis)}::jsonb)`
      out.push(`update public.team_session_games set match_json = ${expr}\n  where id = ${lit(g.id)} and ${guard};`)
    } else {
      let expr = 'participants'
      for (const d of changed) expr = `jsonb_set(${expr}, '{${d.index},teamPosition}', to_jsonb(${lit(d.position)}::text))`
      out.push(`update public.team_custom_games set participants = ${expr}\n  where id = ${lit(g.id)} and ${guard};`)
    }
  }
  return out
}

if (process.argv[1] && /repair-custom-positions/.test(process.argv[1])) {
  const [gamesFile, rolesFile] = process.argv.slice(2)
  const games = JSON.parse(readFileSync(gamesFile, 'utf8')) as Game[]
  const roles = JSON.parse(readFileSync(rolesFile, 'utf8')) as Record<string, string>
  process.stdout.write(repairStatements(games, roles).join('\n') + '\n')
}
