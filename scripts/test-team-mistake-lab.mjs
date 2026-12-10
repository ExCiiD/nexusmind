#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261205230000_team_mistake_lab.sql (team_lab_roster, submit_team_lab_game,
 * forget_team_lab, team_lab_games / team_lab_mistakes and their RLS, the consent and leave triggers) and its rollback,
 * on a throw-away Postgres (PGlite 0.3.16, PostgreSQL 17) rebuilt from every migration of supabase/migrations. Never
 * connects to production.
 *
 * Usage: node scripts/test-team-mistake-lab.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const M = '20261205230000_team_mistake_lab.sql'
const migration = forPglite(readFileSync(join(migDir, M), 'utf-8'))
const rollback = readFileSync(join(repo, 'supabase/rollback/20261205230000_rollback.sql'), 'utf-8')

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${detail}`}`)
  if (!ok) failures++
}
const section = (t) => console.log(`\n── ${t}`)

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f < M))

const one = async (sql, params) => (await db.query(sql, params)).rows[0]
// A failed multi-statement exec can leave PGlite's implicit transaction aborted: close it.
async function fails(fn) { try { await fn(); return null } catch (e) { await db.exec('rollback').catch(() => {}); return e.message } }
async function as(user, fn) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user])
  await db.exec('set role authenticated')
  try { return await fn() } finally { await db.exec('reset role') }
}
async function asAnon(fn) { await db.exec('set role anon'); try { return await fn() } finally { await db.exec('reset role') } }

// ── Migration ───────────────────────────────────────────────────────────────────────────────────────────────────────
section('Migration')
let err = await fails(() => db.exec(migration))
check(`${M} applies after every other migration`, err === null, err)
err = await fails(() => db.exec(migration))
check(`${M} re-runs`, err === null, err)

// ── Seed ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const u = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const OWNER = u(1), COACH = u(2), MANAGER = u(3), S1 = u(4), S2 = u(5), S3 = u(6), S4 = u(7), SUB = u(8), TRY = u(9),
  OUTSIDER = u(10), OWNER2 = u(11), ANALYST = u(12)
const G = '1000000a-0000-0000-0000-00000000000b', G2 = '20000000-0000-0000-0000-000000000002'
const pu = (c) => c.repeat(30)
const P1 = pu('a'), PL1 = pu('b'), P2 = pu('c'), P3 = pu('d'), P4 = pu('e'), P5 = pu('f'), PT = pu('g'), PO = pu('h')
const PG = pu('i'), PG2 = pu('j'), PGT = pu('k'), PGU = pu('l'), PZ = pu('z')

for (const id of Object.values({ OWNER, COACH, MANAGER, S1, S2, S3, S4, SUB, TRY, OUTSIDER, OWNER2, ANALYST })) {
  await db.query('insert into auth.users (id) values ($1)', [id])
}
await db.query(`insert into public.groups (id, name, kind, created_by) values ($1, 'G', 'team', $2), ($3, 'G2', 'team', $4)`, [G, OWNER, G2, OWNER2])
const member = (g, user, name, roles, puuid = null, status = null) => db.query(
  `insert into public.group_members (group_id, user_id, role, display_name, roles) values ($1, $2, 'player', $3, $4::text[])`, [g, user, name, roles])
  .then(() => puuid && db.query('update public.group_members set puuid = $1, puuid_status = $2 where group_id = $3 and user_id = $4', [puuid, status ?? 'verified', g, user]))
await member(G, OWNER, 'Owner', ['owner'])
await member(G, COACH, 'Coach', ['coach'])
await member(G, MANAGER, 'Manager', ['manager'])
await member(G, ANALYST, 'Analyst', ['analyst'])
await member(G, S1, 'Starter1', ['starter'], P1)
await member(G, S2, 'Starter2', ['starter'], P2)
await member(G, S3, 'Starter3', ['starter'], P3)
await member(G, S4, 'Starter4', ['starter'], P4)
await member(G, SUB, 'Sub', ['sub'], P5)
await member(G, TRY, 'Tryout', ['tryout'], PT)
const NOPUUID = u(13)
await db.query('insert into auth.users (id) values ($1)', [NOPUUID])
await member(G, NOPUUID, 'NoPuuid', ['starter'])
await member(G2, OWNER2, 'Owner2', ['owner'])
await member(G2, OUTSIDER, 'Out', ['starter'], PO)
await member(G2, S1, 'Starter1', ['starter'], P1)
await db.query(`insert into public.member_riot_accounts (user_id, game_name, tag_line, platform, puuid, puuid_status)
  values ($1, 'Linked', 'EUW', 'EUW1', $2, 'verified')`, [S1, PL1])
const guest = async (name, roles, puuid, status = 'verified') => (await one(
  `insert into public.group_guest_players (group_id, display_name, game_name, tag_line, platform, roles, puuid, puuid_status, created_by)
   values ($1, $2, $2, 'EUW', 'EUW1', $3::text[], $4, $5, $6) returning id`, [G, name, roles, puuid, status, OWNER])).id
const GS = await guest('GuestStarter', ['starter'], PG)
const GSUB = await guest('GuestSub', ['sub'], PG2)
const GTRY = await guest('GuestTryout', ['tryout'], PGT)
const GUNV = await guest('GuestUnverified', ['starter'], PGU, 'not_found')
const GDUP = await guest('GuestDup', ['starter'], P4) // the same puuid as the member S4

// ── team_lab_roster ─────────────────────────────────────────────────────────────────────────────────────────────────
section('team_lab_roster')
const roster = await as(S1, async () => (await one('select public.team_lab_roster($1) as r', [G])).r)
const keys = roster.players.map((p) => p.key).sort()
const expected = [S1, S2, S3, S4, SUB, `guest:${GS}`, `guest:${GSUB}`].sort()
check('roster = starters, sub, guest starter, guest sub', JSON.stringify(keys) === JSON.stringify(expected), JSON.stringify(keys))
check('min is 5', roster.min === 5)
check('me is the caller\'s key', roster.me === S1)
check('a member\'s linked verified account is listed with their main puuid', JSON.stringify(roster.players.find((p) => p.key === S1)?.puuids) === JSON.stringify([P1, PL1].sort()))
check('no tryout member', !keys.includes(TRY))
check('no staff who does not play (owner, coach, manager, analyst)', ![OWNER, COACH, MANAGER, ANALYST].some((k) => keys.includes(k)))
check('no tryout guest', !keys.includes(`guest:${GTRY}`))
check('no unverified guest', !keys.includes(`guest:${GUNV}`))
check('guest with a member\'s puuid is dropped (deduplicated)', !keys.includes(`guest:${GDUP}`))
check('names come back', roster.players.find((p) => p.key === `guest:${GS}`)?.name === 'GuestStarter')
check('a tryout member gets the roster with me = null', (await as(TRY, async () => (await one('select public.team_lab_roster($1) as r', [G])).r)).me === null)
check('a non-member is refused (NOT_A_MEMBER)', /NOT_A_MEMBER/.test(await fails(() => as(OUTSIDER, () => db.query('select public.team_lab_roster($1)', [G]))) ?? ''))
check('anon cannot call it', (await fails(() => asAnon(() => db.query('select public.team_lab_roster($1)', [G])))) !== null)
// A member who also holds a guest copy in the roster (merged guest) is out of this test: merged guests are excluded by the SQL.

// ── submit_team_lab_game ────────────────────────────────────────────────────────────────────────────────────────────
section('submit_team_lab_game')
const day = 86400000
const iso = (msAgo) => new Date(Date.now() - msAgo).toISOString()
let matchN = 0
const newMatch = () => `EUW1_70000000${String(++matchN).padStart(2, '0')}`
const game = (match, puuid, allies, extra = {}) => ({ matchId: match, puuid, champion: 'Ahri', role: 'MIDDLE', win: true,
  playedAt: iso(day), durationSec: 1800, allies, hasVideo: false, ...extra })
const mistake = (i = 0) => ({ slug: 'late-ward', label: `Late ward ${i}`, category: 'vision', gameTimeSec: 600 + i, severity: 2,
  tier: 'medium', gold: -300, garbageTime: false, autoDetected: true, hasVideo: false })
const mistakes = (n) => Array.from({ length: n }, (_, i) => mistake(i))
const submit = (user, g, ms, group = G) => as(user, async () => (await one('select public.submit_team_lab_game($1, $2::jsonb, $3::jsonb) as r',
  [group, JSON.stringify(g), JSON.stringify(ms)])).r)
const code = async (fn) => { const e = await fails(fn); return e ? (e.match(/[A-Z_]{6,}/)?.[0] ?? e) : 'OK' }
const TEAM = [P1, P2, P3, P4, P5]

const M1 = newMatch()
const r1 = await submit(S1, game(M1, P1, TEAM), mistakes(3))
check('5 roster players on the same side: stored', r1?.stored === true)
check('rosterKeys = the 5 players', JSON.stringify(r1?.rosterKeys) === JSON.stringify([S1, S2, S3, S4, SUB].sort()), JSON.stringify(r1?.rosterKeys))
const M2 = newMatch()
check('with the sub and two guests (starter, sub): stored', (await code(() => submit(SUB, game(M2, P5, [P5, P2, P3, PG, PG2]), mistakes(1)))) === 'OK')
const M3 = newMatch()
check('author under a linked verified account: stored', (await code(() => submit(S1, game(M3, PL1, [PL1, P2, P3, P4, P5]), mistakes(1)))) === 'OK')
check('the guest who shares S4\'s puuid counts once (as S4)', JSON.stringify((await one('select roster_keys from public.team_lab_games where match_id = $1', [M1])).roster_keys) === JSON.stringify([S1, S2, S3, S4, SUB].sort()))

check('4 roster players + 1 stranger: NOT_A_TEAM_GAME', (await code(() => submit(S1, game(newMatch(), P1, [P1, P2, P3, P4, PZ]), mistakes(1)))) === 'NOT_A_TEAM_GAME')
check('one player on two accounts counts once: NOT_A_TEAM_GAME', (await code(() => submit(S1, game(newMatch(), P1, [P1, PL1, P2, P3, P4]), mistakes(1)))) === 'NOT_A_TEAM_GAME')
check('a tryout among the five does not count: NOT_A_TEAM_GAME', (await code(() => submit(S1, game(newMatch(), P1, [P1, P2, P3, P4, PT]), mistakes(1)))) === 'NOT_A_TEAM_GAME')
check('an unverified guest does not count: NOT_A_TEAM_GAME', (await code(() => submit(S1, game(newMatch(), P1, [P1, P2, P3, P4, PGU]), mistakes(1)))) === 'NOT_A_TEAM_GAME')
check('tryout author: NOT_A_ROSTER_PLAYER', (await code(() => submit(TRY, game(newMatch(), PT, [PT, P1, P2, P3, P4]), mistakes(1)))) === 'NOT_A_ROSTER_PLAYER')
check('coach author: NOT_A_ROSTER_PLAYER', (await code(() => submit(COACH, game(newMatch(), P1, TEAM), mistakes(1)))) === 'NOT_A_ROSTER_PLAYER')
check('non-member: NOT_A_MEMBER', (await code(() => submit(OUTSIDER, game(newMatch(), PO, TEAM), mistakes(1)))) === 'NOT_A_MEMBER')
check('puuid of a teammate: NOT_MY_GAME', (await code(() => submit(S1, game(newMatch(), P2, TEAM), mistakes(1)))) === 'NOT_MY_GAME')
check('own puuid not among the allies: NOT_MY_GAME', (await code(() => submit(S1, game(newMatch(), PL1, TEAM), mistakes(1)))) === 'NOT_MY_GAME')
await db.query('insert into public.group_sharing (group_id, user_id, share_reviews) values ($1, $2, false)', [G, S2])
check('share_reviews = false: NO_CONSENT', (await code(() => submit(S2, game(newMatch(), P2, TEAM), mistakes(1)))) === 'NO_CONSENT')
await db.query('update public.group_sharing set share_reviews = true where group_id = $1 and user_id = $2', [G, S2])
check('a sharing row back on: accepted again', (await code(() => submit(S2, game(M1, P2, TEAM), mistakes(2)))) === 'OK')
// Cyber (05/12): GAME_MISMATCH removed, two copies of a match that differ are both kept.
check('other allies than an existing copy: accepted (no GAME_MISMATCH any more)', (await code(() => submit(S3, game(M1, P3, [P1, P2, P3, P4, PG]), mistakes(1)))) === 'OK')
check('other result than an existing copy: accepted', (await code(() => submit(S3, game(M1, P3, TEAM, { win: false }), mistakes(1)))) === 'OK'
  && (await one('select win from public.team_lab_games where match_id = $1 and user_id = $2', [M1, S3])).win === false
  && (await one('select win from public.team_lab_games where match_id = $1 and user_id = $2', [M1, S1])).win === true)
check('same allies in another order: accepted', (await code(() => submit(S3, game(M1, P3, [P5, P4, P3, P2, P1]), mistakes(1)))) === 'OK')
check('played 121 days ago: BAD_GAME', (await code(() => submit(S1, game(newMatch(), P1, TEAM, { playedAt: iso(121 * day) }), mistakes(1)))) === 'BAD_GAME')
check('played 119 days ago: accepted', (await code(() => submit(S1, game(newMatch(), P1, TEAM, { playedAt: iso(119 * day) }), mistakes(1)))) === 'OK')
check('played in the future: BAD_GAME', (await code(() => submit(S1, game(newMatch(), P1, TEAM, { playedAt: iso(-3600000) }), mistakes(1)))) === 'BAD_GAME')
check('201 mistakes: BAD_MISTAKES', (await code(() => submit(S1, game(newMatch(), P1, TEAM), mistakes(201)))) === 'BAD_MISTAKES')
const M200 = newMatch()
check('200 mistakes: accepted', (await code(() => submit(S1, game(M200, P1, TEAM), mistakes(200)))) === 'OK')
check('4 allies: BAD_GAME', (await code(() => submit(S1, game(newMatch(), P1, [P1, P2, P3, P4]), mistakes(1)))) === 'BAD_GAME')
check('a duplicate ally: BAD_GAME', (await code(() => submit(S1, game(newMatch(), P1, [P1, P1, P2, P3, P4]), mistakes(1)))) === 'BAD_GAME')
check('a malformed match id: refused', (await code(() => submit(S1, game('euw1_1', P1, TEAM), mistakes(1)))) !== 'OK')
check('a free-text field is refused (bad category)', (await code(() => submit(S1, game(newMatch(), P1, TEAM), [{ ...mistake(), category: 'note' }]))) !== 'OK')
check('a mistake that is not an object: BAD_MISTAKES', (await code(() => submit(S1, game(newMatch(), P1, TEAM), ['x']))) === 'BAD_MISTAKES')

section('re-sending replaces the mistakes atomically')
const countOf = async (match, user) => (await one('select count(*)::int as n from public.team_lab_mistakes where match_id = $1 and user_id = $2', [match, user])).n
check('first send: 3 mistakes', (await countOf(M1, S1)) === 3)
await submit(S1, game(M1, P1, TEAM), [mistake(9)])
check('re-send with 1: 1 mistake left, the new one', (await countOf(M1, S1)) === 1
  && (await one('select tag_label, ord from public.team_lab_mistakes where match_id = $1 and user_id = $2', [M1, S1])).tag_label === 'Late ward 9')
check('a failed re-send keeps the previous lines', (await code(() => submit(S1, game(M1, P1, TEAM), [mistake(1), 'x']))) === 'BAD_MISTAKES' && (await countOf(M1, S1)) === 1)
await submit(S1, game(M1, P1, TEAM), [])
check('re-send with none: 0 mistakes, the game stays', (await countOf(M1, S1)) === 0
  && (await one('select count(*)::int as n from public.team_lab_games where match_id = $1 and user_id = $2', [M1, S1])).n === 1)
check('the other players\' lines of that game are untouched', (await countOf(M1, S2)) === 2 && (await countOf(M1, S3)) === 1)
await submit(S1, game(M1, P1, TEAM), mistakes(3))

section('size limits: 15,000 per player, 50,000 per group')
const fill = async (user, puuid, games, prefix) => {
  await db.query(`insert into public.team_lab_games (group_id, match_id, user_id, puuid, champion, win, played_at, duration_sec, allies, roster_keys)
    select $1, $4 || lpad(n::text, 6, '0'), $2::uuid, $3, 'Ahri', true, now() - interval '1 day', 1800, array[$3, $3 || 'x', $3 || 'y', $3 || 'z', $3 || 'w'], array[$2::uuid::text]
    from generate_series(1, $5) n`, [G, user, puuid, prefix, games])
  await db.query(`insert into public.team_lab_mistakes (group_id, match_id, user_id, ord, tag_slug, tag_label, tag_category, game_time_sec, severity)
    select $1, $4 || lpad(n::text, 6, '0'), $2, o, 'x', 'x', 'macro', 1, 1 from generate_series(1, $3) n, generate_series(0, 199) o`, [G, user, games, prefix])
}
const sizeMatches = []
const sizeMatch = () => { const m = newMatch(); sizeMatches.push(m); return m }
const playerCount = async (user) => (await one('select count(*)::int as n from public.team_lab_mistakes where group_id = $1 and user_id = $2', [G, user])).n
const groupCountOf = async () => (await one('select count(*)::int as n from public.team_lab_mistakes where group_id = $1', [G])).n
const FULL1 = sizeMatch()
check('S2 sends a game with 10 mistakes', (await code(() => submit(S2, game(FULL1, P2, TEAM), mistakes(10)))) === 'OK')
await fill(S2, P2, 74, 'EUW1_81') // + 14,800
const roomS2 = 15000 - (await playerCount(S2))
check(`S2 at ${15000 - roomS2}: filling up to exactly 15,000 is accepted`, roomS2 > 0 && roomS2 <= 200
  && (await code(() => submit(S2, game(sizeMatch(), P2, TEAM), mistakes(roomS2)))) === 'OK' && (await playerCount(S2)) === 15000, String(roomS2))
check('15,000 + 1: PLAYER_FULL', (await code(() => submit(S2, game(sizeMatch(), P2, TEAM), mistakes(1)))) === 'PLAYER_FULL')
check('re-sending an existing game (its own lines not counted): accepted', (await code(() => submit(S2, game(FULL1, P2, TEAM), mistakes(10)))) === 'OK')
check('another player is not limited by S2\'s count', (await code(() => submit(SUB, game(sizeMatch(), P5, TEAM), mistakes(5)))) === 'OK')
await fill(S4, P4, Math.floor((50000 - (await groupCountOf())) / 200), 'EUW1_82')
const roomG = 50000 - (await groupCountOf())
check(`group at ${50000 - roomG}: filling up to exactly 50,000 is accepted`, roomG >= 0 && roomG < 200
  && (roomG === 0 || (await code(() => submit(SUB, game(sizeMatch(), P5, TEAM), mistakes(roomG)))) === 'OK') && (await groupCountOf()) === 50000, String(roomG))
check('50,000 + 1 in the group: GROUP_FULL', (await code(() => submit(SUB, game(sizeMatch(), P5, TEAM), mistakes(1)))) === 'GROUP_FULL')
await db.query("delete from public.team_lab_games where group_id = $1 and (match_id like 'EUW1_81%' or match_id like 'EUW1_82%' or match_id = any($2))", [G, sizeMatches])
check('room again once the bulk is gone', (await code(() => submit(SUB, game(sizeMatch(), P5, TEAM), mistakes(200)))) === 'OK')
await db.query('delete from public.team_lab_games where group_id = $1 and match_id = any($2)', [G, sizeMatches])

// ── RLS ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
section('RLS: reading')
const sees = async (user, author = S1, match = M1) => {
  const g = (await as(user, () => db.query('select 1 from public.team_lab_games where group_id = $1 and match_id = $2 and user_id = $3', [G, match, author]))).rows.length
  const m = (await as(user, () => db.query('select 1 from public.team_lab_mistakes where group_id = $1 and match_id = $2 and user_id = $3', [G, match, author]))).rows.length
  return g === 1 && m > 0 ? 'both' : g === 0 && m === 0 ? 'none' : `games ${g} mistakes ${m}`
}
for (const [name, user] of Object.entries({ 'the author': S1, 'another starter': S2, 'the sub': SUB, 'the coach': COACH, 'the manager': MANAGER, 'the owner': OWNER, 'the analyst': ANALYST })) {
  check(`${name} reads the game and its mistakes`, (await sees(user)) === 'both', await sees(user))
}
check('a starter with no verified puuid reads (viewer = roles, not the puuid roster)', (await sees(NOPUUID)) === 'both', await sees(NOPUUID))
check('a starter with no verified puuid is not in the roster and cannot send', !(await as(S1, async () => (await one('select public.team_lab_roster($1) as r', [G])).r)).players.some((p) => p.key === NOPUUID)
  && (await code(() => submit(NOPUUID, game(newMatch(), P1, TEAM), mistakes(1)))) === 'NOT_A_ROSTER_PLAYER')
// LB3 edge: a member who is both on trial and on the bench (roles sub + tryout), if the roles allow it.
const TRYSUB = u(14)
await db.query('insert into auth.users (id) values ($1)', [TRYSUB])
const trySubErr = await fails(() => member(G, TRYSUB, 'TrySub', ['sub', 'tryout']))
const trySubRoles = trySubErr ? null : (await one('select roles from public.group_members where group_id = $1 and user_id = $2', [G, TRYSUB]))?.roles
console.log(`INFO  member with roles sub + tryout: ${trySubErr ? 'refused (' + trySubErr + ')' : JSON.stringify(trySubRoles) + ', reads: ' + (await sees(TRYSUB))}`)
check('a tryout member does not read', (await sees(TRY)) === 'none', await sees(TRY))
check('a member of another group does not read', (await sees(OUTSIDER)) === 'none', await sees(OUTSIDER))
check('a member of another group does not read via G2 either (S1 sent nothing there)', (await as(OWNER2, () => db.query('select 1 from public.team_lab_games'))).rows.length === 0)
check('anon reads nothing', (await fails(() => asAnon(() => db.query('select 1 from public.team_lab_games')))) !== null)
// The author's consent off, with the forget triggers off, to check the policy on its own.
await db.exec('alter table public.group_sharing disable trigger team_lab_consent_off; alter table public.group_sharing disable trigger team_lab_consent_insert')
await db.query('insert into public.group_sharing (group_id, user_id, share_reviews) values ($1, $2, false) on conflict (group_id, user_id) do update set share_reviews = false', [G, S1])
check('author with share_reviews off: invisible to teammates', (await sees(S2)) === 'none', await sees(S2))
check('author with share_reviews off: invisible to the coach', (await sees(COACH)) === 'none', await sees(COACH))
await db.query('update public.group_sharing set share_reviews = true where group_id = $1 and user_id = $2', [G, S1])
await db.exec('alter table public.group_sharing enable trigger team_lab_consent_off; alter table public.group_sharing enable trigger team_lab_consent_insert')
check('consent back on: visible again', (await sees(S2)) === 'both')

section('RLS: no direct write')
const direct = {
  'insert a game': `insert into public.team_lab_games (group_id, match_id, user_id, puuid, champion, win, played_at, duration_sec, allies, roster_keys)
    values ('${G}', 'EUW1_7999999999', '${S1}', '${P1}', 'Ahri', true, now(), 1, array['${P1}','${P2}','${P3}','${P4}','${P5}'], array['${S1}'])`,
  'update a game': `update public.team_lab_games set win = false where user_id = '${S1}'`,
  'delete a game': `delete from public.team_lab_games where user_id = '${S1}'`,
  'insert a mistake': `insert into public.team_lab_mistakes (group_id, match_id, user_id, ord, tag_slug, tag_label, tag_category, game_time_sec, severity)
    values ('${G}', '${M1}', '${S1}', 150, 'x', 'x', 'macro', 1, 1)`,
  'update a mistake': `update public.team_lab_mistakes set severity = 3 where user_id = '${S1}'`,
  'delete a mistake': `delete from public.team_lab_mistakes where user_id = '${S1}'`,
}
for (const [label, sql] of Object.entries(direct)) check(`authenticated cannot ${label}`, (await fails(() => as(S1, () => db.query(sql)))) !== null)
check('the lines are intact after the attempts', (await countOf(M1, S1)) === 3)

// ── Triggers, forget ────────────────────────────────────────────────────────────────────────────────────────────────
section('triggers and forget_team_lab')
const linesOf = async (user, group = G) => (await one('select count(*)::int as n from public.team_lab_games where group_id = $1 and user_id = $2', [group, user])).n
check('S2 has lines before', (await linesOf(S2)) === 1)
await db.query('update public.group_sharing set share_reviews = false where group_id = $1 and user_id = $2', [G, S2])
check('consent turned off (update): S2\'s lines of G are deleted', (await linesOf(S2)) === 0 && (await countOf(M1, S2)) === 0)
check('the others\' lines stay', (await linesOf(S1)) > 0 && (await linesOf(S3)) === 1)
await db.query('update public.group_sharing set share_reviews = true where group_id = $1 and user_id = $2', [G, S2])
await submit(S2, game(M1, P2, TEAM), mistakes(2))
await db.query('delete from public.group_sharing where group_id = $1 and user_id = $2', [G, S2])
await db.query('insert into public.group_sharing (group_id, user_id, share_reviews) values ($1, $2, false)', [G, S2])
check('a sharing row inserted with consent off: S2\'s lines are deleted', (await linesOf(S2)) === 0)
await db.query('update public.group_sharing set share_reviews = true where group_id = $1 and user_id = $2', [G, S2])
check('S3 has lines before leaving', (await linesOf(S3)) === 1)
const leaveErr = await fails(() => db.query('delete from public.group_members where group_id = $1 and user_id = $2', [G, S3]))
check('leaving the group: S3\'s lines are deleted', leaveErr === null && (await linesOf(S3)) === 0 && (await countOf(M1, S3)) === 0, leaveErr ?? '')
// S1 also plays in G2: a game there, to check forget per group.
await member(G2, S2, 'Starter2', ['starter'], P2)
await member(G2, S3, 'Starter3', ['starter'], P3)
await member(G2, S4, 'Starter4', ['starter'], P4)
await member(G2, SUB, 'Sub', ['sub'], P5)
const MG2 = newMatch()
check('S1 sends a game in G2 too', (await code(() => submit(S1, game(MG2, P1, TEAM), mistakes(1), G2))) === 'OK')
const nG = await linesOf(S1, G)
const forgotG = await as(S1, async () => (await one('select public.forget_team_lab($1) as n', [G])).n)
check('forget_team_lab(G): S1\'s lines of G only', forgotG === nG && (await linesOf(S1, G)) === 0 && (await linesOf(S1, G2)) === 1, `${forgotG} vs ${nG}`)
check('forget does not touch the others (SUB keeps M2)', (await linesOf(SUB)) === 1)
check('the forgotten mistakes are gone too (cascade)', (await one('select count(*)::int as n from public.team_lab_mistakes where user_id = $1 and group_id = $2', [S1, G])).n === 0)
await submit(S1, game(newMatch(), P1, [P1, P2, P4, P5, PG]), mistakes(1)) // S3 has left G: the guest starter makes the fifth
const forgotAll = await as(S1, async () => (await one('select public.forget_team_lab(null) as n')).n)
check('forget_team_lab(null): every group', forgotAll === 2 && (await linesOf(S1, G)) === 0 && (await linesOf(S1, G2)) === 0, String(forgotAll))
check('anon cannot forget', (await fails(() => asAnon(() => db.query('select public.forget_team_lab(null)')))) !== null)
check('anon cannot submit', (await fails(() => asAnon(() => db.query('select public.submit_team_lab_game($1, $2::jsonb, $3::jsonb)', [G, JSON.stringify(game(newMatch(), P1, TEAM)), '[]'])))) !== null)

// ── Rollback ────────────────────────────────────────────────────────────────────────────────────────────────────────
section('Rollback')
err = await fails(() => db.exec(rollback))
check('rollback passes', err === null, err)
err = await fails(() => db.exec(rollback))
check('rollback re-runs', err === null, err)
const left = (await one(`select (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where p.proname like '%team_lab%') as f, to_regclass('public.team_lab_games') as g, to_regclass('public.team_lab_mistakes') as m,
  (select count(*)::int from pg_trigger where tgname like 'team_lab%') as t`))
check('nothing of the lab is left (functions, tables, triggers)', left.f === 0 && left.g === null && left.m === null && left.t === 0, JSON.stringify(left))
check('leaving a group still works after the rollback', (await fails(() => db.query('delete from public.group_members where group_id = $1 and user_id = $2', [G2, SUB]))) === null)
err = await fails(() => db.exec(migration))
check('the migration re-applies after its rollback', err === null, err)
err = await fails(() => db.exec(migration))
check('and re-runs again', err === null, err)
check('it works again (S1 sends a game)', (await code(() => submit(S1, game(newMatch(), P1, [P1, P2, P4, P5, PG]), mistakes(1)))) === 'OK')

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed')
process.exit(failures ? 1 : 0)
