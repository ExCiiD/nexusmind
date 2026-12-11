#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261219100000_beta_access_claim.sql (public.custom_access_token_hook, the
 * `beta` claim) and its rollback, on a throw-away Postgres (PGlite 0.3.16, PostgreSQL 17) rebuilt from every
 * migration of supabase/migrations. Never connects to production.
 *
 * Usage: node scripts/test-beta-access-claim.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const M = '20261219100000_beta_access_claim.sql'
const migration = forPglite(readFileSync(join(migDir, M), 'utf-8'))
const rollback = readFileSync(join(repo, 'supabase/rollback/20261219100000_rollback.sql'), 'utf-8')

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${detail}`}`)
  if (!ok) failures++
}
const section = (t) => console.log(`\n── ${t}`)

const db = await openPglite(pgliteDir)
// The platform role that runs Auth hooks on Supabase (not part of the app's schema).
await db.exec('create role supabase_auth_admin')
await replay(db, migrationFiles().filter((f) => f < M))

async function fails(fn) { try { await fn(); return null } catch (e) { await db.exec('rollback').catch(() => {}); return e.message } }
async function asRole(role, fn) { await db.exec(`set role ${role}`); try { return await fn() } finally { await db.exec('reset role') } }

const u = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const GRANTED = u(1), ADMIN = u(2), TEAM_LINK_REFUSED = u(3), CODE = u(4), TEAM_LINK_MEMBER = u(5)
for (const id of [GRANTED, ADMIN, TEAM_LINK_REFUSED, CODE, TEAM_LINK_MEMBER]) await db.query('insert into auth.users (id) values ($1)', [id])
// Cyber B1: a player accepted through a team link is a group member, never in private.beta_access.
const G = '1000000a-0000-0000-0000-00000000000b'
await db.query(`insert into public.groups (id, name, kind, created_by) values ($1, 'G', 'team', $2)`, [G, GRANTED])
await db.query(`insert into public.group_members (group_id, user_id, role, display_name) values ($1, $2, 'owner', 'Owner'), ($1, $3, 'player', 'Linked')`, [G, GRANTED, TEAM_LINK_MEMBER])
// 20261211100000 backfilled every account then present as 'existing'; new ones arrive through grant_beta_access.
await db.query('delete from private.beta_access')
await db.query(`insert into private.beta_access (user_id, source) values ($1, 'existing')`, [GRANTED])
await db.query(`select public.grant_beta_access($1, 'access_code')`, [CODE])
await db.query('insert into public.app_admins (user_id) values ($1)', [ADMIN])

const event = (user, claims = { sub: user, role: 'authenticated', aud: 'authenticated' }) =>
  JSON.stringify({ user_id: user, claims, authentication_method: 'otp' })
const hook = (ev) => asRole('supabase_auth_admin', async () =>
  (await db.query('select public.custom_access_token_hook($1::jsonb) as r', [ev])).rows[0].r)

// ── 1. Applies, twice ───────────────────────────────────────────────────────────────────────────────────────────────
section('Migration')
let err = await fails(() => db.exec(migration))
check(`${M} applies after every other migration`, err === null, err)
err = await fails(() => db.exec(migration))
check(`${M} re-runs`, err === null, err)
const fn = (await db.query(`select p.prosecdef, p.provolatile, p.proconfig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'custom_access_token_hook'`)).rows[0]
check('the hook is security invoker with an empty search_path', fn && fn.prosecdef === false && JSON.stringify(fn.proconfig) === '["search_path=\\"\\""]', JSON.stringify(fn))

// ── 2. Claims ───────────────────────────────────────────────────────────────────────────────────────────────────────
section('Claims')
let r = await hook(event(GRANTED))
check('an account in private.beta_access gets beta: true', r.claims.beta === true, JSON.stringify(r.claims))
check('the other claims are kept', r.claims.sub === GRANTED && r.claims.role === 'authenticated' && r.claims.aud === 'authenticated', JSON.stringify(r.claims))
check('the rest of the event is kept', r.user_id === GRANTED && r.authentication_method === 'otp', JSON.stringify(r))
r = await hook(event(CODE))
check('an account granted by an access code gets beta: true', r.claims.beta === true, JSON.stringify(r.claims))
r = await hook(event(ADMIN))
check('an app admin gets beta: true', r.claims.beta === true, JSON.stringify(r.claims))
r = await hook(event(TEAM_LINK_REFUSED))
check('an account outside the beta (team link refused, no group) gets beta: false', r.claims.beta === false, JSON.stringify(r.claims))
r = await hook(event(TEAM_LINK_MEMBER))
check('a player accepted through a team link (group member, no beta_access row) gets beta: true (Cyber B1)', r.claims.beta === true, JSON.stringify(r.claims))
await db.query('delete from public.group_members where user_id = $1', [TEAM_LINK_MEMBER])
r = await hook(event(TEAM_LINK_MEMBER))
check('the same player removed from the group gets beta: false', r.claims.beta === false, JSON.stringify(r.claims))
r = await hook(event(GRANTED, { sub: GRANTED, beta: true, user_metadata: { beta: true } }))
check('beta is recomputed, never carried over', r.claims.beta === true, JSON.stringify(r.claims))
r = await hook(event(TEAM_LINK_REFUSED, { sub: TEAM_LINK_REFUSED, beta: true }))
check('a beta: true already in the claims is overwritten for an account outside the beta', r.claims.beta === false, JSON.stringify(r.claims))
r = await hook(JSON.stringify({ user_id: GRANTED }))
check('an event without claims gets claims with beta', r.claims && r.claims.beta === true, JSON.stringify(r))

// ── 3. Never raises ─────────────────────────────────────────────────────────────────────────────────────────────────
section('Never raises')
err = await fails(async () => { r = await hook(JSON.stringify({ user_id: 'not-a-uuid', claims: { sub: 'x' } })) })
check('a malformed user_id does not raise and gives beta: false', err === null && r.claims.beta === false, err ?? JSON.stringify(r))
err = await fails(async () => { r = await hook(JSON.stringify({ claims: { sub: 'x' } })) })
check('a missing user_id does not raise and gives beta: false', err === null && r.claims.beta === false, err ?? JSON.stringify(r))
err = await fails(async () => { r = await hook(JSON.stringify({ user_id: GRANTED, claims: 'not-an-object' })) })
check('claims that are not an object do not raise (event returned)', err === null && r !== null, err ?? JSON.stringify(r))
await db.exec('revoke execute on function private.beta_claim(uuid) from supabase_auth_admin')
err = await fails(async () => { r = await hook(event(GRANTED)) })
check('if the access lookup fails (grant missing), no error and beta: false (fail closed)', err === null && r.claims.beta === false, err ?? JSON.stringify(r))
await db.exec('grant execute on function private.beta_claim(uuid) to supabase_auth_admin')

// ── 4. Who may call it ──────────────────────────────────────────────────────────────────────────────────────────────
section('Access')
for (const role of ['anon', 'authenticated', 'service_role']) {
  err = await fails(() => asRole(role, () => db.query('select public.custom_access_token_hook($1::jsonb)', [event(GRANTED)])))
  check(`${role} cannot call the hook (no RPC oracle of who has access)`, err !== null && /permission denied/i.test(err), err)
}
for (const fn of ['private.has_beta_access', 'private.beta_claim']) {
  err = await fails(() => asRole('authenticated', () => db.query(`select ${fn}($1)`, [GRANTED])))
  check(`authenticated cannot call ${fn}`, err !== null, err)
}
err = await fails(() => asRole('supabase_auth_admin', () => db.query('select private.has_beta_access($1)', [GRANTED])))
check('supabase_auth_admin cannot call private.has_beta_access directly (only beta_claim)', err !== null, err)
err = await fails(() => asRole('supabase_auth_admin', () => db.query('select count(*) from public.group_members')))
check('supabase_auth_admin has no direct read of group_members', err !== null && /permission denied/i.test(err), err)
err = await fails(() => asRole('supabase_auth_admin', () => db.query('select count(*) from private.beta_access')))
check('supabase_auth_admin has no direct read of private.beta_access', err !== null && /permission denied/i.test(err), err)

// ── 5. Rollback ─────────────────────────────────────────────────────────────────────────────────────────────────────
section('Rollback')
err = await fails(() => db.exec(rollback))
check('the rollback applies', err === null, err)
err = await fails(() => db.exec(rollback))
check('the rollback re-runs', err === null, err)
const left = Number((await db.query(`select count(*) as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'custom_access_token_hook'`)).rows[0].n)
check('the hook is gone', left === 0, String(left))
const claimFn = Number((await db.query(`select count(*) as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private' and p.proname = 'beta_claim'`)).rows[0].n)
check('private.beta_claim is gone', claimFn === 0, String(claimFn))
const hasFn = Number((await db.query(`select count(*) as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private' and p.proname = 'has_beta_access'`)).rows[0].n)
check('private.has_beta_access is kept', hasFn === 1, String(hasFn))
const rows = Number((await db.query('select count(*) as n from private.beta_access')).rows[0].n)
check('private.beta_access is untouched', rows === 2, String(rows))
err = await fails(() => db.exec(migration))
check('the migration applies again after the rollback', err === null, err)

console.log(failures ? `\n${failures} FAILED` : '\nAll checks passed.')
process.exit(failures ? 1 : 0)
