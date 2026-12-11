#!/usr/bin/env node
/**
 * Check of supabase/migrations/20261211140000_invite_attempts_purge.sql (OFF) and 20261211140100_invite_attempts_purge_on.sql,
 * with their rollbacks, on a throw-away Postgres (PGlite 0.3.16) rebuilt from the migrations before them. Never connects
 * to production. Cases: nothing deleted while OFF, only attempts older than 30 days deleted once ON (refused and
 * accepted alike, the boundary kept), the per-hour limit's rows untouched, nobody but the definer may run it, rollbacks.
 *
 * Usage: node scripts/test-invite-attempts-purge.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const OFF = forPglite(readFileSync(join(migDir, '20261211140000_invite_attempts_purge.sql'), 'utf-8'))
const ON = forPglite(readFileSync(join(migDir, '20261211140100_invite_attempts_purge_on.sql'), 'utf-8'))
const RB_OFF = readFileSync(join(repo, 'supabase/rollback/20261211140000_rollback.sql'), 'utf-8')
const RB_ON = readFileSync(join(repo, 'supabase/rollback/20261211140100_rollback.sql'), 'utf-8')

let failures = 0, passes = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${JSON.stringify(detail)}`}`)
  if (ok) passes++; else failures++
}
const section = (t) => console.log(`\n── ${t}`)

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f < '20261211140000'))
const one = async (sql, params) => (await db.query(sql, params)).rows[0]
async function fails(fn) { try { await fn(); return null } catch (e) { return e.message } }
const count = async () => (await one('select count(*)::int as n from public.access_invite_attempts')).n

// Attempts at various ages: 40 days (refused and accepted), 31 days, 29 days, 10 minutes.
const H = 'a'.repeat(64)
for (const [age, ok] of [['40 days', false], ['40 days', true], ['31 days', false], ['29 days', false], ['10 minutes', false], ['10 minutes', true]]) {
  await db.query(`insert into public.access_invite_attempts (ip_hash, ok, created_at) values ($1, $2, now() - $3::interval)`, [H, ok, age])
}

section('OFF')
await db.exec(OFF)
check('re-running it changes nothing', (await fails(() => db.exec(OFF))) === null)
check('the run does nothing while OFF', (await one('select private.run_invite_attempts_purge() as n')).n === 0 && (await count()) === 6)
check('the index on created_at exists', !!(await one(`select to_regclass('public.access_invite_attempts_created_idx') as i`)).i)
for (const role of ['authenticated', 'anon']) {
  await db.exec(`set role ${role}`)
  const err = await fails(() => db.query('select private.purge_invite_attempts()'))
  await db.exec('reset role')
  check(`${role} cannot run the purge`, /permission denied/.test(err ?? ''), err)
}

section('ON')
await db.exec(ON)
check('the run deletes the 3 attempts older than 30 days (refused and accepted)', (await one('select private.run_invite_attempts_purge() as n')).n === 3)
check('29 days and the last hour stay (the per-hour limit still sees its rows)', (await count()) === 3
  && (await one(`select count(*)::int as n from public.access_invite_attempts where created_at > now() - interval '1 hour'`)).n === 2)
check('a second run finds nothing', (await one('select private.run_invite_attempts_purge() as n')).n === 0)
check('the 29-day one goes once past 30 days', (await one(`select private.purge_invite_attempts(now() + interval '2 days') as n`)).n === 1)
check('definer functions pin search_path', (await db.query(`select proconfig from pg_proc where proname in ('purge_invite_attempts', 'run_invite_attempts_purge')`)).rows
  .every((r) => (r.proconfig ?? []).includes('search_path=""')))

section('Rollbacks')
await db.exec(RB_ON)
await db.query(`insert into public.access_invite_attempts (ip_hash, ok, created_at) values ($1, false, now() - interval '50 days')`, [H])
check('back to OFF: nothing deleted', (await one('select private.run_invite_attempts_purge() as n')).n === 0)
await db.exec(RB_OFF)
check('the functions and the index are gone', !(await one(`select to_regprocedure('private.purge_invite_attempts(timestamptz)') as f`)).f
  && !(await one(`select to_regclass('public.access_invite_attempts_created_idx') as i`)).i)
check('the attempts themselves stay', (await count()) === 3)
check('the rollback runs twice', (await fails(() => db.exec(RB_OFF))) === null)
check('the migration applies again after the rollback', (await fails(() => db.exec(OFF))) === null)

console.log(`\n${passes} PASS, ${failures} FAIL`)
await db.close?.()
process.exit(failures ? 1 : 0)
