#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261211130000_group_pool_roles.sql (Champion Pool: the roles added by hand,
 * shared with the group): staff-only writes through set_group_pool_roles, members' reads, the key and lane checks, the
 * row cap, and the rollback. On a throw-away Postgres (PGlite 0.3.16, PostgreSQL 17) rebuilt from every migration of
 * supabase/migrations. Never connects to production.
 *
 * Usage: node scripts/test-group-pool-roles.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }
const M = '20261211130000_group_pool_roles.sql'
const migration = forPglite(readFileSync(join(migDir, M), 'utf-8'))
const rollback = readFileSync(join(repo, 'supabase/rollback/20261211130000_rollback.sql'), 'utf-8')

let failures = 0
const check = (label, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${detail}`}`); if (!ok) failures++ }
const section = (t) => console.log(`\n── ${t}`)

const db = await openPglite(pgliteDir)
// 20261211100000_group_invite_links.sql reads auth.users.email_confirmed_at, which the PGlite stub of auth.users lacks.
await db.exec('alter table auth.users add column if not exists email_confirmed_at timestamptz')
await replay(db, migrationFiles().filter((f) => f < M))
const one = async (sql, params) => (await db.query(sql, params)).rows[0]
async function fails(fn) { try { await fn(); return null } catch (e) { await db.exec('rollback').catch(() => {}); return e.message } }
async function as(user, fn) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user])
  await db.exec('set role authenticated')
  try { return await fn() } finally { await db.exec('reset role') }
}
async function asAnon(fn) { await db.exec('set role anon'); try { return await fn() } finally { await db.exec('reset role') } }
const code = async (fn) => { const e = await fails(fn); return e ? (e.match(/[A-Z_]{4,}/)?.[0] ?? e) : 'OK' }

section('Migration')
let err = await fails(() => db.exec(migration))
check(`${M} applies after every other migration`, err === null, err)
err = await fails(() => db.exec(migration))
check(`${M} re-runs`, err === null, err)

const u = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const OWNER = u(1), COACH = u(2), ANALYST = u(3), MANAGER = u(4), PLAYER = u(5), CAPTAIN = u(6), OUTSIDER = u(7), ASSIST = u(8)
const G = '1000000a-0000-0000-0000-00000000000b', G2 = '20000000-0000-0000-0000-000000000002'
for (const id of [OWNER, COACH, ANALYST, MANAGER, PLAYER, CAPTAIN, OUTSIDER, ASSIST]) await db.query('insert into auth.users (id) values ($1)', [id])
await db.query(`insert into public.groups (id, name, kind, created_by) values ($1, 'G', 'team', $2), ($3, 'G2', 'team', $4)`, [G, OWNER, G2, OUTSIDER])
const member = (g, user, role, staff = []) => db.query(`insert into public.group_members (group_id, user_id, role, display_name, staff_roles) values ($1, $2, $3, $4, $5::text[])`, [g, user, role, 'M' + user.slice(-2), staff])
await member(G, OWNER, 'owner'); await member(G, COACH, 'coach'); await member(G, ANALYST, 'analyst'); await member(G, MANAGER, 'manager')
await member(G, PLAYER, 'player'); await member(G, CAPTAIN, 'player'); await member(G2, OUTSIDER, 'owner')
await db.query('update public.group_members set is_captain = true where group_id = $1 and user_id = $2', [G, CAPTAIN])
await member(G, ASSIST, 'player', ['coach']) // a player who is also an assistant coach (staff_roles)

const PK = 'puuid:' + 'a'.repeat(40)
const set = (user, key, lanes, group = G) => as(user, async () => (await one('select public.set_group_pool_roles($1, $2, $3::text[]) as r', [group, key, lanes])).r)
const rowOf = (key, group = G) => one('select lanes, updated_by from public.group_pool_roles where group_id = $1 and player_key = $2', [group, key])

section('writes: staff only')
for (const [name, user] of Object.entries({ owner: OWNER, coach: COACH, analyst: ANALYST, manager: MANAGER, 'a player with staff_roles coach': ASSIST })) {
  check(`${name} sets the roles`, (await code(() => set(user, PK, ['SUPPORT']))) === 'OK' && (await rowOf(PK))?.updated_by === user)
}
check('a player: NOT_STAFF', (await code(() => set(PLAYER, PK, ['TOP']))) === 'NOT_STAFF')
check('the captain (not staff): NOT_STAFF', (await code(() => set(CAPTAIN, PK, ['TOP']))) === 'NOT_STAFF')
check('a member of another group: NOT_A_MEMBER', (await code(() => set(OUTSIDER, PK, ['TOP']))) === 'NOT_A_MEMBER')
check('staff of G cannot write in G2: NOT_A_MEMBER', (await code(() => set(COACH, PK, ['TOP'], G2))) === 'NOT_A_MEMBER')
check('anon cannot write', (await fails(() => asAnon(() => db.query('select public.set_group_pool_roles($1, $2, $3::text[])', [G, PK, ['TOP']])))) !== null)
check('the refused writes changed nothing', JSON.stringify((await rowOf(PK))?.lanes) === JSON.stringify(['SUPPORT']))
for (const [label, sql] of Object.entries({
  insert: `insert into public.group_pool_roles (group_id, player_key, lanes) values ('${G}', 'riot:x#euw', array['TOP'])`,
  update: `update public.group_pool_roles set lanes = array['TOP']`,
  delete: 'delete from public.group_pool_roles',
})) check(`staff cannot ${label} the table directly (only the function)`, (await fails(() => as(OWNER, () => db.query(sql)))) !== null)

section('values')
check('lanes are kept once, in lane order', JSON.stringify(await set(COACH, PK, ['SUPPORT', 'TOP', 'SUPPORT'])) === JSON.stringify(['TOP', 'SUPPORT']))
check('an unknown lane: BAD_LANES', (await code(() => set(COACH, PK, ['SUPP']))) === 'BAD_LANES')
check('six lanes: BAD_LANES', (await code(() => set(COACH, PK, ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT', 'TOP']))) === 'BAD_LANES')
check('a key that is neither a puuid nor a Riot ID: BAD_PLAYER', (await code(() => set(COACH, 'Vexa', ['TOP']))) === 'BAD_PLAYER')
check('a too short puuid: BAD_PLAYER', (await code(() => set(COACH, 'puuid:abc', ['TOP']))) === 'BAD_PLAYER')
check('a Riot ID key: accepted', (await code(() => set(COACH, 'riot:asc vexa#euw', ['ADC']))) === 'OK')
check('an empty list deletes the row', JSON.stringify(await set(COACH, 'riot:asc vexa#euw', [])) === '[]' && !(await rowOf('riot:asc vexa#euw')))
check('null deletes too', (await code(() => set(COACH, PK, null))) === 'OK' && !(await rowOf(PK)))

section('reads: the group\'s members')
await set(COACH, PK, ['SUPPORT'])
const reads = async (user) => (await as(user, () => db.query('select lanes from public.group_pool_roles where group_id = $1', [G]))).rows.length
for (const [name, user] of Object.entries({ owner: OWNER, coach: COACH, manager: MANAGER, player: PLAYER })) check(`${name} reads`, (await reads(user)) === 1)
check('a member of another group does not read', (await reads(OUTSIDER)) === 0)
check('anon reads nothing', (await fails(() => asAnon(() => db.query('select 1 from public.group_pool_roles')))) !== null)

section('cap: 300 rows per group')
await db.query(`insert into public.group_pool_roles (group_id, player_key, lanes) select $1, 'riot:p' || n || '#euw', array['TOP'] from generate_series(1, 299) n`, [G])
check('the 300th row (counting the existing one): GROUP_FULL', (await code(() => set(COACH, 'riot:last#euw', ['TOP']))) === 'GROUP_FULL')
check('updating an existing row still works when full', (await code(() => set(COACH, PK, ['TOP', 'SUPPORT']))) === 'OK')
await db.query(`delete from public.group_pool_roles where player_key like 'riot:p%'`)
check('room again', (await code(() => set(COACH, 'riot:last#euw', ['TOP']))) === 'OK')

section('the group goes')
await db.query('delete from public.groups where id = $1', [G2])
check('deleting a group deletes its rows (cascade)', true)

section('Rollback')
err = await fails(() => db.exec(rollback))
check('rollback passes', err === null, err)
err = await fails(() => db.exec(rollback))
check('rollback re-runs', err === null, err)
const left = await one(`select to_regclass('public.group_pool_roles') as t, (select count(*)::int from pg_proc where proname = 'set_group_pool_roles') as f`)
check('nothing is left', left.t === null && left.f === 0, JSON.stringify(left))
err = await fails(() => db.exec(migration))
check('the migration re-applies after its rollback', err === null, err)

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed')
process.exit(failures ? 1 : 0)
