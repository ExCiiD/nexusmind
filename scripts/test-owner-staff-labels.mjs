#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261202130000_owner_staff_labels.sql (the owner's coach / manager / analyst
 * display labels) and its rollback, on a throw-away Postgres (PGlite 0.3, PostgreSQL 17) rebuilt from every migration of
 * supabase/migrations. The core check: EVERY right helper gives the same answer, for every member, before and after
 * the owner takes labels. Never connects to production.
 *
 * Usage: node scripts/test-owner-staff-labels.mjs <folder where @electric-sql/pglite is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const MIGRATION = '20261202130000_owner_staff_labels.sql'
const migration = readFileSync(join(migDir, MIGRATION), 'utf-8')
const rollback = readFileSync(join(repo, 'supabase/rollback/20261202130000_rollback.sql'), 'utf-8')

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${detail}`}`)
  if (!ok) failures++
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f < MIGRATION))

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const U = { owner: id(1), coach: id(2), manager: id(3), analyst: id(4), player: id(5), outsider: id(9) }
const G = '10000000-0000-0000-0000-000000000001'
await db.query(`insert into auth.users (id) select unnest($1::uuid[])`, [Object.values(U)])
await db.query(`insert into public.groups (id, name, created_by) values ($1, 'Team', $2)`, [G, U.owner])
await db.query(`insert into public.group_members (group_id, user_id, role, display_name, staff_roles, lineup, also_plays) values
  ($1, $2, 'owner', 'Owner', '{}', null, true), ($1, $3, 'coach', 'Coach', '{}', null, false),
  ($1, $4, 'manager', 'Manager', '{}', null, false), ($1, $5, 'analyst', 'Analyst', '{}', null, false),
  ($1, $6, 'player', 'Player', '{}', 'starter', false)`, [G, U.owner, U.coach, U.manager, U.analyst, U.player])

async function as(user, sql, params = []) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user])
  await db.exec('set role authenticated')
  try { const r = await db.query(sql, params); return { rows: r.rows, error: null } } catch (e) { return { rows: [], error: e.message } } finally {
    await db.exec('reset role')
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`)
  }
}
const member = async (uid) => (await db.query('select role, staff_roles, lineup, also_plays, roles from public.group_members where group_id = $1 and user_id = $2', [G, uid])).rows[0]
const set = (caller, target, roles) => as(caller, 'select public.set_roster_roles($1, $2, null, $3::text[]) as roles', [G, target, roles])
const notes = async () => (await db.query(`select count(*)::int as n from public.notifications where type in ('staff_roles_changed', 'member_staff_roles_changed')`)).rows[0].n

/** Every right helper, for every member as the subject and as the reader (helpers that read auth.uid()). */
const TABLES = ['wellbeing_entries', 'matches', 'mistake_logs']
async function rights() {
  const out = {}
  for (const [k, uid] of Object.entries(U)) {
    out[k] = (await db.query(`select private.group_role($1, $2) as role, private.is_group_staff($1, $2) as staff,
      private.can_manage_roster($1, $2) as roster, private.can_read_trials($1, $2) as trials,
      private.can_edit_calendar($1, $2) as cal, private.can_manage_session($1, $2) as session,
      private.has_group_role($1, array['owner'], $2) as h_owner, private.has_group_role($1, array['coach'], $2) as h_coach,
      private.has_group_role($1, array['manager'], $2) as h_manager, private.has_group_role($1, array['analyst'], $2) as h_analyst,
      private.has_group_role($1, array['player'], $2) as h_player`, [G, uid])).rows[0]
    const reads = {}
    for (const [t, target] of Object.entries(U)) {
      const r = await as(uid, `select private.can_read_wellbeing($1) as wb, private.is_discord_manager($2) as discord,
        ${TABLES.map((x, i) => `private.can_read_player_table($1, '${x}') as t${i}`).join(', ')}`, [target, G])
      reads[t] = r.error ?? r.rows[0]
    }
    out[k].reads = reads
  }
  return out
}
const before = await rights()

let err = null
try { await db.exec(migration) } catch (e) { err = e.message }
check('migration applies', err === null, err)
err = null
try { await db.exec(migration) } catch (e) { err = e.message }
check('migration is re-runnable', err === null, err)
check('applying it changes no right', same(before, await rights()))

// ── The owner's own labels ─────────────────────────────────────────────────────────────────────────────────────
const n0 = await notes()
let res = await set(U.owner, U.owner, ['owner', 'coach', 'analyst', 'sub'])
check('the owner ticks coach + analyst on their own line', !res.error && same((await member(U.owner)).roles, ['owner', 'coach', 'analyst', 'sub']), res.error)
const o = await member(U.owner)
check('… seat still owner, staff_roles still empty, still plays as sub', o.role === 'owner' && same(o.staff_roles, []) && o.also_plays === true && o.lineup === 'sub', JSON.stringify(o))
check('… EVERY right helper answers exactly as before, for every member', same(before, await rights()))
check('… nobody is notified of a label', (await notes()) === n0)
const listed = await as(U.player, `select roles from public.list_group_roster($1) where user_id = $2`, [G, U.owner])
check('… the roster shows the labels to the group', same(listed.rows[0]?.roles, ['owner', 'coach', 'analyst', 'sub']), listed.error ?? '')

// ── Nobody else sets them ──────────────────────────────────────────────────────────────────────────────────────
check('a coach cannot add a label to the owner (INVALID)', /INVALID/.test((await set(U.coach, U.owner, ['owner', 'coach', 'analyst', 'manager', 'sub'])).error ?? ''))
check('a coach cannot remove the owner\'s labels (INVALID)', /INVALID/.test((await set(U.coach, U.owner, ['owner', 'sub'])).error ?? ''))
res = await set(U.coach, U.owner, ['owner', 'coach', 'analyst', 'starter'])
check('a coach moves the owner from sub to starter, labels sent back unchanged', !res.error && same((await member(U.owner)).roles, ['owner', 'coach', 'analyst', 'starter']), res.error)
check('the owner still cannot take owner away or give it (OWNER_FIXED)', /OWNER_FIXED/.test((await set(U.owner, U.owner, ['coach', 'starter'])).error ?? '')
  && /OWNER_FIXED/.test((await set(U.owner, U.coach, ['owner', 'coach'])).error ?? ''))
check('a member\'s staff roles still give rights as before (owner gives analyst to the player)',
  !(await set(U.owner, U.player, ['analyst', 'starter'])).error && (await db.query(`select private.can_read_trials($1, $2) as t`, [G, U.player])).rows[0].t === true)
await set(U.owner, U.player, ['starter'])

// ── Older RPCs keep the labels ─────────────────────────────────────────────────────────────────────────────────
res = await as(U.owner, `select public.set_my_also_plays($1, false)`, [G])
check('set_my_also_plays(false): out of the roster, labels kept', !res.error && same((await member(U.owner)).roles, ['owner', 'coach', 'analyst']), res.error)
res = await as(U.owner, `select public.set_my_also_plays($1, true)`, [G])
check('set_my_also_plays(true): back as sub, labels kept', !res.error && same((await member(U.owner)).roles, ['owner', 'coach', 'analyst', 'sub']), res.error)
check('… staff_roles still empty', same((await member(U.owner)).staff_roles, []))

// ── Hand-over: the successor starts with the owner role only, as before ───────────────────────────────────────
err = await db.query('delete from auth.users where id = $1', [U.owner]).then(() => null, (e) => e.message)
check('deleting the owner hands the group over', err === null, err)
const owners = (await db.query(`select user_id, roles, staff_roles from public.group_members where group_id = $1 and role = 'owner'`, [G])).rows
check('… to one new owner with no label carried over', owners.length === 1 && same(owners[0].roles, ['owner']) && same(owners[0].staff_roles, []), JSON.stringify(owners))
const boss = owners[0]?.user_id
res = await set(boss, boss, ['owner', 'manager'])
check('the new owner may label themself', !res.error && same((await member(boss)).roles, ['owner', 'manager']), res.error)

// ── Rollback ───────────────────────────────────────────────────────────────────────────────────────────────────
err = null
try { await db.exec(rollback) } catch (e) { err = e.message }
check('the rollback applies', err === null, err)
check('… the owner\'s labels are gone', same((await member(boss)).roles, ['owner']))
check('… owner + staff is INVALID again', /INVALID/.test((await set(boss, boss, ['owner', 'coach'])).error ?? ''))
err = null
try { await db.exec(rollback) } catch (e) { err = e.message }
check('the rollback is re-runnable', err === null, err)
err = null
try { await db.exec(migration) } catch (e) { err = e.message }
check('the migration applies again after the rollback', err === null, err)

await db.close()
console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`)
process.exit(failures === 0 ? 0 : 1)
