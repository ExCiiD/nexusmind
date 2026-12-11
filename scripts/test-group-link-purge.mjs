#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261211100200_group_link_unconfirmed_purge.sql (the deletion of group-link
 * accounts never confirmed within 24 h), its ON switch 20261211100300 and both rollbacks, on a throw-away Postgres
 * (PGlite 0.3.16) rebuilt from the migrations, 20261211100000 included. Never connects to production. Cases: what is
 * deleted, and everything that must never be (confirmed late, in a group, beta access, admin, a seat that joined,
 * younger than 24 h, an ordinary account), OFF does nothing, nobody but the database can call it.
 *
 * Usage: node scripts/test-group-link-purge.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const read = (f) => forPglite(readFileSync(join(migDir, f), 'utf-8'))
const LINKS = read('20261211100000_group_invite_links.sql')
const OFF = read('20261211100200_group_link_unconfirmed_purge.sql')
const ON = read('20261211100300_group_link_unconfirmed_purge_on.sql')
const RB_ON = readFileSync(join(repo, 'supabase/rollback/20261211100300_rollback.sql'), 'utf-8')
const RB_OFF = readFileSync(join(repo, 'supabase/rollback/20261211100200_rollback.sql'), 'utf-8')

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
// Supabase's auth.users has email_confirmed_at (the PGlite stand-in does not).
await db.exec('alter table auth.users add column if not exists email_confirmed_at timestamptz')
await db.exec(LINKS)

const one = async (sql, params) => (await db.query(sql, params)).rows[0]
async function as(user, fn, role = 'authenticated') {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? ''])
  await db.exec(`set role ${role}`)
  try { return await fn() } finally { await db.exec('reset role'); await db.query(`select set_config('request.jwt.claim.sub', '', false)`) }
}
async function fails(fn) { try { await fn(); return null } catch (e) { return e.message } }
const sha = (t) => createHash('sha256').update(t).digest('hex')
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const exists = async (u) => !!(await one('select 1 as x from auth.users where id = $1', [u]))

// An app admin (aal2) makes a team and its link.
const OWNER = id(1)
await db.query('insert into auth.users (id) values ($1)', [OWNER])
await db.query('insert into public.app_admins (user_id) values ($1)', [OWNER])
await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ sub: OWNER, aal: 'aal2' })])
const made = (await as(OWNER, () => one(`select public.admin_create_team_link('Ascend') as r`))).r
await db.query(`select set_config('request.jwt.claims', '', false)`)
const G = made.groupId, token = made.token
const ROLES = ['sub', 'starter', 'coach', 'manager', 'analyst']
let picks = 0

/** An account made from the link: claimed, created unconfirmed, seat waiting; `hoursAgo` sets the claim's age. */
async function linked(n, hoursAgo) {
  const u = id(n)
  await db.query('insert into auth.users (id) values ($1)', [u])
  const j = (await as(null, () => one('select public.claim_group_invite_link($1, $2) as j', [sha(token), ROLES[picks++ % ROLES.length]]), 'service_role')).j
  await as(null, () => db.query('select public.reserve_group_invite_link_user($1, $2)', [j, u]), 'service_role')
  await db.query(`update public.group_invite_link_joins set claimed_at = now() - make_interval(hours => $2) where id = $1`, [j, hoursAgo])
  return u
}
const STALE = await linked(10, 25)           // to delete
const YOUNG = await linked(11, 5)            // under 24 h: stays
const LATE = await linked(12, 30)            // confirmed after 24 h: stays (no group, but its address is proved)
await db.query('update auth.users set email_confirmed_at = now() where id = $1', [LATE])
const BETA = await linked(13, 30)            // redeemed an access code meanwhile: stays
await db.query(`insert into private.beta_access (user_id, source) values ($1, 'access_code')`, [BETA])
const MEMBER = await linked(14, 30)          // in a group by another way (a group code): stays
const G2 = (await one(`insert into public.groups (name, created_by) values ('Other', $1) returning id`, [OWNER])).id
await db.query(`insert into public.group_members (group_id, user_id, role) values ($1, $2, 'player')`, [G2, MEMBER])
const ADMIN = await linked(15, 30)           // an app admin (never deleted by a sweep)
await db.query('insert into public.app_admins (user_id) values ($1)', [ADMIN])
const PLAIN = id(16)                          // an ordinary unconfirmed account, no group link: never touched
await db.query('insert into auth.users (id) values ($1)', [PLAIN])
// A seat that joined, and an older one of the same account still waiting: the account stays.
const JOINED = await linked(17, 30)
await db.query('update auth.users set email_confirmed_at = null where id = $1', [JOINED])
await db.query(`insert into public.group_invite_link_joins (group_id, user_id, role, claimed_at, joined_at) values ($1, $2, 'sub', now() - interval '40 hours', now() - interval '39 hours')`, [G, JOINED])

section('OFF')
// Cyber TA2: pg_cron is not in PGlite; the schedule itself is read from the migration.
check('TA2: scheduled every hour, not once a day', OFF.includes(`cron.schedule('group-link-unconfirmed-purge', '20 * * * *'`) && !OFF.includes(`'20 4 * * *'`))
await db.exec(OFF)
check('re-running it changes nothing', (await fails(() => db.exec(OFF))) === null)
check('the candidates are exactly the stale unconfirmed account', JSON.stringify((await db.query('select * from private.group_link_unconfirmed_accounts() as id')).rows.map((r) => r.id)) === JSON.stringify([STALE]))
check('while OFF, the scheduled run deletes nothing', (await one('select private.run_group_link_purge() as n')).n === 0 && await exists(STALE))
check('nobody but the database may call it', /permission denied/.test(await fails(() => as(OWNER, () => db.query('select private.run_group_link_purge()'))) ?? '')
  && /permission denied/.test(await fails(() => as(null, () => db.query('select private.purge_unconfirmed_group_link_accounts()'), 'service_role')) ?? ''))

section('ON')
await db.exec(ON)
check('the run deletes one account', (await one('select private.run_group_link_purge() as n')).n === 1)
check('the stale unconfirmed account is gone, with its waiting seat', !(await exists(STALE))
  && (await one('select count(*)::int as n from public.group_invite_link_joins where user_id = $1', [STALE])).n === 0)
for (const [label, u] of [['younger than 24 h', YOUNG], ['confirmed late', LATE], ['with beta access', BETA], ['in a group', MEMBER],
  ['an app admin', ADMIN], ['an ordinary account', PLAIN], ['with a seat that joined', JOINED], ['the owner', OWNER]]) {
  check(`kept: ${label}`, await exists(u))
}
check('a second run finds nothing', (await one('select private.run_group_link_purge() as n')).n === 0)
const seats = (await one('select private.team_link_seats($1) as s', [G])).s
check('the freed seat no longer counts on the link (left: the young one waiting, the seat that joined)', Object.values(seats).reduce((a, b) => a + b, 0) === 2, seats)
await db.query(`update public.group_invite_link_joins set claimed_at = now() - interval '25 hours' where user_id = $1`, [YOUNG])
check('the young one, once past 24 h, goes at the next run', (await one('select private.run_group_link_purge() as n')).n === 1 && !(await exists(YOUNG)))

section('Definer functions pin search_path')
const fns = (await db.query(`select p.proname, p.proconfig from pg_proc p where p.prosecdef and p.proname in
  ('group_link_unconfirmed_accounts', 'purge_unconfirmed_group_link_accounts', 'run_group_link_purge')`)).rows
check('3 definer functions, each with search_path=""', fns.length === 3 && fns.every((f) => (f.proconfig ?? []).includes('search_path=""')), fns)

section('Rollbacks')
await db.exec(RB_ON)
check('back to OFF', (await one('select private.group_link_purge_enabled() as e')).e === false)
await db.exec(RB_OFF)
check('the purge functions are gone', (await one(`select to_regprocedure('private.run_group_link_purge()') as f`)).f === null)
check('the rollbacks run twice', (await fails(() => db.exec(RB_ON + RB_OFF))) === null)

console.log(`\n${passes} PASS, ${failures} FAIL`)
await db.close?.()
process.exit(failures ? 1 : 0)
