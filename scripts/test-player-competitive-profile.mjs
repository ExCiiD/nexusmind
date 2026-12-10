#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261207190000_player_competitive_profile.sql (a player's tournament and
 * scrim stats in their profile, all teams together; who sees a profile) and its rollback, on a throw-away Postgres
 * (PGlite 0.3.16, PostgreSQL 17) rebuilt from every migration of supabase/migrations. Never connects to production.
 *
 * Usage: node scripts/test-player-competitive-profile.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const M = '20261207190000_player_competitive_profile.sql'
const migration = forPglite(readFileSync(join(migDir, M), 'utf-8'))
const rollback = readFileSync(join(repo, 'supabase/rollback/20261207190000_rollback.sql'), 'utf-8')

let failures = 0, passes = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`)
  if (ok) passes++; else failures++
}
const section = (t) => console.log(`\n── ${t}`)

const db = await openPglite(pgliteDir)
// Every migration before this one (the later ones are other sessions' work in progress).
await replay(db, migrationFiles().filter((f) => f < M))
const one = async (sql, params) => (await db.query(sql, params)).rows[0]
async function fails(fn) { try { await fn(); return null } catch (e) { await db.exec('rollback').catch(() => {}); return e.message } }
async function as(user, fn) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? ''])
  await db.exec(`set role ${user ? 'authenticated' : 'anon'}`)
  try { return await fn() } finally { await db.exec('reset role'); await db.query(`select set_config('request.jwt.claim.sub', '', false)`) }
}
const code = async (fn) => { const e = await fails(fn); return e ? (e.match(/[A-Z_]{5,}/)?.[0] ?? e) : 'OK' }
const profileOf = (viewer, user) => as(viewer, async () => (await one('select public.get_player_competitive_profile($1) as p', [user])).p)

// ── Seed ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const u = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const OWNER = u(1), COACH = u(2), STRANGER = u(3), OWNER2 = u(4), MATE2 = u(5)
const P = [u(11), u(12), u(13), u(14), u(15), u(16)]
const G = '1000000a-0000-0000-0000-00000000000c', G2 = '20000000-0000-0000-0000-000000000003'
const puuid = (tag) => `puuid-${tag}`.padEnd(30, 'x')
for (const id of [OWNER, COACH, STRANGER, OWNER2, MATE2, ...P]) await db.query('insert into auth.users (id) values ($1)', [id])
await db.query(`insert into public.groups (id, name, kind, created_by) values ($1, 'Nova', 'team', $2), ($3, 'Zenith', 'team', $4)`, [G, OWNER, G2, OWNER2])
const member = async (g, user, roles, name, pu = null) => {
  await db.query(`insert into public.group_members (group_id, user_id, role, display_name, riot_id, roles) values ($1, $2, 'player', $3, $4, $5::text[])`,
    [g, user, name, `${name}#EUW`, roles])
  if (pu) await db.query(`update public.group_members set puuid = $1, puuid_status = 'verified' where group_id = $2 and user_id = $3`, [pu, g, user])
}
await member(G, OWNER, ['owner'], 'Rayn')
await member(G, COACH, ['coach'], 'Mira')
for (const [i, p] of P.slice(0, 5).entries()) await member(G, p, ['starter'], `P${i + 1}`, puuid(`p${i + 1}`))
await member(G2, OWNER2, ['owner'], 'Zed')
await member(G2, MATE2, ['starter'], 'Mate2', puuid('mate2'))
await member(G2, P[0], ['starter'], 'P1')   // P1 plays in Zenith with a linked account (below)

section('Migration')
let err = await fails(() => db.exec(migration))
check(`${M} applies after every other migration`, err === null, err)
err = await fails(() => db.exec(migration))
check(`${M} re-runs`, err === null, err)

// P1's linked account, verified by the server (the Edge Function's service role in production).
await db.query(`insert into public.member_riot_accounts (user_id, game_name, tag_line, platform) values ($1, 'P1Smurf', 'EUW', 'EUW1')`, [P[0]])
await db.query(`update public.member_riot_accounts set puuid = $1, puuid_status = 'verified' where user_id = $2`, [puuid('p1smurf'), P[0]])

const ROLES = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']
const CHAMPS_A = ['Gnar', 'LeeSin', 'Ahri', 'Jinx', 'Thresh'], CHAMPS_B = ['Jax', 'Vi', 'Syndra', 'Kaisa', 'Nautilus']
/** A custom game body: `ours` (puuids, roles in order) on team 100 winning, five unknown players on 200. */
function matchBody({ ours, queueId = 0, duration = 1800, start = Date.parse('2026-12-05T19:00:00Z'), win = true }) {
  const parts = []
  for (let i = 0; i < 5; i++) parts.push({ puuid: ours[i] ?? puuid(`ally${i}`), teamId: 100, teamPosition: ROLES[i], championName: CHAMPS_A[i], win,
    kills: 4 + i, deaths: 2, assists: 6, totalDamageDealtToChampions: 15000 + i * 1000, goldEarned: 11000, totalMinionsKilled: i === 4 ? 30 : 200,
    neutralMinionsKilled: i === 1 ? 150 : 0, visionScore: i === 4 ? 120 : 20, wardsPlaced: 8, visionWardsBoughtInGame: 2 })
  for (let i = 0; i < 5; i++) parts.push({ puuid: puuid(`enemy${i}`), teamId: 200, teamPosition: ROLES[i], championName: CHAMPS_B[i], win: !win,
    kills: 2, deaths: 5, assists: 3, totalDamageDealtToChampions: 12000, goldEarned: 9000, totalMinionsKilled: 180, neutralMinionsKilled: 0, visionScore: 18 })
  return { metadata: { matchId: 'EUW1_1' }, info: { queueId, gameDuration: duration, gameStartTimestamp: start, participants: parts } }
}
const slot = async (g, kind, title) => (await one(`insert into public.calendar_events (group_id, kind, title, starts_at, ends_at, created_by)
  values ($1, $2, $3, '2026-12-05 19:00+00', '2026-12-05 22:00+00', $4) returning id`, [g, kind, title, g === G ? OWNER : OWNER2])).id
const sessionOf = async (eventId) => (await one('select id from public.team_sessions where calendar_event_id = $1', [eventId])).id
let gameNo = 0
const game = async (session, body, status = 'fetched') => (await one(`insert into public.team_session_games (session_id, match_id, status, match_json)
  values ($1, $2, $3, $4::jsonb) returning id`, [session, `EUW1_${++gameNo}`, status, JSON.stringify(body)])).id
const rowsOf = (user) => db.query('select * from public.player_competitive_games where user_id = $1 order by played_at', [user]).then((r) => r.rows)

section('Capture')
const scrimEv = await slot(G, 'scrim', 'Scrim vs Orion')
const scrimS = await sessionOf(scrimEv)
const g1 = await game(scrimS, matchBody({ ours: P.slice(0, 5).map((_, i) => puuid(`p${i + 1}`)) }))
const r1 = (await rowsOf(P[0]))[0]
check('a fetched scrim game gives one row per member on our side', (await one('select count(*)::int as n from public.player_competitive_games where game_id = $1', [g1])).n === 5)
check('… with the player\'s own figures', r1 && r1.kind === 'scrim' && r1.champion === 'Gnar' && r1.role === 'TOP' && r1.win === true
  && r1.kills === 4 && r1.deaths === 2 && r1.assists === 6 && r1.cs === 200 && r1.group_name === 'Nova' && r1.duration_sec === 1800, r1)
check('… team kills and damage for KP and damage share', r1.team_kills === 30 && r1.team_damage === 85000, { k: r1.team_kills, d: r1.team_damage })
check('… the champion facing them in their role', r1.opponent_champion === 'Jax', r1.opponent_champion)
const pct = r1.lobby_pct
check('… lobby percentiles on the six MVP stats, 0..1', pct && ['kda', 'kp', 'damage', 'gold', 'cs', 'vision'].every((k) => typeof pct[k] === 'number' && pct[k] >= 0 && pct[k] <= 1), pct)
const sup = (await rowsOf(P[4]))[0]
check('… the support\'s vision is the lobby\'s best (normalized by role)', sup.lobby_pct.vision === 1, sup.lobby_pct)
check('staff and the unverified owner get no row', (await rowsOf(OWNER)).length === 0 && (await rowsOf(COACH)).length === 0)
check('no row ever holds another player (only members\' user ids)', (await one(`select count(*)::int as n from public.player_competitive_games where user_id <> all ($1::uuid[])`, [P])).n === 0)

await game(scrimS, matchBody({ ours: [puuid('p1')], duration: 200 }))
await game(scrimS, matchBody({ ours: [puuid('p1')], queueId: 420 }))
await game(scrimS, matchBody({ ours: [puuid('p1')] }), 'pending_fetch')
check('a remake, a Solo/Duo game and an unfetched game give nothing', (await rowsOf(P[0])).length === 1)

// Our side by majority when our_team_id is not stored: P2..P5 on team 200 this time.
const flipped = matchBody({ ours: [] })
for (let i = 0; i < 4; i++) flipped.info.participants[5 + i].puuid = puuid(`p${i + 2}`)
const g2 = await game(scrimS, flipped)
check('our side is the one holding most of the group\'s accounts', (await one('select count(*)::int as n from public.player_competitive_games where game_id = $1', [g2])).n === 4)
await db.query('update public.team_session_games set our_team_id = 100 where id = $1', [g2])
check('a stored our_team_id wins (the members on the other side leave)', (await one('select count(*)::int as n from public.player_competitive_games where game_id = $1', [g2])).n === 0)
await db.query('delete from public.team_session_games where id = $1', [g2])

// A Zenith scrim on P1's linked account.
const zEv = await slot(G2, 'scrim', 'Zenith scrim')
const gz = await game(await sessionOf(zEv), matchBody({ ours: [puuid('p1smurf'), puuid('mate2')], start: Date.parse('2026-12-06T19:00:00Z'), win: false }))
const z = (await rowsOf(P[0])).find((r) => r.game_id === gz)
check('a linked account counts for its owner, in their other group', z && z.group_name === 'Zenith' && z.win === false && z.role === 'TOP', z)

section('Tournaments')
const T = await as(OWNER, async () => (await one('select public.save_tournament($1, null, $2::jsonb) as id',
  [G, JSON.stringify({ name: 'Nova Cup', kind: 'oneshot', starts_on: '2026-12-01', ends_on: '2026-12-20', color: '#4DA3FF' })])).id)
const tEv = await slot(G, 'tournament', 'Nova Cup R1')
const tg = await game(await sessionOf(tEv), matchBody({ ours: P.slice(0, 5).map((_, i) => puuid(`p${i + 1}`)), start: Date.parse('2026-12-07T19:00:00Z') }))
check('a game of a tournament slot is a tournament game', (await rowsOf(P[1])).find((r) => r.game_id === tg)?.kind === 'tournament')
const team = (await one(`insert into public.tournament_teams (tournament_id, group_id, name) values ($1, $2, 'Orion') returning id`, [T, G])).id
const tm = (await one(`insert into public.tournament_matches (tournament_id, group_id, bo, calendar_event_id, opponent_team_id) values ($1, $2, 'bo1', $3, $4) returning id`, [T, G, tEv, team])).id
const linked = (await rowsOf(P[1])).find((r) => r.game_id === tg)
check('… linked to its tournament and match once the match takes the slot', linked.tournament_id === T && linked.tournament_match_id === tm, linked)
// A scrim slot later turned into a tournament match's slot.
const tm2 = (await one(`insert into public.tournament_matches (tournament_id, group_id, bo) values ($1, $2, 'bo1') returning id`, [T, G])).id
await db.query('update public.tournament_matches set calendar_event_id = $1 where id = $2', [scrimEv, tm2])
check('a slot linked afterwards turns its scrim games into tournament games', (await rowsOf(P[0])).find((r) => r.game_id === g1)?.kind === 'tournament')
await db.query('update public.tournament_matches set calendar_event_id = null where id = $1', [tm2])
check('… and back to scrims when unlinked', (await rowsOf(P[0])).find((r) => r.game_id === g1)?.kind === 'scrim')
await db.query(`insert into public.tournament_player_records (tournament_id, group_id, player_key, user_id, puuid, display_name, games_played, games_total)
  values ($1, $2, $3, $4, $5, 'P1', 1, 1)`, [T, G, `user:${P[0]}`, P[0], puuid('p1')])
// Cyber PJ1: an upcoming match (a slot, no result; a typed future date) stays hidden; a typed past date shows.
const team2 = (await one(`insert into public.tournament_teams (tournament_id, group_id, name) values ($1, $2, 'Vanta') returning id`, [T, G])).id
const team3 = (await one(`insert into public.tournament_teams (tournament_id, group_id, name) values ($1, $2, 'Helix') returning id`, [T, G])).id
await db.query(`insert into public.tournament_matches (tournament_id, group_id, bo, opponent_team_id, played_at) values ($1, $2, 'bo1', $3, now() + interval '3 days')`, [T, G, team2])
await db.query(`insert into public.tournament_matches (tournament_id, group_id, bo, opponent_team_id, played_at) values ($1, $2, 'bo1', $3, now() - interval '3 days')`, [T, G, team3])

section('Who reads a profile')
const own = await profileOf(P[0], P[0])
check('the player reads their profile: every game, all teams', own.games.length === 3 && new Set(own.games.map((g) => g.groupName)).size === 2, own.games.map((g) => g.groupName))
const ms = own.tournaments[0]?.matches ?? []
check('… their tournaments with the team\'s matches already played', own.tournaments.length === 1 && own.tournaments[0].name === 'Nova Cup'
  && ms.length === 1 && ms[0].opponent === 'Helix', ms)
check('PJ1: no upcoming match (unplayed slot, future date)', !ms.some((m) => m.opponent === 'Orion' || m.opponent === 'Vanta'), ms)
await db.query(`update public.tournament_matches set result = 'win', result_source = 'manager', our_score = 1, their_score = 0 where id = $1`, [tm])
const orion = (await profileOf(P[0], P[0])).tournaments[0].matches.find((m) => m.opponent === 'Orion')
check('PJ1: once played it shows, dated by its first game, not by its slot', orion && orion.result === 'win'
  && Date.parse(orion.playedAt) === Date.parse('2026-12-07T19:00:00Z'), orion)
check('… and who they are', own.player?.displayName === 'P1' && own.player?.riotId === 'P1#EUW', own.player)
const json = JSON.stringify(own)
check('nothing of another player: no puuid, no enemy line', !json.includes('puuid-') && !json.includes('"participants"'))
check('a teammate of a current group reads it, the other group\'s games included', (await profileOf(P[1], P[0])).games.length === 3)
check('the group\'s staff reads it', (await profileOf(COACH, P[0])).games.length === 3)
check('a member of the other group reads it too', (await profileOf(MATE2, P[0])).games.length === 3)
check('a teammate reads only that player\'s rows (P2: two games)', (await profileOf(P[0], P[1])).games.length === 2)
check('a stranger: FORBIDDEN', (await code(() => profileOf(STRANGER, P[0]))) === 'FORBIDDEN')
check('… anon: refused', (await code(() => profileOf(null, P[0]))) !== 'OK')
check('the snapshot table is closed to clients', (await code(() => as(P[0], () => db.query('select * from public.player_competitive_games')))) !== 'OK')
check('the capture function is closed to clients', (await code(() => as(P[0], () => db.query('select private.capture_competitive_game($1)', [g1]))) ) !== 'OK')
await as(P[0], () => db.query('select public.set_my_trophies_public(true)'))
check('« Profil public » on: any signed-in user reads it', (await profileOf(STRANGER, P[0])).games.length === 3)
await as(P[0], () => db.query('select public.set_my_trophies_public(false)'))
check('… off again: FORBIDDEN', (await code(() => profileOf(STRANGER, P[0]))) === 'FORBIDDEN')

section('Joining, leaving, deleting')
await member(G, P[5], ['sub'], 'P6')
const g6 = await game(scrimS, matchBody({ ours: [puuid('p1'), puuid('p2'), puuid('p3'), puuid('p4'), puuid('p6')] }))
check('a member without a verified puuid gets nothing yet', (await rowsOf(P[5])).length === 0)
await db.query(`update public.group_members set puuid = $1, puuid_status = 'verified' where group_id = $2 and user_id = $3`, [puuid('p6'), G, P[5]])
check('… their verification captures the group\'s past games', (await rowsOf(P[5])).length === 1)
await db.query('delete from public.group_members where group_id = $1 and user_id = $2', [G2, P[0]])
check('leaving a group keeps the player\'s games of it', (await rowsOf(P[0])).some((r) => r.game_id === gz))
await db.query(`update public.team_session_games set match_json = match_json where id = $1`, [gz])
check('… even when the game is captured again', (await rowsOf(P[0])).some((r) => r.game_id === gz))
check('… and the other group no longer reads their profile', (await code(() => profileOf(MATE2, P[0]))) === 'FORBIDDEN')
await db.query('delete from public.team_session_games where id = $1', [g6])
check('a game removed from its session (group still there) goes', (await one('select count(*)::int as n from public.player_competitive_games where game_id = $1', [g6])).n === 0)
await db.query('delete from public.groups where id = $1', [G2])
const kept = (await rowsOf(MATE2)).find((r) => r.game_id === gz)
check('a deleted group: its players keep their games (group_id null, name kept)', kept && kept.group_id === null && kept.group_name === 'Zenith', kept)
await db.query('delete from auth.users where id = $1', [MATE2])
check('a deleted account takes its rows', (await rowsOf(MATE2)).length === 0)

section('Rollback')
err = await fails(() => db.exec(rollback))
check('rollback applies', err === null, err)
check('table, triggers and functions gone', (await one(`select to_regclass('public.player_competitive_games') is null
  and to_regprocedure('public.get_player_competitive_profile(uuid)') is null
  and not exists (select 1 from pg_trigger where tgname like 'player_competitive_games_%') as gone`)).gone === true)
err = await fails(() => db.exec(rollback))
check('rollback re-runs', err === null, err)
err = await fails(() => db.exec(migration))
check('the migration applies again after the rollback (backfill included)', err === null, err)
check('… the backfill rebuilds the snapshot', (await one('select count(*)::int as n from public.player_competitive_games')).n > 0)

console.log(`\n${passes} passed, ${failures} failed`)
process.exit(failures ? 1 : 0)
