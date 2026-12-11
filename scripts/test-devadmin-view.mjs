#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261211100100_devadmin_view.sql (an app admin views any group as a coach,
 * an analyst, a player or a manager, read-only, every opening logged) and of its rollback, on a throw-away Postgres
 * (PGlite 0.3.16). Never connects to production. Reads are checked in read-only transactions (what PostgREST does
 * for GET), writes in read-write ones; the abuse cases: a non-admin, anon, writes through RLS and through definer
 * functions, the admin's own groups, an expired view, a demoted admin, another admin's log, other users unaffected.
 *
 * Usage: node scripts/test-devadmin-view.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const MIG_A = forPglite(readFileSync(join(migDir, '20261211100000_group_invite_links.sql'), 'utf-8'))
const MIG = forPglite(readFileSync(join(migDir, '20261211100100_devadmin_view.sql'), 'utf-8'))
const RB = readFileSync(join(repo, 'supabase/rollback/20261211100100_rollback.sql'), 'utf-8')

let failures = 0, passes = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${JSON.stringify(detail)}`}`)
  if (ok) passes++; else failures++
}
const section = (t) => console.log(`\n── ${t}`)

const db = await openPglite(pgliteDir)
await db.exec(`create function extensions.digest(t text, a text) returns bytea language sql immutable
  as $f$ select sha256(convert_to(t, 'UTF8')) $f$; grant usage on schema extensions to authenticated, service_role;`)
await replay(db, migrationFiles().filter((f) => f < '20261211'))
// Supabase's auth.users has email_confirmed_at (the PGlite stand-in does not): 20261211100000 puts a trigger on it.
await db.exec('alter table auth.users add column if not exists email_confirmed_at timestamptz')
await db.exec(MIG_A)

const one = async (sql, params) => (await db.query(sql, params)).rows[0]
/** One statement as `user`, in a transaction: read-only (a GET) or read-write (a POST / PATCH / DELETE). */
let AAL = 'aal2'
async function tx(mode, user, sql, params = []) {
  await db.exec(mode === 'ro' ? 'begin transaction read only' : 'begin')
  try {
    await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user ?? ''])
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: user, aal: AAL })])
    await db.exec(user ? 'set local role authenticated' : 'set local role anon')
    const r = (await db.query(sql, params)).rows
    await db.exec('commit')
    return r
  } catch (e) { await db.exec('rollback'); throw e }
}
const ro = (u, sql, p) => tx('ro', u, sql, p)
const rw = (u, sql, p) => tx('rw', u, sql, p)
async function fails(fn) { try { await fn(); return null } catch (e) { return e.message } }

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const ADMIN = id(1), ADMIN2 = id(2), OWNER = id(3), COACH = id(4), PLAYER = id(5), PLAYER2 = id(6), NOBODY = id(7)
for (const u of [ADMIN, ADMIN2, OWNER, COACH, PLAYER, PLAYER2, NOBODY]) await db.query('insert into auth.users (id) values ($1)', [u])
await db.query('insert into public.app_admins (user_id) values ($1), ($2)', [ADMIN, ADMIN2])
const G = (await one(`insert into public.groups (name, created_by) values ('Ascend Esport', $1) returning id`, [OWNER])).id
await db.query(`insert into public.group_members (group_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'coach'), ($1, $4, 'player'), ($1, $5, 'player')`, [G, OWNER, COACH, PLAYER, PLAYER2])
// The admin's own group (they are its owner).
const H = (await one(`insert into public.groups (name, created_by) values ('Mon groupe', $1) returning id`, [ADMIN])).id
await db.query(`insert into public.group_members (group_id, user_id, role) values ($1, $2, 'owner')`, [H, ADMIN])
// Content: an objective assigned to PLAYER (staff read), PLAYER's review (shared), both players' wellbeing (only PLAYER shares it).
await db.query(`insert into public.assigned_objectives (group_id, player_id, assigned_by, objective_ids) values ($1, $2, $3, '{wave}')`, [G, PLAYER, COACH])
// (The wellbeing consent trigger is skipped for this setup: the consent flow is not what is tested here.)
await db.exec('set session_replication_role = replica')
await db.query(`insert into public.group_sharing (group_id, user_id, share_reviews, share_stats, share_team, share_wellbeing) values ($1, $2, true, true, true, true), ($1, $3, false, false, false, false)`, [G, PLAYER, PLAYER2])
await db.exec('set session_replication_role = origin')
await db.query(`insert into public.sync_records (user_id, table_name, record_id, data, updated_at) values ($1, 'Review', 'r1', '{}', now()), ($2, 'Review', 'r2', '{}', now())`, [PLAYER, PLAYER2])
await db.query(`insert into public.wellbeing_checkins (user_id, energy, mood, sleep) values ($1, 3, 3, 3), ($2, 2, 2, 2)`, [PLAYER, PLAYER2])

const sees = async (u) => ({
  group: (await ro(u, 'select count(*)::int as n from public.groups where id = $1', [G]))[0].n,
  members: (await ro(u, 'select count(*)::int as n from public.group_members where group_id = $1', [G]))[0].n,
  objectives: (await ro(u, 'select count(*)::int as n from public.assigned_objectives where group_id = $1', [G]))[0].n,
  reviews: (await ro(u, `select count(*)::int as n from public.sync_records where table_name = 'Review' and user_id in ($1, $2)`, [PLAYER, PLAYER2]))[0].n,
  wellbeing: (await ro(u, 'select count(*)::int as n from public.wellbeing_checkins where user_id in ($1, $2)', [PLAYER, PLAYER2]))[0].n,
})

section('Before the migration')
check('the admin sees nothing of a group they are not in', JSON.stringify(await sees(ADMIN)) === JSON.stringify({ group: 0, members: 0, objectives: 0, reviews: 0, wellbeing: 0 }), await sees(ADMIN))
const coachBefore = await sees(COACH)

section('Migration')
await db.exec(MIG)
check('re-running it changes nothing', (await fails(() => db.exec(MIG))) === null)
const guarded = (await one(`select count(*)::int as n from pg_trigger where tgname = 'devadmin_guard'`)).n
check('the write guard is on the public tables and storage.objects', guarded > 50, guarded)
const unguarded = (await db.query(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relispartition
    and not exists (select 1 from pg_trigger t where t.tgrelid = c.oid and t.tgname = 'devadmin_guard')`)).rows.map((r) => r.relname)
check('DA4: every table of the public schema has the guard', unguarded.length === 0, unguarded)
check('storage.objects has it', (await one(`select count(*)::int as n from pg_trigger where tgrelid = 'storage.objects'::regclass and tgname = 'devadmin_guard'`)).n === 1)
check('a real coach sees the same as before', JSON.stringify(await sees(COACH)) === JSON.stringify(coachBefore), [coachBefore, await sees(COACH)])

section('Who may open a view')
check('a non-admin member cannot', /FORBIDDEN/.test(await fails(() => rw(COACH, `select public.devadmin_open($1, 'coach')`, [G])) ?? ''))
check('a user cannot list every group', /FORBIDDEN/.test(await fails(() => rw(NOBODY, 'select * from public.devadmin_groups()')) ?? ''))
check('anon cannot', /permission denied/.test(await fails(() => rw(null, `select public.devadmin_open($1, 'coach')`, [G])) ?? ''))
check('an unknown role is refused', /INVALID_ROLE/.test(await fails(() => rw(ADMIN, `select public.devadmin_open($1, 'owner')`, [G])) ?? ''))
check('authenticated cannot read the private tables', /permission denied/.test(await fails(() => rw(ADMIN, 'select * from private.devadmin_sessions')) ?? ''))
const groups = await ro(ADMIN, 'select * from public.devadmin_groups()')
check('the admin lists every group, with its member count', groups.length >= 2 && groups.find((g) => g.id === G)?.members === 4, groups)

section('DA2: a second factor is required')
AAL = 'aal1'
check('aal1: listing the groups is refused', /MFA_REQUIRED/.test(await fails(() => ro(ADMIN, 'select * from public.devadmin_groups()')) ?? ''))
check('aal1: opening is refused', /MFA_REQUIRED/.test(await fails(() => rw(ADMIN, `select public.devadmin_open($1, 'coach')`, [G])) ?? ''))
AAL = 'aal2'

section('Coach view: what a coach sees, read-only transactions only')
const opened = (await rw(ADMIN, `select public.devadmin_open($1, 'coach') as r`, [G]))[0].r
check('opened, 2 hours', opened.groupName === 'Ascend Esport' && opened.role === 'coach', opened)
const asCoach = await sees(ADMIN)
check('reads like the coach: group, members, objectives, the shared review', JSON.stringify(asCoach) === JSON.stringify({ group: 1, members: 4, objectives: 1, reviews: 1, wellbeing: 0 }), asCoach)
check('DA1: no wellbeing in the coach view, although the player shares it with the staff', asCoach.wellbeing === 0 && coachBefore.wellbeing === 1, [asCoach, coachBefore])
check('in a read-write transaction the admin is nobody in the group', (await rw(ADMIN, 'select count(*)::int as n from public.groups where id = $1', [G]))[0].n === 0)
check('devadmin_session tells the open view', (await ro(ADMIN, 'select public.devadmin_session() as s'))[0].s?.groupId === G)
AAL = 'aal1'
check('DA2: an open view reads nothing with an aal1 token', (await sees(ADMIN)).group === 0)
AAL = 'aal2'

section('Nothing written while the view is open')
const notesBefore = (await one('select count(*)::int as n from public.notifications')).n
check('insert through RLS: refused', /DEVADMIN_READ_ONLY|row-level security/.test(await fails(() => rw(ADMIN, `insert into public.assigned_objectives (group_id, player_id, assigned_by, objective_ids) values ($1, $2, $3, '{x}')`, [G, PLAYER, ADMIN])) ?? ''))
check('a write in a read-only transaction: refused by Postgres', /read-only/.test(await fails(() => ro(ADMIN, `update public.groups set name = 'x' where id = $1`, [G])) ?? ''))
check('a definer function that writes, in the admin\'s own group: refused', /DEVADMIN_READ_ONLY/.test(await fails(() => rw(ADMIN, `select public.create_group_invite($1)`, [H])) ?? ''))
check('a direct update of the admin\'s own group: refused', /DEVADMIN_READ_ONLY/.test(await fails(() => rw(ADMIN, `update public.groups set name = 'x' where id = $1`, [H])) ?? ''))
check('a team link made by the admin while the view is open: refused', /DEVADMIN_READ_ONLY/.test(await fails(() => rw(ADMIN, `select public.admin_create_team_link('Essai')`)) ?? ''))
check('a definer write in the viewed group (staff right of a coach): refused', /FORBIDDEN|forbidden|DEVADMIN_READ_ONLY/.test(await fails(() => rw(ADMIN, `select public.create_group_invite($1)`, [G])) ?? ''))
check('no notification was created by the admin', (await one('select count(*)::int as n from public.notifications')).n === notesBefore)
check('other users write as usual meanwhile', (await fails(() => rw(COACH, `insert into public.assigned_objectives (group_id, player_id, assigned_by, objective_ids) values ($1, $2, $3, '{trading}')`, [G, PLAYER, COACH]))) === null)
check('the coach\'s objective is there (2 now)', (await one('select count(*)::int as n from public.assigned_objectives where group_id = $1', [G])).n === 2)

section('Other views')
await rw(ADMIN, `select public.devadmin_open($1, 'player')`, [G])
const asPlayer = await sees(ADMIN)
check('player view: the group and its members, none of the staff\'s reads', JSON.stringify(asPlayer) === JSON.stringify({ group: 1, members: 4, objectives: 0, reviews: 0, wellbeing: 0 }), asPlayer)
await rw(ADMIN, `select public.devadmin_open($1, 'manager')`, [G])
const asManager = await sees(ADMIN)
check('manager view: no reviews, no wellbeing', asManager.reviews === 0 && asManager.wellbeing === 0 && asManager.group === 1, asManager)
await rw(ADMIN, `select public.devadmin_open($1, 'analyst')`, [G])
check('analyst view: the shared review, no wellbeing (DA1)', (await sees(ADMIN)).reviews === 1 && (await sees(ADMIN)).wellbeing === 0)
check('one view at a time: the other group is not readable', (await ro(ADMIN, 'select count(*)::int as n from public.groups where id = $1', [H]))[0].n === 1
  && (await ro(ADMIN, 'select count(*)::int as n from public.group_members where group_id = $1', [G]))[0].n === 4)

section('The access log')
const log = await ro(ADMIN, 'select * from public.devadmin_access_log()')
check('4 openings logged, newest first, with the role', log.length === 4 && log[0].view_role === 'analyst' && log[3].view_role === 'coach', log)
check('another admin does not see them', (await ro(ADMIN2, 'select * from public.devadmin_access_log()')).length === 0)
check('a non-admin cannot read a log', /FORBIDDEN/.test(await fails(() => ro(COACH, 'select * from public.devadmin_access_log()')) ?? ''))

await db.query(`insert into private.devadmin_access_log (admin_id, group_id, group_name, view_role, opened_at) values ($1, $2, 'Ancien', 'coach', now() - interval '13 months')`, [ADMIN, G])
await rw(ADMIN, `select public.devadmin_open($1, 'analyst')`, [G])
check('the log keeps 12 months: an older opening is deleted at the next one', (await one(`select count(*)::int as n from private.devadmin_access_log where group_name = 'Ancien'`)).n === 0)

section('End of the view')
await db.query(`update private.devadmin_sessions set expires_at = now() - interval '1 second' where user_id = $1`, [ADMIN])
check('expired: nothing readable any more', (await sees(ADMIN)).group === 0)
check('expired: the admin writes their own group again', (await fails(() => rw(ADMIN, `update public.groups set name = 'Mon groupe 2' where id = $1`, [H]))) === null)
await rw(ADMIN, `select public.devadmin_open($1, 'coach')`, [G])
await db.query('delete from public.app_admins where user_id = $1', [ADMIN])
check('an admin removed from app_admins reads nothing through an open view', (await sees(ADMIN)).group === 0)
await db.query('insert into public.app_admins (user_id) values ($1)', [ADMIN])
await rw(ADMIN, 'select public.devadmin_close()')
check('closed: nothing readable, writes allowed', (await sees(ADMIN)).group === 0 && (await fails(() => rw(ADMIN, `update public.groups set name = 'Mon groupe' where id = $1`, [H]))) === null)
check('closing with no view open is harmless (anyone)', (await fails(() => rw(NOBODY, 'select public.devadmin_close()'))) === null)

section('Definer functions pin search_path')
const fns = (await db.query(`select p.proname, p.proconfig from pg_proc p where p.prosecdef and p.proname in ('devadmin_view','group_role','has_group_role',
  'coach_level_of','can_read_player_table','devadmin_guard','devadmin_guard_all','devadmin_groups','devadmin_open','devadmin_close',
  'devadmin_session','devadmin_access_log')`)).rows
check('12 definer functions, each with search_path=""', fns.length === 12 && fns.every((f) => (f.proconfig ?? []).includes('search_path=""')), fns.map((f) => f.proname))

section('Rollback')
await rw(ADMIN, `select public.devadmin_open($1, 'coach')`, [G])
await db.exec(RB)
check('no guard left on the public tables', (await one(`select count(*)::int as n from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace where t.tgname = 'devadmin_guard' and n.nspname = 'public'`)).n === 0)
check('DA3: the trigger on storage.objects stays (never dropped: no ownership)', (await one(`select count(*)::int as n from pg_trigger where tgrelid = 'storage.objects'::regclass and tgname = 'devadmin_guard'`)).n === 1)
// DA3: after the rollback, storage writes all go through, with the admin's token too. Run as the table's owner with the
// token set (the stand-in storage.objects grants nothing to authenticated): what is tested is the trigger itself.
const withToken = async (user, sql) => {
  await db.exec('begin')
  try {
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [user])
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: user, aal: 'aal2' })])
    const r = (await db.query(sql)).rows.length
    await db.exec('commit')
    return r
  } catch (e) { await db.exec('rollback'); throw e }
}
await db.exec("insert into storage.buckets (id, name) values ('dg-test', 'dg-test') on conflict do nothing")
{
  const ins = await withToken(ADMIN, "insert into storage.objects (bucket_id, name) values ('dg-test', 'a/one.png') returning name")
  const upd = await withToken(ADMIN, "update storage.objects set name = 'a/two.png' where name = 'a/one.png' returning name")
  const del = await withToken(ADMIN, "delete from storage.objects where name = 'a/two.png' returning name")
  check('DA3: after the rollback, storage inserts, updates and deletes go through (no-op guard, nothing cancelled)', ins === 1 && upd === 1 && del === 1, { ins, upd, del })
}
// DA3: a re-run after the rollback finds the trigger there, does not drop it, and the guard is active again.
await db.exec(MIG)
check('re-run after the rollback: one trigger on storage.objects, guard active again', (await one("select count(*)::int as n from pg_trigger where tgrelid = 'storage.objects'::regclass and tgname = 'devadmin_guard'")).n === 1
  && (await one("select count(*)::int as n from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace where t.tgname = 'devadmin_guard' and n.nspname = 'public'")).n > 50)
await rw(ADMIN, "select public.devadmin_open($1, 'coach')", [G])
{
  const e = await fails(() => withToken(ADMIN, "insert into storage.objects (bucket_id, name) values ('dg-test', 'c/five.png')"))
  check('… and refuses the admin\'s storage write while a view is open', /DEVADMIN_READ_ONLY/.test(e ?? ''), e)
  const other = await withToken(COACH, "insert into storage.objects (bucket_id, name) values ('dg-test', 'c/six.png') returning name")
  check('… while other users\' storage writes go through', other === 1)
}
await db.exec(RB)
check('the admin sees nothing of the group again', (await sees(ADMIN)).group === 0)
check('a real coach still sees the same', JSON.stringify(await sees(COACH)) === JSON.stringify({ ...coachBefore, objectives: 2 }), await sees(COACH))
check('the view\'s objects are gone', (await one(`select to_regclass('private.devadmin_sessions') as t, to_regprocedure('public.devadmin_open(uuid,text)') as f`)).t === null)
check('the rollback runs twice', (await fails(() => db.exec(RB))) === null)

console.log(`\n${passes} PASS, ${failures} FAIL`)
await db.close?.()
process.exit(failures ? 1 : 0)
