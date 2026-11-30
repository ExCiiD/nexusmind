/**
 * Builds the rank reference of the refonte v2 (src/lib/rankReferenceCore.ts, contract docs/contracts/refonte-v2-data.md
 * § Or) and writes it into src/lib/rankReference.json, replacing the table of the same source. 0 €, nothing hosted.
 *
 *  Lobbies of the local cache (read-only, on a COPY of nexusmind.db; no Riot request):
 *    npx tsx scripts/build-rank-reference.ts --cache <copy of nexusmind.db> [--season=2026]
 *
 *  Emerald II sample through the free Riot API (dev script, once per patch; ~300 games, ~1 000 requests, ~20 min at the
 *  development-key pace). The key is read from the environment, never written anywhere:
 *    $env:RIOT_API_KEY = '<your key>'; npx tsx scripts/build-rank-reference.ts --riot [--platform=euw1] [--games=300] [--season=2026]
 *
 * Current season only: a game of another year is skipped, and the app ignores a table whose season is not the current one.
 */
import { DatabaseSync } from 'node:sqlite'
import { gunzipSync } from 'node:zlib'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { RANK_REFERENCE_VERSION, type RankReferenceFile, type RankReferenceTable } from '../src/lib/rankReferenceCore'
import { ReferenceBuilder } from '../src/lib/rankReferenceBuild'

const OUT = resolve(__dirname, '../src/lib/rankReference.json')
const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1]
const season = Number(arg('season') ?? new Date().getUTCFullYear())

const GZ = 'gz1:'
const decode = (s: string | null): string | null => {
  if (!s) return null
  if (!s.startsWith(GZ)) return s
  try { return gunzipSync(Buffer.from(s.slice(GZ.length), 'base64')).toString('utf-8') } catch { return null }
}

function save(table: RankReferenceTable): void {
  const file: RankReferenceFile = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { v: RANK_REFERENCE_VERSION, tables: [] }
  file.v = RANK_REFERENCE_VERSION
  file.tables = [...file.tables.filter((t) => t.source !== table.source), table].sort((a, b) => a.source.localeCompare(b.source))
  writeFileSync(OUT, JSON.stringify(file, null, 1) + '\n')
  const roles = Object.entries(table.roles).map(([r, m]) => `${r} ${m?.kda?.n ?? 0}`).join(', ')
  console.log(`wrote ${table.source}: ${table.games} games, patches ${table.patches.join(' ')}; samples per role ${roles} → ${OUT}`)
}

function fromCache(path: string): void {
  const db = new DatabaseSync(path, { readOnly: true })
  const b = new ReferenceBuilder()
  let read = 0, withTl = 0
  try {
    for (const row of db.prepare('SELECT matchJson, timelineJson FROM MatchCache').iterate() as Iterable<{ matchJson: string | null; timelineJson: string | null }>) {
      let match: any
      try { match = JSON.parse(decode(row.matchJson) ?? '') } catch { continue }
      if (match?.info?.queueId !== 420) continue
      let timeline: any = null
      const tj = decode(row.timelineJson)
      if (tj) { try { timeline = JSON.parse(tj) } catch { timeline = null } }
      read++
      if (b.addGame(match, timeline, season) && timeline) withTl++
    }
  } finally { db.close() }
  console.log(`cache: ${read} ranked solo games read, ${b.games} kept (season ${season}, ≥ 15 min), ${withTl} with a timeline`)
  save(b.build('lobbies', season))
}

async function fromRiot(): Promise<void> {
  const key = process.env.RIOT_API_KEY
  if (!key) throw new Error('RIOT_API_KEY is not set (environment only; never commit it)')
  const platform = arg('platform') ?? 'euw1'
  const region = ['euw1', 'eun1', 'tr1', 'ru', 'me1'].includes(platform) ? 'europe' : ['na1', 'br1', 'la1', 'la2'].includes(platform) ? 'americas' : ['kr', 'jp1'].includes(platform) ? 'asia' : 'sea'
  const target = Number(arg('games') ?? 300)
  // Development key: 20 / s and 100 / 2 min. One request every 1.25 s stays under both.
  let last = 0
  const get = async (url: string): Promise<any> => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const wait = Math.max(0, last + 1250 - Date.now())
      if (wait) await new Promise((r) => setTimeout(r, wait))
      last = Date.now()
      const res = await fetch(url, { headers: { 'X-Riot-Token': key } })
      if (res.status === 429) { await new Promise((r) => setTimeout(r, 1000 * Number(res.headers.get('retry-after') ?? 10))); continue }
      if (!res.ok) throw new Error(`${res.status} ${url.replace(/\?.*/, '')}`)
      return res.json()
    }
    throw new Error(`rate-limited ${url}`)
  }
  const seasonStart = Math.floor(Date.UTC(season, 0, 1) / 1000)
  const b = new ReferenceBuilder()
  const seen = new Set<string>()
  for (let page = 1; b.games < target && page <= 20; page++) {
    const entries: any[] = await get(`https://${platform}.api.riotgames.com/lol/league/v4/entries/RANKED_SOLO_5x5/EMERALD/II?page=${page}`)
    if (!entries.length) break
    for (const e of entries) {
      if (b.games >= target) break
      if (!e.puuid) continue
      // Two recent games per player: many players, not a few players' habits.
      const ids: string[] = await get(`https://${region}.api.riotgames.com/lol/match/v5/matches/by-puuid/${e.puuid}/ids?queue=420&type=ranked&startTime=${seasonStart}&count=2`)
      for (const id of ids) {
        if (seen.has(id) || b.games >= target) continue
        seen.add(id)
        const match = await get(`https://${region}.api.riotgames.com/lol/match/v5/matches/${id}`)
        const timeline = await get(`https://${region}.api.riotgames.com/lol/match/v5/matches/${id}/timeline`)
        b.addGame(match, timeline, season)
      }
      if (b.games && b.games % 25 === 0) console.log(`  ${b.games} / ${target} games`)
    }
  }
  save(b.build('emerald2', season))
}

async function main(): Promise<void> {
  if (process.argv.includes('--riot')) return fromRiot()
  const i = process.argv.indexOf('--cache')
  const path = i >= 0 ? process.argv[i + 1] : undefined
  if (!path) throw new Error('usage: build-rank-reference.ts --cache <copy of nexusmind.db> | --riot [--platform=euw1] [--games=300]')
  fromCache(path)
}
main().catch((err) => { console.error(err); process.exit(1) })
