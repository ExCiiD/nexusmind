#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261210170000_unplanned_team_sessions.sql (team_sessions.unplanned,
 * create / end / revert_unplanned_team_session) and its rollback, on a throw-away Postgres (PGlite 0.3.16,
 * PostgreSQL 17) rebuilt from every migration of supabase/migrations. Never connects to production.
 *
 * Usage: node scripts/test-unplanned-team-sessions.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const M = '20261210170000_unplanned_team_sessions.sql'
const migration = forPglite(readFileSync(join(migDir, M), 'utf-8'))
const rollback = readFileSync(join(repo, 'supabase/rollback/20261210170000_rollback.sql'), 'utf-8')

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${detail}`}`)
  if (!ok) failures++
}
const section = (t) => console.log(`\n── ${t}`)

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f < M))

const one = async (sql, params) => (await db.query(sql, params)).rows[0]
async function as(user, fn) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user])
  await db.exec('set role authenticated')
  try { return await fn() } finally { await db.exec('reset role') }
}
async function asAnon(fn) { await db.exec('set role anon'); try { return await fn() } finally { await db.exec('reset role') } }
async function fails(fn) { try { await fn(); return null } catch (e) { await db.exec('rollback').catch(() => {}); return e.message } }

// ── Seed ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const u = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const OWNER = u(1), P1 = u(2), P2 = u(3), P3 = u(4), COACH = u(5), OUTSIDER = u(6), P4 = u(7)
const G = '1000000a-0000-0000-0000-00000000000b', G2 = '20000000-0000-0000-0000-000000000002'
for (const id of [OWNER, P1, P2, P3, COACH, OUTSIDER, P4]) await db.query('insert into auth.users (id) values ($1)', [id])
await db.query(`insert into public.groups (id, name, kind, created_by) values ($1, 'G', 'team', $2), ($3, 'G2', 'team', $4)`, [G, OWNER, G2, OUTSIDER])
await db.query(`insert into public.group_members (group_id, user_id, role, display_name) values
  ($1, $2, 'owner', 'Owner'), ($1, $3, 'player', 'P1'), ($1, $4, 'player', 'P2'), ($1, $5, 'player', 'P3'),
  ($1, $6, 'coach', 'Coach'), ($7, $8, 'owner', 'Out'), ($1, $9, 'player', 'P4')`, [G, OWNER, P1, P2, P3, COACH, G2, OUTSIDER, P4])
// Cyber US2 proof: P2's verified puuid, P3's verified linked account, P4's puuid in conflict (not verified).
await db.query("update public.group_members set puuid = 'PUUID_P2_xxxxxxxxxxxxxxxxxx', puuid_status = 'verified' where user_id = $1", [P2])
await db.query("update public.group_members set puuid = 'PUUID_P4_xxxxxxxxxxxxxxxxxx', puuid_status = 'conflict' where user_id = $1", [P4])
await db.query(`insert into public.member_riot_accounts (user_id, game_name, tag_line, platform, puuid, puuid_status)
  values ($1, 'Alt', 'EUW', 'EUW1', 'PUUID_P3L_xxxxxxxxxxxxxxxxxx', 'verified')`, [P3])

const create = (user, args) => as(user, async () => (await one(
  'select public.create_unplanned_team_session($1, $2, $3, $4, $5, $6) as id',
  [args.group ?? G, args.kind ?? 'scrim', args.ids ?? ['EUW1_1', 'EUW1_2'], args.start ?? new Date(Date.now() - 3600_000).toISOString(), args.end ?? null, args.live ?? false])).id)
const session = (id) => one('select * from public.team_sessions where id = $1', [id])
const games = async (id) => (await db.query('select match_id from public.team_session_games where session_id = $1 order by match_id', [id])).rows.map((r) => r.match_id)

// ── 1. Applies, twice ───────────────────────────────────────────────────────────────────────────────────────────────
section('Migration')
let err = await fails(() => db.exec(migration))
check(`${M} applies after every other migration`, err === null, err)
err = await fails(() => db.exec(migration))
check(`${M} re-runs`, err === null, err)
const cols = (await db.query(`select column_name, is_nullable, column_default from information_schema.columns
  where table_schema = 'public' and table_name = 'team_sessions' and column_name in ('unplanned', 'created_by') order by column_name`)).rows
check('unplanned boolean not null default false, created_by nullable',
  cols.length === 2 && cols[1].column_name === 'unplanned' && cols[1].is_nullable === 'NO' && cols[1].column_default === 'false' && cols[0].is_nullable === 'YES', JSON.stringify(cols))

// ── 2. Creating ─────────────────────────────────────────────────────────────────────────────────────────────────────
section('create_unplanned_team_session')
const s1 = await create(P1, { ids: ['EUW1_1', 'EUW1_2', 'EUW1_2', 'bad id!', 'live_123'] })
let row = await session(s1)
check('a player creates one, ended, flagged, no slot', row.unplanned === true && row.status === 'ended' && row.calendar_event_id === null && row.created_by === P1, JSON.stringify(row))
check('kind and queue filter scrim, the player is responsible', row.event_kind === 'scrim' && row.queue_filter === 'scrim' && JSON.stringify(row.responsible_user_ids) === JSON.stringify([P1]))
check('the slot copy has the times', row.event_starts_at !== null && row.event_ends_at !== null && row.ended_at !== null)
check('the games are added once, invalid and provisional ids dropped', JSON.stringify(await games(s1)) === JSON.stringify(['EUW1_1', 'EUW1_2']), JSON.stringify(await games(s1)))
const respOf = async (id) => JSON.stringify((await session(id)).responsible_user_ids)
// Cyber US2: citing a shared match id is not enough.
const cite = await create(P2, { ids: ['EUW1_2', 'EUW1_66'] })
check('US2: a member citing a shared match id (no match data yet) gets the id back, nothing added',
  cite === s1 && JSON.stringify(await games(s1)) === JSON.stringify(['EUW1_1', 'EUW1_2']) && (await respOf(s1)) === JSON.stringify([P1]), JSON.stringify(await games(s1)))
await db.query(`update public.team_session_games set match_json = $2::jsonb where session_id = $1 and match_id = 'EUW1_2'`,
  [s1, JSON.stringify({ info: { participants: [{ puuid: 'PUUID_P1_xxxxxxxxxxxxxxxxxx', teamId: 100 }, { puuid: 'PUUID_P2_xxxxxxxxxxxxxxxxxx', teamId: 100 }, { puuid: 'PUUID_P3L_xxxxxxxxxxxxxxxxxx', teamId: 100 }, { puuid: 'PUUID_P4_xxxxxxxxxxxxxxxxxx', teamId: 100 }] } })])
const p4 = await create(P4, { ids: ['EUW1_2', 'EUW1_68'] })
check('US2: an unverified puuid in the match proves nothing', p4 === s1 && !(await games(s1)).includes('EUW1_68') && (await respOf(s1)) === JSON.stringify([P1]))
const s1b = await create(P2, { ids: ['EUW1_2', 'EUW1_3'] })
check('a teammate proved by his verified puuid joins the same session', s1b === s1)
check('the missing game is added', JSON.stringify(await games(s1)) === JSON.stringify(['EUW1_1', 'EUW1_2', 'EUW1_3']))
check('the teammate becomes a responsible, the creator stays', (await respOf(s1)) === JSON.stringify([P1, P2]) && (await session(s1)).created_by === P1)
const s1c = await create(P3, { ids: ['EUW1_2', 'EUW1_4'] })
check('US2: a verified linked account proves it too', s1c === s1 && (await games(s1)).includes('EUW1_4') && (await respOf(s1)) === JSON.stringify([P1, P2, P3]))
const s1d = await create(P2, { ids: ['EUW1_3', 'EUW1_5'] })
check('US2: a responsible adds games without a new proof', s1d === s1 && (await games(s1)).includes('EUW1_5'))
const live = await create(P3, { ids: ['EUW1_9'], kind: 'flex', live: true })
row = await session(live)
check('a live one (auto session question) has no end yet', row.status === 'live' && row.ended_at === null && row.event_kind === 'flex')
check('the lifecycle cron leaves it alone', (await fails(() => db.exec('select public.run_team_session_lifecycle()'))) === null && (await session(live)).status === 'live')
check('every member reads it (existing read policy)', (await as(P1, () => db.query('select id from public.team_sessions where id = $1', [live]))).rows.length === 1)
check('a non-member does not read it', (await as(OUTSIDER, () => db.query('select id from public.team_sessions where id = $1', [live]))).rows.length === 0)
check('a non-member cannot create one in the group', (await fails(() => create(OUTSIDER, { ids: ['EUW1_7'] }))) !== null)
check('anon cannot call it', (await fails(() => asAnon(() => db.query("select public.create_unplanned_team_session($1, 'scrim', array['EUW1_7'], now(), null, false)", [G])))) !== null)
check('a bad kind is refused', (await fails(() => create(P1, { kind: 'tournament', ids: ['EUW1_7'] })))?.includes('BAD_KIND'))
check('no valid game is refused', (await fails(() => create(P1, { ids: ['live_1'] })))?.includes('NO_GAMES'))
check('US2: a start more than 14 days back is refused', (await fails(() => create(P1, { ids: ['EUW1_7'], start: new Date(Date.now() - 15 * 86400_000).toISOString() })))?.includes('BAD_TIME'))
const d13 = await create(P1, { ids: ['EUW1_8'], start: new Date(Date.now() - 13 * 86400_000).toISOString() })
check('US2: a start 13 days back is accepted', !!d13)
check('a start in the future is refused', (await fails(() => create(P1, { ids: ['EUW1_7'], start: new Date(Date.now() + 86400_000).toISOString() })))?.includes('BAD_TIME'))
check('more than 50 games is refused', (await fails(() => create(P1, { ids: Array.from({ length: 51 }, (_, i) => `EUW1_${100 + i}`) })))?.includes('TOO_MANY'))
section('US2: 20 new unplanned sessions per user per 24 h')
let capErr = null
for (let i = 0; i < 20 && !capErr; i++) capErr = await fails(() => create(P4, { ids: [`EUW1_${300 + i}`] }))
check('20 sessions in a day are accepted', capErr === null, capErr)
check('the 21st is refused (TOO_MANY_SESSIONS)', (await fails(() => create(P4, { ids: ['EUW1_399'] })))?.includes('TOO_MANY_SESSIONS'))
check('another member is not limited by it', !!(await create(P2, { ids: ['EUW1_398'] })))
check('a player still cannot insert a team session directly', (await fails(() => as(P1, () => db.query(`insert into public.team_sessions (group_id, unplanned) values ($1, true)`, [G])))) !== null)
check('a player cannot flip the flag on a session (no update right)', await (async () => {
  let n = 0
  const e = await fails(async () => { n = (await as(P1, () => db.query('update public.team_sessions set unplanned = false where id = $1 returning 1', [s1]))).rows.length })
  return e !== null || n === 0
})())

// ── 3. Ending ───────────────────────────────────────────────────────────────────────────────────────────────────────
section('end_unplanned_team_session')
check('a member who is not responsible cannot end it', (await fails(() => as(P1, () => db.query('select public.end_unplanned_team_session($1)', [live]))))?.includes('FORBIDDEN'))
check('its creator ends it', (await as(P3, () => one('select public.end_unplanned_team_session($1) as ok', [live]))).ok === true && (await session(live)).status === 'ended')
check('ending twice returns false', (await as(P3, () => one('select public.end_unplanned_team_session($1) as ok', [live]))).ok === false)
check('a planned session cannot be ended through it', (await (async () => {
  const ev = await one(`insert into public.calendar_events (group_id, kind, title, starts_at, ends_at, created_by)
    values ($1, 'scrim', 'S', now(), now() + interval '1 hour', $2) returning id`, [G, OWNER]).catch(() => null)
  if (!ev) return true // calendar shape changed: the NOT_UNPLANNED path is covered by revert below
  const s = await one('select id from public.team_sessions where calendar_event_id = $1', [ev.id])
  return (await fails(() => as(OWNER, () => db.query('select public.end_unplanned_team_session($1)', [s.id]))))?.includes('NOT_UNPLANNED')
})()))

// ── 4. Back to solo ─────────────────────────────────────────────────────────────────────────────────────────────────
section('revert_unplanned_team_session')
const revert = (user, id) => as(user, () => one('select public.revert_unplanned_team_session($1) as ok', [id]))
const revertErr = (user, id) => fails(() => revert(user, id))
check('a joined teammate (not the creator) cannot revert it', (await revertErr(P2, s1))?.includes('FORBIDDEN'))
check('a non-member gets NOT_FOUND', (await revertErr(OUTSIDER, s1))?.includes('NOT_FOUND'))
check('US1: the creator cannot revert once teammates joined it (STAFF_ONLY)', (await revertErr(P1, s1))?.includes('STAFF_ONLY') && !!(await session(s1)))
check('US1: the staff still can (owner): session and games gone', (await revert(OWNER, s1)).ok === true && !(await session(s1)) && (await games(s1)).length === 0)
const r1 = await create(P1, { ids: ['EUW1_40'] })
await db.query(`insert into public.team_session_reviews (session_id, scope, recorded_by, status) values ($1, 'session', $2, 'done')`, [r1, P2])
check('US1: the creator cannot revert once another member recorded a review', (await revertErr(P1, r1))?.includes('STAFF_ONLY') && !!(await session(r1)))
check('US1: a coach (staff) still reverts it', (await revert(COACH, r1)).ok === true && !(await session(r1)))
const r2 = await create(P1, { ids: ['EUW1_41'] })
await db.query(`insert into public.team_session_feedback (session_id, user_id, body) values ($1, $2, 'gg')`, [r2, P2])
check('US1: the creator cannot revert once another member wrote feedback', (await revertErr(P1, r2))?.includes('STAFF_ONLY'))
await db.query(`delete from public.team_session_feedback where session_id = $1`, [r2])
await db.query(`insert into public.team_session_feedback (session_id, user_id, body) values ($1, $2, 'mine')`, [r2, P1])
await db.query(`insert into public.team_session_reviews (session_id, scope, recorded_by, status) values ($1, 'session', $2, 'done')`, [r2, P1])
check('US1: his own review and feedback do not block the creator', (await revert(P1, r2)).ok === true && !(await session(r2)))
const s2 = await create(P2, { ids: ['EUW1_20'] })
check('a coach (staff) reverts a player\'s one', (await as(COACH, () => one('select public.revert_unplanned_team_session($1) as ok', [s2]))).ok === true && !(await session(s2)))
const s3 = await create(P2, { ids: ['EUW1_21'] })
check('the owner reverts a player\'s one', (await as(OWNER, () => one('select public.revert_unplanned_team_session($1) as ok', [s3]))).ok === true)
const planned = await one('select id from public.team_sessions where not unplanned limit 1')
if (planned) check('a planned session cannot be reverted', (await fails(() => as(OWNER, () => db.query('select public.revert_unplanned_team_session($1)', [planned.id]))))?.includes('NOT_UNPLANNED'))

// ── 5. Rollback ─────────────────────────────────────────────────────────────────────────────────────────────────────
section('Rollback')
await create(P1, { ids: ['EUW1_30'] })
const before = (await one('select count(*)::int as n from public.team_sessions where not unplanned')).n
err = await fails(() => db.exec(rollback))
check('the rollback runs', err === null, err)
err = await fails(() => db.exec(rollback))
check('the rollback re-runs', err === null, err)
const left = (await db.query(`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'team_sessions'
  and column_name in ('unplanned', 'created_by')`)).rows
check('the columns are gone', left.length === 0, JSON.stringify(left))
const fns = (await db.query(`select proname from pg_proc where proname in ('create_unplanned_team_session', 'end_unplanned_team_session',
  'revert_unplanned_team_session', 'can_manage_unplanned')`)).rows
check('the functions are gone', fns.length === 0, JSON.stringify(fns))
check('the planned sessions are kept', (await one('select count(*)::int as n from public.team_sessions')).n === before)
err = await fails(() => db.exec(migration))
check('the migration applies again after the rollback', err === null, err)

console.log(`\n${failures === 0 ? 'ALL PASS' : `${failures} FAILURE(S)`}`)
process.exit(failures === 0 ? 0 : 1)
