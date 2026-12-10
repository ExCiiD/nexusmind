#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261205235000_team_review_dismissals.sql (the « À revoir » removals and their
 * calibration journal: dismiss_team_review_moment, undo_team_review_dismissal, restore_team_review_moment,
 * team_review_dismissed_keys, RLS) and its rollback, on a throw-away Postgres (PGlite 0.3.16, PostgreSQL 17) rebuilt
 * from every migration of supabase/migrations. Never connects to production.
 *
 * Usage: node scripts/test-team-review-dismissals.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const M = '20261205235000_team_review_dismissals.sql'
const migration = forPglite(readFileSync(join(migDir, M), 'utf-8'))
const rollback = readFileSync(join(repo, 'supabase/rollback/20261205235000_rollback.sql'), 'utf-8')

let failures = 0, passes = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${detail}`}`)
  if (ok) passes++; else failures++
}
const section = (t) => console.log(`\n── ${t}`)

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f < M))

const one = async (sql, params) => (await db.query(sql, params)).rows[0]
async function fails(fn) { try { await fn(); return null } catch (e) { await db.exec('rollback').catch(() => {}); return e.message } }
async function as(user, fn) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user])
  await db.exec('set role authenticated')
  try { return await fn() } finally { await db.exec('reset role') }
}
async function asAnon(fn) { await db.exec('set role anon'); try { return await fn() } finally { await db.exec('reset role') } }
const code = async (fn) => { const e = await fails(fn); return e ? (e.match(/[A-Z_]{5,}/)?.[0] ?? e) : 'OK' }

// ── Migration ───────────────────────────────────────────────────────────────────────────────────────────────────────
section('Migration')
let err = await fails(() => db.exec(migration))
check(`${M} applies after every other migration`, err === null, err)
err = await fails(() => db.exec(migration))
check(`${M} re-runs`, err === null, err)

// ── Seed ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const u = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const OWNER = u(1), COACH = u(2), ASSIST = u(3), ANALYST = u(4), MANAGER = u(5), P1 = u(6), P2 = u(7), BENCH = u(8), TRY = u(9),
  OUTSIDER = u(10), OWNER2 = u(11)
const G = '1000000a-0000-0000-0000-00000000000b', G2 = '20000000-0000-0000-0000-000000000002'
const pu = (c) => c.repeat(30)
for (const id of [OWNER, COACH, ASSIST, ANALYST, MANAGER, P1, P2, BENCH, TRY, OUTSIDER, OWNER2]) await db.query('insert into auth.users (id) values ($1)', [id])
await db.query(`insert into public.groups (id, name, kind, created_by) values ($1, 'G', 'team', $2), ($3, 'G2', 'team', $4)`, [G, OWNER, G2, OWNER2])
const member = async (g, user, roles, puuid = null) => {
  await db.query(`insert into public.group_members (group_id, user_id, role, display_name, roles) values ($1, $2, 'player', 'x', $3::text[])`, [g, user, roles])
  if (puuid) await db.query(`update public.group_members set puuid = $1, puuid_status = 'verified' where group_id = $2 and user_id = $3`, [puuid, g, user])
}
await member(G, OWNER, ['owner'])
await member(G, COACH, ['coach'])
await member(G, ASSIST, ['coach'])
await db.query(`update public.group_members set coach_level = 'assistant' where group_id = $1 and user_id = $2`, [G, ASSIST])
await member(G, ANALYST, ['analyst'])
await member(G, MANAGER, ['manager'])
await member(G, P1, ['starter'], pu('a'))
await member(G, P2, ['starter'], pu('b'))
await member(G, BENCH, ['sub'], pu('c')) // a member who did not play this game
await member(G, TRY, ['tryout'], pu('d')) // a trial player who played
await member(G2, OWNER2, ['owner'])
await member(G2, OUTSIDER, ['starter'], pu('e'))
await member(G2, P1, ['starter'], pu('a'))

const ev = (await one(`insert into public.calendar_events (group_id, kind, title, starts_at, ends_at, created_by)
  values ($1, 'scrim', 'vs X', now() - interval '1 day', now() - interval '1 day' + interval '2 hours', $2) returning id`, [G, OWNER])).id
const session = (await one('select id from public.team_sessions where calendar_event_id = $1', [ev]))?.id
  ?? (await one('insert into public.team_sessions (group_id, calendar_event_id) values ($1, $2) returning id', [G, ev])).id
const matchJson = (puuids, duration = 1800) => JSON.stringify({ info: { gameDuration: duration, participants: puuids.map((p) => ({ puuid: p })) } })
const newGame = async (matchId, puuids, duration) => (await one(
  `insert into public.team_session_games (session_id, match_id, reported_by, status, match_json) values ($1, $2, $3, 'fetched', $4::jsonb) returning id`,
  [session, matchId, OWNER, matchJson(puuids, duration)])).id
const GAME = await newGame('EUW1_7000000001', [pu('a'), pu('b'), pu('d'), pu('x'), pu('y')])
const GAME2 = await newGame('EUW1_7000000002', [pu('a'), pu('b'), pu('d'), pu('x'), pu('y')])
const ev2 = (await one(`insert into public.calendar_events (group_id, kind, title, starts_at, ends_at, created_by)
  values ($1, 'scrim', 'other', now() - interval '1 day', now() - interval '1 day' + interval '2 hours', $2) returning id`, [G2, OWNER2])).id
const session2 = (await one('select id from public.team_sessions where calendar_event_id = $1', [ev2]))?.id
  ?? (await one('insert into public.team_sessions (group_id, calendar_event_id) values ($1, $2) returning id', [G2, ev2])).id
// A game of the other group (its rows must stay out of group 1's keys and journal); its id is not needed.
await one(`insert into public.team_session_games (session_id, match_id, reported_by, status, match_json) values ($1, 'EUW1_7000000003', $2, 'fetched', $3::jsonb) returning id`,
  [session2, OWNER2, matchJson([pu('e')])])

// Keys, as the app builds them.
const death = (subject, game, t) => `d:${subject}:${game}:${t}`
const team = (game, t) => `l:${game}:${t}`
const fight = (game, t) => `f:${game}:${t}`
const obj = (game, kind, t) => `o:${game}:${kind}:${t}`
const dismiss = (user, game, key, kind, subject = null, reason = null, atSec = 754, rule = 'deathIsolated') => as(user, async () =>
  (await one('select public.dismiss_team_review_moment($1, $2, $3, $4, $5, $6, $7, $8, $9) as r', [game, key, kind, rule, 'tag:1', 'v7', atSec, subject, reason])).r)
const rowOf = (id) => one('select * from public.team_review_dismissals where id = $1', [id])

// ── Rights ──────────────────────────────────────────────────────────────────────────────────────────────────────────
section('Who may remove what')
const rCoach = await dismiss(COACH, GAME, death(P1, GAME, 100), 'isolated', P1, 'pas isolé, il y avait le jungler')
check('staff (coach): a player\'s death, any kind', rCoach?.status === 'dismissed')
check('staff (coach): a team moment', (await dismiss(COACH, GAME, team(GAME, 200), 'teamfight'))?.status === 'dismissed')
check('staff (owner): a fight', (await dismiss(OWNER, GAME, fight(GAME, 300), 'fight'))?.status === 'dismissed')
check('staff (analyst): an objective', (await dismiss(ANALYST, GAME, obj(GAME, 'dragon', 400), 'objective'))?.status === 'dismissed')
check('staff (assistant coach): a guest\'s death', (await dismiss(ASSIST, GAME, death('guest:abc', GAME, 500), 'early', 'guest:abc'))?.status === 'dismissed')
const rP1 = await dismiss(P1, GAME, death(P1, GAME, 600), 'isolated', P1, 'TP en route')
check('player: their own death', rP1?.status === 'dismissed')
check('player: a teammate\'s death → FORBIDDEN', (await code(() => dismiss(P1, GAME, death(P2, GAME, 610), 'isolated', P2))) === 'FORBIDDEN')
check('player: a guest\'s death → FORBIDDEN', (await code(() => dismiss(P1, GAME, death('guest:abc', GAME, 620), 'early', 'guest:abc'))) === 'FORBIDDEN')
check('player: a team moment of a game they played', (await dismiss(P2, GAME, team(GAME, 700), 'skirmish'))?.status === 'dismissed')
check('player: an objective of a game they played', (await dismiss(P2, GAME, obj(GAME, 'baron', 1200), 'objective'))?.status === 'dismissed')
check('trial player who played: own death', (await dismiss(TRY, GAME, death(TRY, GAME, 650), 'isolated', TRY))?.status === 'dismissed')
check('member who did not play → FORBIDDEN', (await code(() => dismiss(BENCH, GAME, team(GAME, 800), 'teamfight'))) === 'FORBIDDEN')
check('member who did not play, own death → FORBIDDEN', (await code(() => dismiss(BENCH, GAME, death(BENCH, GAME, 810), 'isolated', BENCH))) === 'FORBIDDEN')
check('manager (not staff, did not play) → FORBIDDEN', (await code(() => dismiss(MANAGER, GAME, team(GAME, 820), 'teamfight'))) === 'FORBIDDEN')
check('non-member → NOT_FOUND', (await code(() => dismiss(OUTSIDER, GAME, team(GAME, 830), 'teamfight'))) === 'NOT_FOUND')
check('a member of G2 on a G game (P1 is in both, OUTSIDER only in G2) → NOT_FOUND', (await code(() => dismiss(OUTSIDER, GAME, death(OUTSIDER, GAME, 840), 'isolated', OUTSIDER))) === 'NOT_FOUND')
check('missing game → NOT_FOUND', (await code(() => dismiss(COACH, u(999), team(u(999), 1), 'teamfight'))) === 'NOT_FOUND')
check('signed out (no sub) → FORBIDDEN', (await code(() => dismiss('', GAME, team(GAME, 850), 'teamfight'))) === 'FORBIDDEN')
check('anon cannot call it', (await fails(() => asAnon(() => db.query('select public.dismiss_team_review_moment($1, $2, $3, $4, null, null, 1, null, null)', [GAME, team(GAME, 1), 'teamfight', 'x'])))) !== null)

section('dismissed_role')
const roleOf = async (game, key) => (await one('select dismissed_role from public.team_review_dismissals where game_id = $1 and moment_key = $2', [game, key]))?.dismissed_role
check('coach → coach', (await roleOf(GAME, death(P1, GAME, 100))) === 'coach')
check('owner → owner', (await roleOf(GAME, fight(GAME, 300))) === 'owner')
check('analyst → analyst', (await roleOf(GAME, obj(GAME, 'dragon', 400))) === 'analyst')
check('assistant coach → assistant_coach', (await roleOf(GAME, death('guest:abc', GAME, 500))) === 'assistant_coach')
check('player → player', (await roleOf(GAME, death(P1, GAME, 600))) === 'player')
const r = await rowOf(rP1.id)
check('the server fills group, session, match, author', r.group_id === G && r.session_id === session && r.match_id === 'EUW1_7000000001' && r.dismissed_by === P1 && r.subject_user === P1)
check('the reason is stored (trimmed)', r.reason === 'TP en route')

section('Keys and inputs')
const inv = async (label, key, kind, subject = null, atSec = 754, rule = 'deathIsolated', game = GAME) =>
  check(`${label} → INVALID_MOMENT`, (await code(() => dismiss(COACH, game, key, kind, subject, null, atSec, rule))) === 'INVALID_MOMENT')
await inv('objective kind outside the list (foo)', obj(GAME, 'foo', 60), 'objective')
await inv('objective without its kind', `o:${GAME}:60`, 'objective')
await inv('another game in the key', team(GAME2, 900), 'teamfight')
await inv('a death key naming another subject', death(P2, GAME, 900), 'isolated', P1)
await inv('a death without subject', death(P1, GAME, 900), 'isolated', null)
await inv('a team moment with a subject', team(GAME, 900), 'teamfight', P1)
await inv('a fight with the l: prefix', team(GAME, 900), 'fight')
await inv('a bad timer in the key', `l:${GAME}:9a`, 'teamfight')
await inv('an extra part after the timer', `l:${GAME}:900:x`, 'teamfight')
await inv('an unknown kind', team(GAME, 900), 'baron')
await inv('a bad subject', `d:bob:${GAME}:900`, 'isolated', 'bob')
await inv('timer beyond the game duration (1800 + 5)', team(GAME, 1806), 'teamfight', null, 1806)
await inv('negative timer', team(GAME, 900), 'teamfight', null, -1)
await inv('a bad rule', team(GAME, 900), 'teamfight', null, 900, 'Bad Rule')
check('timer at the game duration + 5: accepted', (await dismiss(COACH, GAME, team(GAME, 1805), 'teamfight', null, null, 1805))?.status === 'dismissed')
check('a decimal timer in the key: accepted', (await dismiss(COACH, GAME, `l:${GAME}:754.5`, 'teamfight'))?.status === 'dismissed')
check('each objective kind of the list: accepted', (await Promise.all(['elder', 'grubs', 'herald'].map(async (k, i) => (await dismiss(COACH, GAME, obj(GAME, k, 1000 + i), 'objective'))?.status))).every((s) => s === 'dismissed'))
check('a reason over 500 characters → REASON_TOO_LONG', (await code(() => dismiss(COACH, GAME, team(GAME, 950), 'teamfight', null, 'x'.repeat(501)))) === 'REASON_TOO_LONG')
check('no reason (null, or blank): stored as null', (await dismiss(COACH, GAME, team(GAME, 960), 'teamfight', null, '   '))?.status === 'dismissed'
  && (await one('select reason from public.team_review_dismissals where moment_key = $1', [team(GAME, 960)])).reason === null)
const twice = await dismiss(COACH, GAME, death(P1, GAME, 100), 'isolated', P1)
check('removing the same moment again → already (same id)', twice?.status === 'already' && twice.id === rCoach.id)
check('a removed teammate\'s death is still FORBIDDEN to a player (rights before « already »)', (await code(() => dismiss(P2, GAME, death(P1, GAME, 100), 'isolated', P1))) === 'FORBIDDEN')
const again = await dismiss(P2, GAME, team(GAME, 200), 'teamfight')
check('another member removing a removed team moment → already, the first author stands', again?.status === 'already'
  && (await one('select dismissed_by from public.team_review_dismissals where id = $1', [again.id])).dismissed_by === COACH)

// ── Reading ─────────────────────────────────────────────────────────────────────────────────────────────────────────
section('Reading')
const keysOf = async (user, group = G) => (await as(user, () => db.query('select * from public.team_review_dismissed_keys($1)', [group]))).rows
const k = await keysOf(BENCH)
check('keys RPC: a member gets the removed moments', k.length > 5)
check('keys RPC: only id, game, key, mine (no author, no reason)', JSON.stringify(Object.keys(k[0]).sort()) === JSON.stringify(['game_id', 'id', 'mine', 'moment_key']))
check('keys RPC: mine marks the caller\'s own', (await keysOf(P1)).filter((x) => x.mine).length === 1)
check('keys RPC: a non-member gets 0 rows', (await keysOf(OUTSIDER)).length === 0)
check('keys RPC: anon cannot call it', (await fails(() => asAnon(() => db.query('select * from public.team_review_dismissed_keys($1)', [G])))) !== null)
const tableOf = async (user) => (await as(user, () => db.query('select id, dismissed_by, reason from public.team_review_dismissals'))).rows
const total = Number((await one('select count(*) as n from public.team_review_dismissals')).n)
for (const [name, user] of Object.entries({ owner: OWNER, coach: COACH, 'assistant coach': ASSIST, analyst: ANALYST })) {
  check(`table: the ${name} sees the whole journal of the group (with reasons)`, (await tableOf(user)).length === total, `${(await tableOf(user)).length} / ${total}`)
}
check('table: a player sees only their own rows', (await tableOf(P1)).length === 1 && (await tableOf(P1))[0].dismissed_by === P1)
check('table: the manager (not staff) sees only their own (none)', (await tableOf(MANAGER)).length === 0)
check('table: a non-member sees nothing', (await tableOf(OUTSIDER)).length === 0)
check('table: anon reads nothing', (await fails(() => asAnon(() => db.query('select 1 from public.team_review_dismissals')))) !== null)

section('No direct write')
const direct = {
  insert: `insert into public.team_review_dismissals (group_id, match_id, moment_key, moment_kind, rule, at_sec, dismissed_role) values ('${G}', 'EUW1_1', 'l:x:1', 'teamfight', 'x', 1, 'owner')`,
  update: `update public.team_review_dismissals set reason = 'hack'`,
  delete: 'delete from public.team_review_dismissals',
}
for (const [label, sql] of Object.entries(direct)) check(`the staff cannot ${label} directly`, (await fails(() => as(COACH, () => db.query(sql)))) !== null)
check('nothing changed', Number((await one('select count(*) as n from public.team_review_dismissals')).n) === total
  && (await one(`select count(*)::int as n from public.team_review_dismissals where reason = 'hack'`)).n === 0)

// ── Undo ────────────────────────────────────────────────────────────────────────────────────────────────────────────
section('Undo (15 minutes)')
const undo = (user, id) => as(user, async () => (await one('select public.undo_team_review_dismissal($1) as ok', [id])).ok)
const rU = await dismiss(P2, GAME, death(P2, GAME, 1100), 'isolated', P2)
check('undo by someone else (staff) → false', (await undo(COACH, rU.id)) === false && !!(await rowOf(rU.id)))
check('undo by the author within 15 min → true, the row is gone', (await undo(P2, rU.id)) === true && !(await rowOf(rU.id)))
const rOld = await dismiss(P2, GAME, death(P2, GAME, 1110), 'isolated', P2)
await db.query(`update public.team_review_dismissals set created_at = now() - interval '16 minutes' where id = $1`, [rOld.id])
check('undo by the author after 15 min → false', (await undo(P2, rOld.id)) === false && !!(await rowOf(rOld.id)))
check('undo signed out → false', (await undo('', rP1.id)) === false)

// ── Restore ─────────────────────────────────────────────────────────────────────────────────────────────────────────
section('Restore by the staff')
const restore = (user, id) => as(user, async () => (await one('select public.restore_team_review_moment($1) as ok', [id])).ok)
const rR = await dismiss(P1, GAME, team(GAME, 1300), 'teamfight', null, 'pas un fight')
check('restore by a player (even the author) → false', (await restore(P1, rR.id)) === false)
check('restore by the manager → false', (await restore(MANAGER, rR.id)) === false)
check('restore by the staff of another group → false', (await restore(OWNER2, rR.id)) === false)
check('restore by the staff → true', (await restore(ASSIST, rR.id)) === true)
const rRow = await rowOf(rR.id)
check('the row stays, with restored_by and restored_at', !!rRow && rRow.restored_by === ASSIST && rRow.restored_at !== null && rRow.reason === 'pas un fight')
check('restored: missing from the keys', !(await keysOf(BENCH)).some((x) => x.id === rR.id))
check('restore twice → false', (await restore(COACH, rR.id)) === false)
check('undo on a restored row → false (even within 15 min)', (await undo(P1, rR.id)) === false && !!(await rowOf(rR.id)))
const rAgain = await dismiss(P2, GAME, team(GAME, 1300), 'teamfight')
check('the moment can be removed again: a new row', rAgain?.status === 'dismissed' && rAgain.id !== rR.id)
check('both rows kept for calibration', (await one('select count(*)::int as n from public.team_review_dismissals where moment_key = $1', [team(GAME, 1300)])).n === 2)

// ── Caps ────────────────────────────────────────────────────────────────────────────────────────────────────────────
section('Caps: 100 per game, 300 per 24 h, per author')
const seed = (user, game, n, from, createdAgo = '1 minute') => db.query(`insert into public.team_review_dismissals
  (group_id, session_id, game_id, match_id, moment_key, moment_kind, rule, at_sec, dismissed_by, dismissed_role, created_at)
  select $1::uuid, $2::uuid, $3::uuid, 'EUW1_x', 'l:' || coalesce($3::uuid::text, 'none') || ':' || (n + $5::int), 'teamfight', 'seed', 1, $4::uuid, 'coach', now() - $6::interval
  from generate_series(1, $7) n`, [G, session, game, user, from, createdAgo, n])
const countBy = async (user, game) => (await one(`select count(*)::int as n from public.team_review_dismissals where dismissed_by = $1 and ($2::uuid is null or game_id = $2)`, [user, game])).n
await seed(ANALYST, GAME2, 100 - (await countBy(ANALYST, GAME2)) - 1, 5000)
check('the 100th removal on one game: accepted', (await dismiss(ANALYST, GAME2, team(GAME2, 1700), 'teamfight'))?.status === 'dismissed' && (await countBy(ANALYST, GAME2)) === 100)
check('the 101st on that game → TOO_MANY', (await code(() => dismiss(ANALYST, GAME2, team(GAME2, 1701), 'teamfight'))) === 'TOO_MANY')
check('at the cap, an « already » answer is not refused', (await dismiss(ANALYST, GAME2, team(GAME2, 1700), 'teamfight'))?.status === 'already')
check('another author on that game is not capped', (await dismiss(COACH, GAME2, team(GAME2, 1702), 'teamfight'))?.status === 'dismissed')
const rest = await dismiss(COACH, GAME2, team(GAME2, 1703), 'teamfight')
await restore(COACH, rest.id)
check('restored rows still count (a restore does not free a slot)', (await one(`select count(*)::int as n from public.team_review_dismissals where dismissed_by = $1 and game_id = $2`, [COACH, GAME2])).n === 2)
// 24 h: OWNER, rows on no game (the journal outlives the game) and on GAME2, all in the last 24 h.
const owner24 = async () => (await one(`select count(*)::int as n from public.team_review_dismissals where dismissed_by = $1 and created_at > now() - interval '24 hours'`, [OWNER])).n
await seed(OWNER, null, 299 - (await owner24()), 10000)
await seed(OWNER, null, 50, 20000, '25 hours') // older than 24 h: they do not count
check('the 300th removal in 24 h: accepted', (await dismiss(OWNER, GAME2, fight(GAME2, 1600), 'fight'))?.status === 'dismissed' && (await owner24()) === 300)
check('the 301st in 24 h → TOO_MANY', (await code(() => dismiss(OWNER, GAME2, fight(GAME2, 1601), 'fight'))) === 'TOO_MANY')
check('at the cap, an « already » answer is not refused', (await dismiss(OWNER, GAME2, fight(GAME2, 1600), 'fight'))?.status === 'already')
check('another author is not capped', (await dismiss(ASSIST, GAME2, fight(GAME2, 1602), 'fight'))?.status === 'dismissed')

// ── The journal outlives a deleted game ─────────────────────────────────────────────────────────────────────────────
section('Deleted game or session')
const before = (await one('select count(*)::int as n from public.team_review_dismissals where match_id = $1', ['EUW1_7000000001'])).n
await db.query('delete from public.team_session_games where id = $1', [GAME])
const after = await one(`select count(*)::int as n, count(game_id)::int as with_game from public.team_review_dismissals where match_id = 'EUW1_7000000001'`)
check('deleting the game keeps the rows (game_id null, match_id kept)', after.n === before && after.with_game === 0)
check('those rows leave the keys RPC (no game)', !(await keysOf(BENCH)).some((x) => x.moment_key.includes(GAME)))
await db.query('delete from public.groups where id = $1', [G])
check('deleting the group deletes its journal', (await one('select count(*)::int as n from public.team_review_dismissals where group_id = $1', [G])).n === 0)

// ── Rollback ────────────────────────────────────────────────────────────────────────────────────────────────────────
section('Rollback')
err = await fails(() => db.exec(rollback))
check('rollback passes', err === null, err)
err = await fails(() => db.exec(rollback))
check('rollback re-runs', err === null, err)
const left = await one(`select to_regclass('public.team_review_dismissals') as t,
  (select count(*)::int from pg_proc where proname in ('dismiss_team_review_moment', 'undo_team_review_dismissal', 'restore_team_review_moment', 'team_review_dismissed_keys')) as f`)
check('table and the four functions are gone (restore included)', left.t === null && left.f === 0, JSON.stringify(left))
err = await fails(() => db.exec(migration))
check('the migration re-applies after its rollback', err === null, err)
err = await fails(() => db.exec(migration))
check('and re-runs again', err === null, err)

console.log(`\n${passes} passed, ${failures} failed`)
process.exit(failures ? 1 : 0)
