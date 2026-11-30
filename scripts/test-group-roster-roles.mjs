#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261130120000_group_roster_roles.sql (cumulative roster roles, one owner,
 * set_roster_roles, list_group_roster) and its rollback, on a throw-away Postgres (PGlite 0.3, PostgreSQL 17) rebuilt
 * from every migration of supabase/migrations. The data is seeded BEFORE the migration, to check that nothing is lost.
 * Never connects to production.
 *
 * Usage: node scripts/test-group-roster-roles.mjs <folder where @electric-sql/pglite is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const MIGRATION = '20261130120000_group_roster_roles.sql'
const migration = readFileSync(join(migDir, MIGRATION), 'utf-8')
const rollback = readFileSync(join(repo, 'supabase/rollback/20261130120000_rollback.sql'), 'utf-8')

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${detail}`}`)
  if (!ok) failures++
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f < MIGRATION))

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const U = {
  owner: id(1), coach: id(2), manager: id(3), analyst: id(4), starter: id(5), bench: id(6), trialist: id(7),
  playerCoach: id(8), outsider: id(9), subAnalyst: id(10),
}
const G = '10000000-0000-0000-0000-000000000001'
const G2 = '10000000-0000-0000-0000-000000000002'

await db.query(`insert into auth.users (id) select unnest($1::uuid[])`, [Object.values(U)])
await db.query(`insert into public.groups (id, name, created_by) values ($1, 'Team', $2), ($3, 'Other', $4)`, [G, U.owner, G2, U.outsider])
await db.query(`insert into public.group_members (group_id, user_id, role, display_name, staff_roles, lineup, also_plays) values
  ($1, $2, 'owner', 'Owner', '{}', null, true),
  ($1, $3, 'coach', 'Coach', '{analyst}', null, false),
  ($1, $4, 'manager', 'Manager', '{}', null, false),
  ($1, $5, 'analyst', 'Analyst', '{}', null, false),
  ($1, $6, 'player', 'Starter', '{}', 'starter', false),
  ($1, $7, 'player', 'Bench', '{}', null, false),
  ($1, $8, 'player', 'Trialist', '{}', null, false),
  ($1, $9, 'player', 'PlayerCoach', '{coach}', 'starter', false),
  ($1, $10, 'player', 'SubAnalyst', '{analyst}', 'sub', false),
  ($11, $12, 'owner', 'Out', '{}', null, false)`,
[G, U.owner, U.coach, U.manager, U.analyst, U.starter, U.bench, U.trialist, U.playerCoach, U.subAnalyst, G2, U.outsider])
// Guests: a sub, an invited tryout, one without any roster role.
const guest = async (name, lineup) => (await db.query(
  `insert into public.group_guest_players (group_id, display_name, game_name, tag_line, platform, lineup, created_by)
   values ($1, $2, $2, 'EUW', 'EUW1', $3, $4) returning id`, [G, name, lineup, U.owner])).rows[0].id
const gSub = await guest('GuestSub', 'sub')
const gTry = await guest('GuestTry', null)
const gNone = await guest('GuestNone', null)
await db.query(`insert into public.trial_candidates (group_id, display_name, role, status, guest_id, created_by) values ($1, 'GuestTry', 'MID', 'invited', $2, $3)`, [G, gTry, U.owner])
await db.query(`insert into public.trial_candidates (group_id, display_name, role, status, user_id, created_by) values ($1, 'Trialist', 'TOP', 'trialing', $2, $3)`, [G, U.trialist, U.owner])
await db.query(`insert into public.trial_candidates (group_id, display_name, role, status, guest_id, created_by) values ($1, 'GuestNone', 'ADC', 'rejected', $2, $3)`, [G, gNone, U.owner])

const rightsOf = async (uid) => (await db.query(
  `select private.can_manage_roster($1, $2) as m, private.can_read_trials($1, $2) as t, private.is_group_staff($1, $2) as s,
          private.has_group_role($1, array['player'], $2) as p from (select 1) x`, [G, uid])).rows[0]
const before = {}
for (const [k, uid] of Object.entries(U)) if (k !== 'outsider') before[k] = await rightsOf(uid)

let err = null
try { await db.exec(migration) } catch (e) { err = e.message }
check('migration applies', err === null, err)
err = null
try { await db.exec(migration) } catch (e) { err = e.message }
check('migration is re-runnable', err === null, err)

async function as(user, sql, params = []) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user])
  await db.exec('set role authenticated')
  try { const r = await db.query(sql, params); return { rows: r.rows, error: null } } catch (e) { return { rows: [], error: e.message } } finally {
    await db.exec('reset role')
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`)
  }
}
const member = async (uid) => (await db.query('select role, staff_roles, lineup, also_plays, roles from public.group_members where group_id = $1 and user_id = $2', [G, uid])).rows[0]
const guestRoles = async (gid) => (await db.query('select roles, lineup from public.group_guest_players where id = $1', [gid])).rows[0]

// ── Data migration ────────────────────────────────────────────────────────────────────────────────────────────────
check('owner who plays → owner + sub', same((await member(U.owner)).roles, ['owner', 'sub']))
check('coach seat with analyst → coach + analyst', same((await member(U.coach)).roles, ['coach', 'analyst']))
check('manager → manager', same((await member(U.manager)).roles, ['manager']))
check('analyst → analyst', same((await member(U.analyst)).roles, ['analyst']))
check('lineup starter → starter', same((await member(U.starter)).roles, ['starter']))
check('a player with no place → sub (stays in the roster)', same((await member(U.bench)).roles, ['sub']))
check('open trial → tryout', same((await member(U.trialist)).roles, ['tryout']))
check('player-coach starter → coach + starter', same((await member(U.playerCoach)).roles, ['coach', 'starter']))
check('player-analyst sub → analyst + sub', same((await member(U.subAnalyst)).roles, ['analyst', 'sub']))
check('guest sub → sub', same((await guestRoles(gSub)).roles, ['sub']))
check('guest with an open trial → tryout', same((await guestRoles(gTry)).roles, ['tryout']))
check('guest with a decided trial only → no role (hidden)', same((await guestRoles(gNone)).roles, []))
check('the older columns are unchanged for everyone but the benched player',
  (await member(U.playerCoach)).role === 'player' && same((await member(U.playerCoach)).staff_roles, ['coach'])
  && (await member(U.coach)).role === 'coach' && same((await member(U.coach)).staff_roles, ['analyst'])
  && (await member(U.owner)).also_plays === true && (await member(U.bench)).lineup === 'sub')
let rightsSame = true
for (const [k, uid] of Object.entries(U)) if (k !== 'outsider' && !same(before[k], await rightsOf(uid))) { rightsSame = false; console.log('   rights changed for', k) }
check('every rights check gives the same answer as before', rightsSame)

// ── list_group_roster ───────────────────────────────────────────────────────────────────────────────────────────
const roster = async (uid) => (await as(uid, 'select kind, user_id, guest_id, roles, trial_id from public.list_group_roster($1)', [G]))
const r1 = await roster(U.bench)
check('a player reads the roster: 9 members + 2 guests with a roster role', r1.rows.length === 11, r1.error ?? String(r1.rows.length))
check('the guest without a roster role is not listed', !r1.rows.some((r) => r.guest_id === gNone))
check('a player does not get the trial ids', r1.rows.every((r) => r.trial_id === null))
check('a manager gets them', (await roster(U.manager)).rows.some((r) => r.trial_id !== null))
check('an outsider reads nothing', (await roster(U.outsider)).rows.length === 0)
check('every listed member has a role', r1.rows.filter((r) => r.kind === 'member').every((r) => r.roles.length > 0))

// ── set_roster_roles ────────────────────────────────────────────────────────────────────────────────────────────
const set = (caller, target, roles) => as(caller, 'select public.set_roster_roles($1, $2, $3, $4::text[]) as roles',
  [G, target.user ?? null, target.guest ?? null, roles])
let res = await set(U.coach, { user: U.bench }, ['starter', 'tryout'])
check('a coach makes a sub starter + tryout', !res.error && same((await member(U.bench)).roles, ['starter', 'tryout']) && (await member(U.bench)).lineup === 'starter', res.error)
res = await set(U.manager, { guest: gNone }, ['sub'])
check('a manager gives a guest a roster role (it shows again)', !res.error && same((await guestRoles(gNone)).roles, ['sub']) && (await guestRoles(gNone)).lineup === 'sub', res.error)
check('a coach cannot give a staff role (owner only, #39)', /FORBIDDEN/.test((await set(U.coach, { user: U.bench }, ['starter', 'analyst'])).error ?? ''))
res = await set(U.owner, { user: U.bench }, ['starter', 'analyst'])
check('the owner makes a starter + analyst (cumulative)', !res.error && same((await member(U.bench)).roles, ['analyst', 'starter']), res.error)
check('… seat player, analyst as extra staff role', (await member(U.bench)).role === 'player' && same((await member(U.bench)).staff_roles, ['analyst']))
check('… who now reads the trials', (await rightsOf(U.bench)).t === true)
check('… and is told', (await db.query(`select count(*)::int as n from public.notifications where user_id = $1 and type = 'staff_roles_changed'`, [U.bench])).rows[0].n === 1)
res = await set(U.owner, { user: U.coach }, ['coach', 'sub'])
check('a coach put on the bench: seat player, still coach', !res.error && (await member(U.coach)).role === 'player' && same((await member(U.coach)).staff_roles, ['coach']) && (await rightsOf(U.coach)).m === true, res.error)
check('starter and sub together is INVALID', /INVALID/.test((await set(U.owner, { user: U.bench }, ['starter', 'sub'])).error ?? ''))
check('an unknown role is INVALID', /INVALID/.test((await set(U.owner, { user: U.bench }, ['captain'])).error ?? ''))
check('a member with no role is refused (NO_ROLE)', /NO_ROLE/.test((await set(U.owner, { user: U.starter }, [])).error ?? ''))
check('nobody gives owner (OWNER_FIXED)', /OWNER_FIXED/.test((await set(U.owner, { user: U.starter }, ['owner'])).error ?? ''))
check('nobody takes owner away, not even the owner', /OWNER_FIXED/.test((await set(U.owner, { user: U.owner }, ['sub'])).error ?? ''))
check('the owner takes no staff role', /INVALID/.test((await set(U.owner, { user: U.owner }, ['owner', 'coach'])).error ?? ''))
// ── Cyber B1: moving a staff member or the owner between "plays" and "does not play" is the owner's alone ─────────
const wellbeingSeat = async (uid) => { const m = await member(uid); return { role: m.role, also: m.also_plays } }
const coachBefore = await wellbeingSeat(U.coach)
check('B1: a coach + sub cannot drop their own sub (set_roster_roles)', /FORBIDDEN/.test((await set(U.coach, { user: U.coach }, ['coach'])).error ?? ''))
check('B1: … nor through set_member_lineup(null)', /FORBIDDEN/.test((await as(U.coach, `select public.set_member_lineup($1, $2, null)`, [G, U.coach])).error ?? ''))
check('B1: … nor can a manager do it for them', /FORBIDDEN/.test((await set(U.manager, { user: U.coach }, ['coach'])).error ?? ''))
check('B1: their seat stays player (no wellbeing read gained)', same(await wellbeingSeat(U.coach), coachBefore) && coachBefore.role === 'player')
check('B1: a coach cannot add sub to another staff member (taking their wellbeing read)', /FORBIDDEN/.test((await set(U.coach, { user: U.manager }, ['manager', 'sub'])).error ?? ''))
check('B1: … the manager keeps their seat', (await member(U.manager)).role === 'manager')
check('B1: a coach cannot take the owner out of play (also_plays)', /FORBIDDEN/.test((await set(U.coach, { user: U.owner }, ['owner'])).error ?? '') && (await member(U.owner)).also_plays === true)
check('B1: a coach can still move a staff member who plays from sub to starter (same seat)', !(await set(U.coach, { user: U.coach }, ['coach', 'starter'])).error && same((await member(U.coach)).roles, ['coach', 'starter']))
res = await set(U.owner, { user: U.owner }, ['owner', 'starter'])
check('the owner puts themself in the starters', !res.error && same((await member(U.owner)).roles, ['owner', 'starter']) && (await member(U.owner)).also_plays === true, res.error)
check('a guest takes no staff role', /INVALID/.test((await set(U.owner, { guest: gSub }, ['analyst'])).error ?? ''))
check('both a member and a guest is INVALID', /INVALID/.test((await set(U.owner, { user: U.bench, guest: gSub }, ['sub'])).error ?? ''))
check('a player cannot set roles', /FORBIDDEN/.test((await set(U.starter, { user: U.starter }, ['starter', 'coach'])).error ?? ''))
check('an analyst cannot set roles', /FORBIDDEN/.test((await set(U.analyst, { user: U.starter }, ['sub'])).error ?? ''))
check('an outsider cannot set roles', /FORBIDDEN/.test((await set(U.outsider, { user: U.starter }, ['sub'])).error ?? ''))
check('a member of another group is NOT_FOUND', /NOT_FOUND/.test((await set(U.owner, { user: U.outsider }, ['sub'])).error ?? ''))
check('nobody writes roles directly', (await as(U.owner, `update public.group_members set roles = '{coach}' where user_id = $1`, [U.starter])).error !== null
  || same((await member(U.starter)).roles, ['starter']))
check('a second owner is refused at commit (ONE_OWNER)', /ONE_OWNER/.test(await db.query(`update public.group_members set roles = '{owner}' where group_id = $1 and user_id = $2`, [G, U.manager]).then(() => '', (e) => e.message)))
check('… and nothing was changed', same((await member(U.manager)).roles, ['manager']))

// ── The older RPCs keep their meaning ────────────────────────────────────────────────────────────────────────────
res = await as(U.owner, `select public.set_my_also_plays($1, false)`, [G])
check('set_my_also_plays(false): the owner leaves the roster', !res.error && same((await member(U.owner)).roles, ['owner']), res.error)
res = await as(U.owner, `select public.set_my_also_plays($1, true)`, [G])
check('set_my_also_plays(true): the owner comes back as sub', !res.error && same((await member(U.owner)).roles, ['owner', 'sub']), res.error)
res = await as(U.coach, `select public.set_member_lineup($1, $2, 'sub')`, [G, U.starter])
check('set_member_lineup moves a starter to sub', !res.error && same((await member(U.starter)).roles, ['sub']), res.error)
check('set_member_lineup(null) on a pure player is refused (NO_ROLE)', /NO_ROLE/.test((await as(U.coach, `select public.set_member_lineup($1, $2, null)`, [G, U.starter])).error ?? ''))
check('B1: a coach cannot clear a player-coach place (set_member_lineup)', /FORBIDDEN/.test((await as(U.coach, `select public.set_member_lineup($1, $2, null)`, [G, U.playerCoach])).error ?? ''))
res = await as(U.owner, `select public.set_member_lineup($1, $2, null)`, [G, U.playerCoach])
check('the owner clears it: stays coach, stops playing', !res.error && same((await member(U.playerCoach)).roles, ['coach']) && (await member(U.playerCoach)).role === 'coach', res.error)
check('B1: a coach cannot add sub to another coach', /FORBIDDEN/.test((await set(U.coach, { user: U.playerCoach }, ['coach', 'sub'])).error ?? ''))
await db.query(`insert into public.trial_candidates (group_id, display_name, role, status, user_id, created_by) values ($1, 'Ana', 'MID', 'trialing', $2, $3)`, [G, U.analyst, U.owner])
check('B1: an open trial does not add tryout to a staff member by itself', same((await member(U.analyst)).roles, ['analyst']))
res = await as(U.owner, `select public.set_member_role($1, $2, 'analyst')`, [G, U.subAnalyst])
check('set_member_role(analyst) on a sub-analyst: analyst only', !res.error && same((await member(U.subAnalyst)).roles, ['analyst']), res.error)
res = await as(U.owner, `select public.set_member_staff_roles($1, $2, '{manager}')`, [G, U.starter])
check('set_member_staff_roles adds to the roles', !res.error && same((await member(U.starter)).roles, ['manager', 'sub']), res.error)
// A new member joins (insert with an older role and no roles): on the bench.
await db.query(`insert into auth.users (id) values ($1)`, [id(20)])
await db.query(`insert into public.group_members (group_id, user_id, role, display_name) values ($1, $2, 'player', 'New')`, [G, id(20)])
check('a member who joins as player lands as sub', same((await member(id(20))).roles, ['sub']))
// A new trial gives tryout, a guest added with a lineup gets it.
await db.query(`insert into public.trial_candidates (group_id, display_name, role, status, user_id, created_by) values ($1, 'New', 'TOP', 'invited', $2, $3)`, [G, id(20), U.owner])
check('an open trial file gives tryout to its member', same((await member(id(20))).roles, ['sub', 'tryout']))
res = await as(U.coach, `select public.update_group_guest($1, '{"lineup":"starter"}'::jsonb)`, [gTry])
check('update_group_guest lineup keeps the guest tryout', !res.error && same((await guestRoles(gTry)).roles, ['starter', 'tryout']), res.error)

// ── Account deletion: the owner hand-over still works (successor promoted before the owner's row goes) ───────────
err = await db.query('delete from auth.users where id = $1', [U.owner]).then(() => null, (e) => e.message)
check('deleting the owner account hands the group over', err === null, err)
const owners = (await db.query(`select user_id, roles from public.group_members where group_id = $1 and role = 'owner'`, [G])).rows
check('… to exactly one new owner, the coach first, with the owner role only', owners.length === 1 && owners[0].user_id === U.playerCoach && same(owners[0].roles, ['owner']), JSON.stringify(owners))

// ── Rollback ───────────────────────────────────────────────────────────────────────────────────────────────────
err = null
try { await db.exec(rollback) } catch (e) { err = e.message }
check('the rollback applies', err === null, err)
check('the roles columns are gone', (await db.query(`select count(*)::int as n from information_schema.columns where table_schema = 'public' and column_name = 'roles' and table_name in ('group_members', 'group_guest_players')`)).rows[0].n === 0)
check('the older columns keep their values', (await db.query('select lineup from public.group_members where user_id = $1 and group_id = $2', [U.bench, G])).rows[0].lineup === 'starter')
check('set_member_lineup works again without the trigger', !(await as(U.coach, `select public.set_member_lineup($1, $2, null)`, [G, U.starter])).error)
err = null
try { await db.exec(migration) } catch (e) { err = e.message }
check('the migration applies again after the rollback', err === null, err)
check('… and the player without a place is put on the bench again', same((await member(U.starter)).roles, ['manager', 'sub']))

await db.close()
console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`)
process.exit(failures === 0 ? 0 : 1)
