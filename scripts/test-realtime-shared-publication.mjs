#!/usr/bin/env node
/**
 * Check of supabase/migrations/20261129120000_realtime_shared_team_data.sql (Realtime for the team data other members
 * change, 29/11/2026) and its rollback, on a throw-away Postgres (PGlite 0.3.16, PostgreSQL 17) rebuilt from every
 * migration of the repository. Never on the project's database.
 *
 * Realtime itself does not run here. What it relies on is checked instead (it runs the subscriber's SELECT policies
 * for every INSERT and UPDATE it pushes):
 * - the 39 tables are published, the six core ones stay, sync_records / team_pool_entries / wellbeing_checkins /
 *   group_members do not (Cyber M1: a DELETE event sends the key, user_id included, to any subscriber) ;
 * - anon has no SELECT on the seven tables whose key holds a user_id, and gets it back on six with the rollback ;
 * - the Lobby still reloads at a join, a leave or a role change: groups.members_changed_at moves, once per
 *   transaction, and only the group's members read it (so only they get the groups UPDATE) ;
 * - every published table has RLS on and a SELECT policy ;
 * - two teams, G1 (owner A, player B) and G2 (owner C): for the Lobby, roster, Planning, team session content and
 *   coaching tables, B sees G1's rows and never G2's, C sees G2's only, an outsider (D) sees nothing, anon nothing ;
 * - the migration refuses a table with RLS off ; it and its rollback apply twice.
 *
 * Usage: node scripts/test-realtime-shared-publication.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const NAME = '20261129120000_realtime_shared_team_data.sql'
const migration = readFileSync(join(migDir, NAME), 'utf-8')
const rollback = readFileSync(join(repo, 'supabase/rollback/20261129120000_rollback.sql'), 'utf-8')
const arrayOf = (sql) => [...sql.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).filter((t) => t !== 'supabase_realtime' && t !== 'public')
const SHARED = [...new Set(arrayOf(migration.slice(migration.indexOf('foreach'), migration.indexOf('loop'))))].sort()
// 11/12: « announcements » left the core tables (dropped by 20261211160000_drop_announcements.sql, replayed here).
const CORE = ['calendar_event_responses', 'calendar_events', 'notifications', 'team_session_reviews', 'team_sessions']

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${detail}`}`)
  if (!ok) failures++
}

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f !== NAME))
const published = async () => (await db.query(`select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by 1`)).rows.map((r) => r.tablename)
// Counter-audit (10/12): the replay runs every other migration, later ones too, and some of them publish their own
// tables (calendar_event_guest_attendees, team_session_guest_attendance, calendar_event_requests…). The five core tables still alive
// must be there; what else is published before is kept as « before » and must stay, the shared tables added to it.
const before = await published()
check('the five core tables still alive are published before (20261120130207), with the later migrations\' own tables',
  CORE.every((t) => before.includes(t)), JSON.stringify(before))

check('the migration lists 39 tables', SHARED.length === 39, String(SHARED.length))
await db.exec(migration)
await db.exec(migration)
check('the migration applies twice', true)
const after = await published()
check('the tables published before + the shared tables, nothing else', JSON.stringify(after) === JSON.stringify([...new Set([...before, ...SHARED])].sort()), JSON.stringify(after))
for (const t of ['sync_records', 'team_pool_entries', 'wellbeing_checkins', 'group_members']) check(`${t} is not published`, !after.includes(t))

const USER_KEYED = ['calendar_event_attendees', 'calendar_event_responses', 'group_members', 'scrim_availability', 'team_session_attendance', 'team_session_feedback', 'team_session_player_objectives']
const anonSelect = async () => (await db.query(`select table_name from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public' and privilege_type = 'SELECT' and table_name = any($1) order by 1`, [USER_KEYED])).rows.map((r) => r.table_name)
check('anon has no SELECT on the seven user-keyed tables', (await anonSelect()).length === 0, JSON.stringify(await anonSelect()))

const meta = (await db.query(`
  select c.relname, c.relrowsecurity rls,
    exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname and p.cmd in ('SELECT', 'ALL')) has_select
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname = any($1)`, [after])).rows
check('every published table has RLS on', meta.length === after.length && meta.every((r) => r.rls), JSON.stringify(meta.filter((r) => !r.rls)))
check('every published table has a SELECT policy', meta.every((r) => r.has_select), JSON.stringify(meta.filter((r) => !r.has_select).map((r) => r.relname)))

// ── Two teams. What each subscriber may receive is what its SELECT policies show it. ──
const u = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const A = u(1), B = u(2), C = u(3), D = u(4)
const G1 = '10000000-0000-0000-0000-000000000001', G2 = '10000000-0000-0000-0000-000000000002'
for (const id of [A, B, C, D]) await db.query('insert into auth.users (id) values ($1)', [id])
await db.query(`insert into public.groups (id, name, kind, created_by) values ($1, 'G1', 'team', $3), ($2, 'G2', 'team', $4)`, [G1, G2, A, C])
await db.query(`insert into public.group_members (group_id, user_id, role, display_name) values ($1, $2, 'owner', 'A'), ($1, $3, 'player', 'B'), ($4, $5, 'owner', 'C')`, [G1, A, B, G2, C])
const one = async (sql, params) => (await db.query(sql, params)).rows[0]
const seeded = []
/** Inserts one row per group with the same statement; a table whose insert fails is reported, not silently skipped. */
async function seed(table, sqlFor) {
  try {
    for (const [gid, owner] of [[G1, A], [G2, C]]) await db.query(...sqlFor(gid, owner))
    seeded.push(table)
  } catch (e) { check(`seed ${table}`, false, e.message) }
}
const ev = {}
for (const [gid, owner] of [[G1, A], [G2, C]]) {
  ev[gid] = (await one(`insert into public.calendar_events (group_id, kind, title, starts_at, ends_at, created_by) values ($1, 'scrim', 'x', now() + interval '1 day', now() + interval '1 day 2 hours', $2) returning id`, [gid, owner])).id
}
const sessionOf = async (gid) => (await one('select id from public.team_sessions where calendar_event_id = $1', [ev[gid]]))?.id
  ?? (await one('insert into public.team_sessions (group_id, calendar_event_id) values ($1, $2) returning id', [gid, ev[gid]])).id
const ts = { [G1]: await sessionOf(G1), [G2]: await sessionOf(G2) }

await seed('team_rosters', (g, o) => [`insert into public.team_rosters (group_id, display_name, role, created_by) values ($1, 'p', 'MID', $2)`, [g, o]])
await seed('team_scouting', (g, o) => [`insert into public.team_scouting (group_id, name, created_by) values ($1, 'opp', $2)`, [g, o]])
await seed('team_drafts', (g, o) => [`insert into public.team_drafts (group_id, name, created_by) values ($1, 'd', $2)`, [g, o]])
await seed('scrims', (g, o) => [`insert into public.scrims (group_id, title, scheduled_at, created_by) values ($1, 'opp', now() + interval '2 days', $2)`, [g, o]])
await seed('tasks', (g, o) => [`insert into public.tasks (group_id, title, created_by) values ($1, 't', $2)`, [g, o]])
await seed('availability_exceptions', (g, o) => [`insert into public.availability_exceptions (group_id, user_id, date, available) values ($1, $2, current_date + 3, false)`, [g, o]])
await seed('team_session_games', (g) => [`insert into public.team_session_games (session_id, match_id) values ($1, $2)`, [ts[g], 'EUW1_' + ts[g].slice(0, 8)]])
await seed('team_session_attendance', (g, o) => [`insert into public.team_session_attendance (session_id, user_id, present) values ($1, $2, true)`, [ts[g], o]])
await seed('vod_review_sessions', (g, o) => [`insert into public.vod_review_sessions (group_id, title, vod_url, created_by) values ($1, 'v', 'https://youtu.be/x', $2)`, [g, o]])
await seed('team_discussion_comments', (g, o) => [`insert into public.team_discussion_comments (group_id, subject_type, subject_id, author_id, body) values ($1, 'scrim', $1, $2, 'hi')`, [g, o]])

async function visible(user, table) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, false)`, [user])
  await db.exec('set role authenticated')
  try { return (await db.query(`select * from public.${table}`)).rows } finally { await db.exec('reset role') }
}
const groupOfRow = (table, row) => (table === 'groups' ? row.id : row.group_id ?? (row.session_id === ts[G1] ? G1 : row.session_id === ts[G2] ? G2 : null))
for (const table of ['groups', 'group_members', ...seeded]) {
  const ofB = (await visible(B, table)).map((r) => groupOfRow(table, r))
  const ofC = (await visible(C, table)).map((r) => groupOfRow(table, r))
  const ofD = await visible(D, table)
  check(`${table}: a G1 player sees G1 rows only, G2 owner G2 only, an outsider nothing`,
    ofB.length > 0 && ofB.every((g) => g === G1) && ofC.length > 0 && ofC.every((g) => g === G2) && ofD.length === 0,
    JSON.stringify({ ofB, ofC, outsider: ofD.length }))
}
// The Lobby signal: a join, a leave and a role change move groups.members_changed_at; only members read it.
// Seed writes run as the database itself: the visibility checks above leave the last user's JWT claim set, and the
// role trigger (private.group_members_sync_roles) refuses a role change from a signed-in non-owner (FORBIDDEN).
const asSystem = () => db.query("select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '', false)")
await asSystem()
const stamp = async (gid) => (await one('select members_changed_at::text t from public.groups where id = $1', [gid])).t
const stampAs = async (user, gid) => (await visible(user, 'groups')).find((r) => r.id === gid)?.members_changed_at ?? null
const g2Before = await stamp(G2)
check('a member added at seed time stamps the group', !!(await stamp(G1)))
await db.exec("update public.groups set members_changed_at = '2000-01-01'")
await db.query(`insert into public.group_members (group_id, user_id, role, display_name) values ($1, $2, 'player', 'D')`, [G1, D])
const afterJoin = await stamp(G1)
check('a join stamps the group, B and the newcomer read it, C does not', afterJoin > '2000-01-02' && !!(await stampAs(B, G1)) && !!(await stampAs(D, G1)) && (await stampAs(C, G1)) === null, String(afterJoin))
check('another group is not stamped', (await stamp(G2)) === '2000-01-01 00:00:00+00', String(await stamp(G2)))
await db.exec("update public.groups set members_changed_at = '2000-01-01'")
await asSystem()
await db.query(`update public.group_members set role = 'coach' where group_id = $1 and user_id = $2`, [G1, D])
check('a role change stamps the group', (await stamp(G1)) > '2000-01-02')
await db.exec("update public.groups set members_changed_at = '2000-01-01'")
await db.query(`update public.group_members set role = role where group_id = $1 and user_id = $2`, [G1, D])
check('a write that changes nothing does not stamp it (no event)', (await stamp(G1)) === '2000-01-01 00:00:00+00')
await db.query(`delete from public.group_members where group_id = $1 and user_id = $2`, [G1, D])
check('a leave stamps the group, B reads it, the leaver no longer does', (await stamp(G1)) > '2000-01-02' && !!(await stampAs(B, G1)) && (await stampAs(D, G1)) === null)
await db.exec('begin')
await db.exec("update public.groups set members_changed_at = '2000-01-01'")
const updates = async () => (await one(`select coalesce(n_tup_upd, 0)::int n from pg_stat_xact_user_tables where relid = 'public.groups'::regclass`))?.n ?? 0
const upd0 = await updates()
await db.query(`insert into public.group_members (group_id, user_id, role, display_name) values ($1, $2, 'player', 'D'), ($1, $3, 'player', 'C')`, [G1, D, C])
await db.query(`update public.group_members set display_name = display_name || '!' where group_id = $1`, [G1])
const stampedOnce = { moved: (await one('select members_changed_at > $2 moved from public.groups where id = $1', [G1, '2000-01-02'])).moved, groupsUpdates: (await updates()) - upd0 }
await db.exec('rollback')
check('several member writes in one transaction stamp the group (one groups UPDATE)', stampedOnce.moved && stampedOnce.groupsUpdates === 1, JSON.stringify(stampedOnce))
await db.exec('begin')
await db.query('delete from public.groups where id = $1', [G2])
const goneG2 = (await one('select count(*)::int n from public.group_members where group_id = $1', [G2])).n
await db.exec('rollback')
check('deleting a group still cascades to its members', goneG2 === 0)
void g2Before
check('authenticated cannot call the trigger function', (await one(`select has_function_privilege('authenticated', 'private.groups_touch_members_changed()', 'execute') ok`)).ok === false)

await db.exec('set role anon')
let anonRows = 0
for (const table of ['groups', 'group_members', ...seeded]) {
  try { anonRows += (await db.query(`select count(*)::int n from public.${table}`)).rows[0].n } catch { /* no grant: nothing either */ }
}
await db.exec('reset role')
check('anon sees nothing in these tables', anonRows === 0, String(anonRows))

// The guard: a table without RLS is never published.
await db.exec('begin')
await db.exec(rollback)
await db.exec('alter table public.tasks disable row level security')
let refused = false
try { await db.exec(migration) } catch (e) { refused = /RLS off/.test(e.message) }
await db.exec('rollback')
check('the migration refuses a table with RLS off', refused)

await db.exec(rollback)
await db.exec(rollback)
// The rollback takes the shared tables out; the core ones and those later migrations publish stay.
const afterRollback = before.filter((t) => CORE.includes(t) || !SHARED.includes(t))
check('the rollback applies twice and leaves the tables published before, without the shared ones', JSON.stringify(await published()) === JSON.stringify(afterRollback), JSON.stringify(await published()))
check('the rollback gives anon back SELECT on six tables', JSON.stringify(await anonSelect()) === JSON.stringify(USER_KEYED.filter((t) => t !== 'team_session_player_objectives')), JSON.stringify(await anonSelect()))
check('the rollback removes the column and its triggers', !(await one(`select exists (select 1 from information_schema.columns where table_name = 'groups' and column_name = 'members_changed_at') e`)).e && !(await one(`select exists (select 1 from pg_trigger where tgname like 'group_members_touch%') e`)).e)
await db.exec(migration)
check('the migration applies again after the rollback', JSON.stringify(await published()) === JSON.stringify(after), JSON.stringify(await published()))

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed')
process.exit(failures ? 1 : 0)
