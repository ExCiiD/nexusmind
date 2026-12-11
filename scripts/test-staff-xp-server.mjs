#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261206180000_staff_xp_server.sql (XP du staff sur le serveur) and its
 * rollback, on a throw-away Postgres (PGlite 0.3.16, PostgreSQL 17) rebuilt from every migration of
 * supabase/migrations. Never connects to production.
 *
 * Usage: node scripts/test-staff-xp-server.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const M = '20261206180000_staff_xp_server.sql'
const migration = forPglite(readFileSync(join(migDir, M), 'utf-8'))
const rollback = readFileSync(join(repo, 'supabase/rollback/20261206180000_rollback.sql'), 'utf-8')

let failures = 0, passes = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${JSON.stringify(detail)}`}`)
  if (ok) passes++; else failures++
}
const section = (t) => console.log(`\n── ${t}`)

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f < M))
const one = async (sql, params) => (await db.query(sql, params)).rows[0]
async function as(user, fn) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? ''])
  await db.exec('set role authenticated')
  try { return await fn() } finally { await db.exec('reset role'); await db.query(`select set_config('request.jwt.claim.sub', '', false)`) }
}
/** As if inside a security-definer RPC called by `user` (owner rights, auth.uid() = user). */
async function viaRpc(user, fn) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user])
  try { return await fn() } finally { await db.query(`select set_config('request.jwt.claim.sub', '', false)`) }
}
async function fails(fn) { try { await fn(); return null } catch (e) { return e.message } }

const OWNER = '00000000-0000-0000-0000-000000000001'
const COACH = '00000000-0000-0000-0000-000000000002'
const PLAYER = '00000000-0000-0000-0000-000000000003'
const G = '1000000a-0000-0000-0000-00000000000c'
for (const u of [OWNER, COACH, PLAYER]) await db.query('insert into auth.users (id) values ($1)', [u])
await db.query(`insert into public.groups (id, name, kind, created_by) values ($1, 'G', 'team', $2)`, [G, OWNER])
await db.query(`insert into public.group_members (group_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'coach'), ($1, $4, 'player')`, [G, OWNER, COACH, PLAYER])

section('Migration')
check('applies', (await fails(() => db.exec(migration))) === null, await fails(() => db.exec(migration)))
check('re-applies (idempotent)', (await fails(() => db.exec(migration))) === null)
const ledger = async (u) => (await db.query(`select action, object_id, xp, revoked_at from public.staff_xp_ledger where user_id = $1 order by created_at, action`, [u])).rows
const total = async (u) => Number((await one(`select coalesce(sum(xp), 0) as s from public.staff_xp_ledger where user_id = $1 and revoked_at is null`, [u])).s)

section('Actions pay their author, once')
const task = await as(OWNER, () => one(`insert into public.tasks (group_id, title) values ($1, 'Vod') returning id`, [G]))
check('task created pays task_create 4', (await ledger(OWNER)).some((r) => r.action === 'task_create' && r.xp === 4))
await as(OWNER, () => db.query(`update public.tasks set status = 'done' where id = $1`, [task.id]))
await as(OWNER, () => db.query(`update public.tasks set status = 'open' where id = $1`, [task.id]))
await as(OWNER, () => db.query(`update public.tasks set status = 'done' where id = $1`, [task.id]))
check('task done pays once', (await ledger(OWNER)).filter((r) => r.action === 'task_done').length === 1)
const ev = await as(OWNER, () => one(`insert into public.calendar_events (group_id, kind, title, starts_at, ends_at) values ($1, 'meeting', 'Réunion', now() + interval '1 day', now() + interval '1 day 1 hour') returning id`, [G]))
check('event created pays event_create 8', (await ledger(OWNER)).some((r) => r.action === 'event_create' && r.object_id === ev.id && r.xp === 8))
await as(OWNER, () => db.query(`update public.calendar_events set title = 'Réunion 2' where id = $1`, [ev.id]))
await as(OWNER, () => db.query(`update public.calendar_events set title = 'Réunion 3' where id = $1`, [ev.id]))
check('event edited pays event_edit once', (await ledger(OWNER)).filter((r) => r.action === 'event_edit').length === 1)
// Revue UX 11/12: the announcements are gone (migration 20261211160000); the 24 h take-back is checked on an event.
check('the event pays the owner, not the coach', (await ledger(COACH)).length === 0)

section('A delete within 24 h takes the XP back, from the author')
const evBis = await as(OWNER, () => one(`insert into public.calendar_events (group_id, kind, title, starts_at, ends_at) values ($1, 'meeting', 'Réunion bis', now() + interval '2 days', now() + interval '2 days 1 hour') returning id`, [G]))
await as(OWNER, () => db.query(`delete from public.calendar_events where id = $1`, [evBis.id]))
const bisRow = (await ledger(OWNER)).find((r) => r.action === 'event_create' && r.object_id === evBis.id)
check('event_create taken back', bisRow?.revoked_at != null, bisRow)
await db.query(`update public.staff_xp_ledger set created_at = now() - interval '25 hours' where user_id = $1 and action = 'event_create' and object_id = $2`, [OWNER, ev.id])
await as(OWNER, () => db.query(`delete from public.calendar_events where id = $1`, [ev.id]))
check('older than 24 h: kept', (await ledger(OWNER)).find((r) => r.action === 'event_create' && r.object_id === ev.id)?.revoked_at == null)

section('Caps')
for (let i = 0; i < 12; i++) await as(COACH, () => db.query(`insert into public.tasks (group_id, title) values ($1, $2)`, [G, `t${i}`]))
check('task_create stops at 10 a day', (await ledger(COACH)).filter((r) => r.action === 'task_create').length === 10)
await db.query(`insert into public.staff_xp_ledger (user_id, action, object_id, xp) values ($1, 'scrim_prep', 'filler', 20)`, [PLAYER])
await db.query(`insert into public.staff_xp_ledger (user_id, action, object_id, xp) select $1, 'micro_correction', 'f' || g, 11 from generate_series(1, 25) g`, [PLAYER])
// PLAYER now has 20 + 275 = 295 today: the next action is cut to 5.
await db.query(`update public.group_members set role = 'coach' where group_id = $1 and user_id = $2`, [G, PLAYER])
await as(PLAYER, () => db.query(`insert into public.staff_notes (group_id, player_id, body) values ($1, $2, 'note')`, [G, OWNER]))
const note = (await ledger(PLAYER)).find((r) => r.action === 'staff_note')
check('global cap cuts the last award to fit 300', note?.xp === 5, note)
await as(PLAYER, () => db.query(`insert into public.staff_notes (group_id, player_id, body) values ($1, $2, 'note 2')`, [G, OWNER]))
check('then nothing more today', (await ledger(PLAYER)).filter((r) => r.action === 'staff_note').length === 1)

section('Nobody pays without acting')
check('a client cannot write the ledger', (await as(COACH, () => fails(() => db.query(`insert into public.staff_xp_ledger (user_id, action, object_id, xp) values ($1, 'group_create', 'x', 50)`, [COACH])))) !== null)
check('a client cannot call the pay function', (await as(COACH, () => fails(() => db.query(`select private.staff_xp_pay($1, 'group_create', 'x')`, [COACH])))) !== null)
check('a client cannot update its ledger', (await as(COACH, () => fails(async () => { const r = await db.query(`update public.staff_xp_ledger set xp = 50 where user_id = $1`, [COACH]); if (r.affectedRows) throw new Error('updated') }))) !== null
  || (await ledger(COACH)).every((r) => r.xp === 4))
const before = await total(OWNER)
await db.query(`insert into public.tasks (group_id, title, created_by) values ($1, 'cron', $2)`, [G, OWNER])
check('a write without a signed-in caller (cron, service) pays nothing', (await total(OWNER)) === before)
const refused = await as(PLAYER, () => fails(() => db.query(`insert into public.calendar_events (group_id, kind, title, starts_at, ends_at) values ($1, 'meeting', 'x', now() + interval '1 day', now() + interval '1 day 1 hour')`, ['20000000-0000-0000-0000-000000000000'])))
check('a refused action pays nothing', refused !== null && !(await ledger(PLAYER)).some((r) => r.action === 'event_create'))
check('members read only their own rows', (await as(COACH, () => db.query(`select distinct user_id from public.staff_xp_ledger`))).rows.every((r) => r.user_id === COACH))

section('my_xp, set_my_local_xp')
await as(COACH, () => db.query(`select public.set_my_local_xp(1234)`))
const mine = await as(COACH, () => one(`select * from public.my_xp()`))
check('my_xp = local + staff', mine.local_xp === 1234 && mine.staff_xp === 40 && mine.total_xp === 1274, mine)
check('local XP bounded', (await as(COACH, () => fails(() => db.query(`select public.set_my_local_xp(-1)`)))) !== null)
check('anon cannot read my_xp', (await fails(async () => { await db.exec('set role anon'); try { await db.query('select * from public.my_xp()') } finally { await db.exec('reset role') } })) !== null)

section('One-time import of the local ledger')
const rows = [
  { action: 'devplan_create', objectId: 'p1', createdAt: '2026-12-06T10:00:00+01:00' },
  { action: 'devplan_create', objectId: 'p2', createdAt: '2026-12-06T11:00:00+01:00' },
  { action: 'devplan_create', objectId: 'p3', createdAt: '2026-12-06T12:00:00+01:00' }, // over the cap of 2 a day
  { action: 'rofl_import', objectId: 'local-only', createdAt: '2026-12-06T12:00:00+01:00' }, // not a server action
  { action: 'task_create', objectId: 'old', createdAt: '2026-11-01T12:00:00+01:00' }, // before 06/12
  { action: 'task_create', objectId: 'future', createdAt: '2099-01-01T12:00:00+01:00' },
]
const got = await as(OWNER, () => one(`select public.import_local_staff_xp($1::jsonb) as n`, [JSON.stringify(rows)]))
check('import re-applies the scale and caps', got.n === 80, got)
check('imported rows are marked', (await ledger(OWNER)).filter((r) => r.object_id.startsWith('local:')).length === 2)
check('a second import is refused', (await as(OWNER, () => fails(() => db.query(`select public.import_local_staff_xp('[]'::jsonb)`)))) !== null)
const big = Array.from({ length: 200 }, (_, i) => ({ action: 'devplan_create', objectId: `b${i}`, createdAt: new Date(Date.UTC(2026, 11, 6) + i * 86400000 / 2).toISOString() })).filter((r) => r.createdAt < new Date().toISOString())
const gotBig = await as(COACH, () => one(`select public.import_local_staff_xp($1::jsonb) as n`, [JSON.stringify(big)]))
check('import is bounded (500 XP at most, Cyber SX4)', gotBig.n > 0 && gotBig.n <= 500, gotBig)

section('More actions')
const T = await viaRpc(OWNER, () => one(`insert into public.tournaments (group_id, name, kind, format, bracket_size, starts_on, ends_on, created_by) values ($1, 'Cup', 'oneshot', 'single_elim', 8, '2026-12-10', '2026-12-11', $2) returning id`, [G, OWNER]))
check('tournament created pays 30', (await ledger(OWNER)).some((r) => r.action === 'tournament_create' && r.xp === 30))
await viaRpc(OWNER, () => db.query(`update public.tournaments set finished_at = now(), status = 'finished' where id = $1`, [T.id]))
check('tournament finished pays 30', (await ledger(OWNER)).some((r) => r.action === 'tournament_finish'))
await viaRpc(OWNER, () => db.query(`update public.group_members set role = 'analyst' where group_id = $1 and user_id = $2`, [G, COACH]))
check('changing another member\'s role pays member_roles', (await ledger(OWNER)).some((r) => r.action === 'member_roles'))
const plays = await viaRpc(PLAYER, () => fails(() => db.query(`update public.group_members set also_plays = true, role = 'player' where group_id = $1 and user_id = $2`, [G, PLAYER])))
check('my own row pays nothing', !(await ledger(PLAYER)).some((r) => r.action === 'member_roles'), plays)
const triggers = Number((await one(`select count(*) as n from pg_trigger where tgname like 'staff_xp%' and not tgisinternal`)).n)
check('every staff_xp trigger is attached', triggers >= 75, triggers)

section('SX2: only in a group of at least 2 members (user, 06/12)')
const G3 = '1000000a-0000-0000-0000-00000000000e'
await viaRpc(OWNER, () => db.query(`insert into public.groups (id, name, kind, created_by) values ($1, 'Solo', 'team', $2)`, [G3, OWNER]))
await db.query(`insert into public.group_members (group_id, user_id, role) values ($1, $2, 'owner')`, [G3, OWNER])
const g3Before = (await ledger(OWNER)).length
const soloTask = await as(OWNER, () => one(`insert into public.tasks (group_id, title) values ($1, 'solo') returning id`, [G3]))
await as(OWNER, () => db.query(`update public.tasks set status = 'done' where id = $1`, [soloTask.id]))
check('a group of one pays nothing (no group_create, no task)', (await ledger(OWNER)).length === g3Before, (await ledger(OWNER)).slice(g3Before))
await db.query(`insert into public.group_members (group_id, user_id, role) values ($1, $2, 'coach')`, [G3, COACH])
check('the 2nd member pays the founder group_create', (await ledger(OWNER)).some((r) => r.action === 'group_create' && r.object_id === G3))
const pairTask = await as(OWNER, () => one(`insert into public.tasks (group_id, title) values ($1, 'pair') returning id`, [G3]))
check('with 2 members the action pays', (await ledger(OWNER)).some((r) => r.action === 'task_create' && r.object_id === pairTask.id))
await db.query(`delete from public.group_members where group_id = $1 and user_id = $2`, [G3, COACH])
const backToSolo = await as(OWNER, () => one(`insert into public.tasks (group_id, title) values ($1, 'alone again') returning id`, [G3]))
check('back to one member: nothing again', !(await ledger(OWNER)).some((r) => r.object_id === backToSolo.id))
const vs = await viaRpc(OWNER, () => one(`insert into public.vod_review_sessions (group_id, title, vod_url) values ($1, 'v', 'https://youtu.be/x') returning id`, [G3]))
const cand = await viaRpc(OWNER, () => one(`insert into public.trial_candidates (group_id, display_name, role) values ($1, 'c', 'MID') returning id`, [G3]))
const groupOf = async (t, row) => (await one('select private.staff_xp_group_of($1, $2::jsonb) as g', [t, JSON.stringify(row)])).g
check('rows without group_id find their group (VOD comment, trial evaluation)',
  (await groupOf('vod_review_comments', { session_id: vs.id })) === G3 && (await groupOf('trial_evaluations', { candidate_id: cand.id })) === G3)
check('an unknown group pays nothing', (await groupOf('vod_review_comments', { session_id: '20000000-0000-0000-0000-000000000000' })) === null)

section('Cyber SX3: a take-back reaches the earner, not the deleter')
const tt = await viaRpc(COACH, () => one(`insert into public.tournament_teams (tournament_id, group_id, name) values ($1, $2, 'Wolves') returning id`, [T.id, G]))
check('the coach was paid for the team', (await ledger(COACH)).some((r) => r.action === 'tournament_team' && r.object_id === tt.id))
await viaRpc(OWNER, () => db.query('delete from public.tournament_teams where id = $1', [tt.id]))
check('tournament team deleted by the owner: the coach loses it', (await ledger(COACH)).find((r) => r.action === 'tournament_team')?.revoked_at != null)
const sev = await viaRpc(OWNER, () => one(`insert into public.calendar_events (group_id, kind, title, starts_at, ends_at) values ($1, 'scrim', 'S', now(), now() + interval '1 hour') returning id`, [G]))
const ts = (await one('select id from public.team_sessions where calendar_event_id = $1', [sev.id]))
  ?? await viaRpc(OWNER, () => one(`insert into public.team_sessions (group_id, calendar_event_id) values ($1, $2) returning id`, [G, sev.id]))
await viaRpc(OWNER, () => db.query(`update public.team_sessions set status = 'live' where id = $1`, [ts.id]))
check('the owner was paid for starting the session', (await ledger(OWNER)).some((r) => r.action === 'team_session_start' && r.object_id === ts.id))
await viaRpc(COACH, () => db.query('delete from public.team_sessions where id = $1', [ts.id]))
check('session deleted by the coach: the owner loses it', (await ledger(OWNER)).find((r) => r.action === 'team_session_start' && r.object_id === ts.id)?.revoked_at != null)

section('Cyber SX1: a cascade takes nothing back and opens no subtransaction')
const G2 = '1000000a-0000-0000-0000-00000000000d'
await db.query(`insert into public.groups (id, name, kind, created_by) values ($1, 'G2', 'team', $2)`, [G2, OWNER])
await db.query(`insert into public.group_members (group_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'coach')`, [G2, OWNER, COACH])
await db.query(`delete from public.staff_xp_ledger where user_id = $1 and action = 'event_create'`, [OWNER])
const g2ev = await as(OWNER, () => one(`insert into public.calendar_events (group_id, kind, title, starts_at, ends_at) values ($1, 'meeting', 'M', now(), now() + interval '1 hour') returning id`, [G2]))
check('G2 event paid', (await ledger(OWNER)).some((r) => r.action === 'event_create' && r.object_id === g2ev.id))
const delGroup = await viaRpc(OWNER, () => fails(() => db.query('delete from public.groups where id = $1', [G2])))
check('deleting a group still works', delGroup === null, delGroup)
check('its cascade took nothing back', (await ledger(OWNER)).find((r) => r.action === 'event_create' && r.object_id === g2ev.id)?.revoked_at == null)
const src = (await one(`select string_agg(pg_get_functiondef(p.oid), E'\n') as d from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.proname in ('staff_xp_on_simple_delete', 'staff_xp_on_paid_delete')`)).d
check('delete-only trigger functions have no exception block', !/exceptions+when/i.test(src))

section('Rollback')
check('rollback applies', (await fails(() => db.exec(rollback))) === null, await fails(() => db.exec(rollback)))
check('rollback re-runs', (await fails(() => db.exec(rollback))) === null)
check('no staff_xp trigger left', Number((await one(`select count(*) as n from pg_trigger where tgname like 'staff_xp%'`)).n) === 0)
check('tables gone', (await one(`select to_regclass('public.staff_xp_ledger') as t`)).t === null)
const afterTask = await as(OWNER, () => fails(() => db.query(`insert into public.tasks (group_id, title) values ($1, 'after')`, [G])))
check('actions still work after rollback', afterTask === null, afterTask)
check('migration re-applies after rollback', (await fails(() => db.exec(migration))) === null, await fails(() => db.exec(migration)))

console.log(`\n${passes} passed, ${failures} failed`)
process.exit(failures ? 1 : 0)
