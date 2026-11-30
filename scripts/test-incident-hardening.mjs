#!/usr/bin/env node
/**
 * Check of supabase/migrations/20261130130000_incident_hardening.sql (incident 30/11/2026) and its rollback, on a
 * throw-away Postgres (PGlite 0.3.16, PostgreSQL 17) rebuilt from every migration of the repository. Never on prod.
 *
 * - idle_in_transaction_session_timeout is set to 60 s for the database, and reset by the rollback ;
 * - app_flags: anon and authenticated read it, nobody but the service role writes it, the `realtime` row exists ;
 * - health() returns true for anon ;
 * - purge_cron_history() deletes only runs older than 7 days, a daily job runs it, nobody else can call it ;
 * - the migration and its rollback apply twice.
 * Usage: node scripts/test-incident-hardening.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const NAME = '20261130130000_incident_hardening.sql'
const migration = readFileSync(join(migDir, NAME), 'utf-8')
const rollback = readFileSync(join(repo, 'supabase/rollback/20261130130000_rollback.sql'), 'utf-8')

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${detail}`}`)
  if (!ok) failures++
}
const as = async (role, sql, params = []) => {
  await db.exec(`set role ${role}`)
  try { return { rows: (await db.query(sql, params)).rows, error: null } } catch (e) { return { rows: null, error: e.message } } finally { await db.exec('reset role') }
}

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f !== NAME))
await db.exec('alter role service_role bypassrls')
// pg_cron's run history, as in production (the harness only stubs cron.job).
await db.exec(`create table if not exists cron.job_run_details (runid bigserial primary key, jobid bigint, status text, start_time timestamptz, end_time timestamptz)`)

const setting = async () => (await db.query(`select coalesce((select s from pg_db_role_setting d, unnest(d.setconfig) s
  where d.setdatabase = (select oid from pg_database where datname = current_database()) and d.setrole = 0 and s like 'idle_in_transaction_session_timeout=%'), '') v`)).rows[0].v

await db.exec(migration)
await db.exec(migration)
check('the migration applies twice', true)
check('idle_in_transaction_session_timeout = 60s on the database', (await setting()) === 'idle_in_transaction_session_timeout=60s', await setting())

const anonRead = await as('anon', `select key, enabled from public.app_flags`)
check('anon reads the switches, realtime is on', anonRead.error === null && JSON.stringify(anonRead.rows) === JSON.stringify([{ key: 'realtime', enabled: true }]), JSON.stringify(anonRead))
check('authenticated reads them too', (await as('authenticated', `select 1 from public.app_flags`)).error === null)
check('anon cannot write a switch', (await as('anon', `update public.app_flags set enabled = false where key = 'realtime'`)).error !== null)
check('authenticated cannot write a switch', (await as('authenticated', `update public.app_flags set enabled = false where key = 'realtime'`)).error !== null)
check('authenticated cannot add a switch', (await as('authenticated', `insert into public.app_flags (key) values ('x')`)).error !== null)
check('the service role can turn realtime off', (await as('service_role', `update public.app_flags set enabled = false where key = 'realtime'`)).error === null
  && (await db.query(`select enabled from public.app_flags where key = 'realtime'`)).rows[0].enabled === false)
await db.exec(migration)
check('re-applying keeps the switch as set (no reset to on)', (await db.query(`select enabled from public.app_flags where key = 'realtime'`)).rows[0].enabled === false)

const health = await as('anon', `select public.health() ok`)
check('health() answers true for anon', health.error === null && health.rows[0].ok === true, JSON.stringify(health))

await db.exec(`insert into cron.job_run_details (jobid, status, start_time, end_time) values
  (9, 'succeeded', now() - interval '8 days', now() - interval '8 days'),
  (9, 'succeeded', now() - interval '6 days', now() - interval '6 days'),
  (9, 'succeeded', now(), now())`)
const purged = Number((await db.query('select private.purge_cron_history() n')).rows[0].n)
const left = Number((await db.query('select count(*) n from cron.job_run_details')).rows[0].n)
check('purge removes only runs older than 7 days', purged === 1 && left === 2, JSON.stringify({ purged, left }))
const job = (await db.query(`select schedule, command from cron.job where jobname = 'cron-history-purge'`)).rows
check('one daily purge job', job.length === 1 && job[0].command.includes('purge_cron_history'), JSON.stringify(job))
for (const role of ['anon', 'authenticated', 'service_role']) {
  check(`${role} cannot run the purge`, (await as(role, 'select private.purge_cron_history()')).error !== null)
}

await db.exec(rollback)
await db.exec(rollback)
check('the rollback applies twice', true)
check('rollback resets the timeout', (await setting()) === '', await setting())
const gone = (await db.query(`select to_regclass('public.app_flags') t, to_regprocedure('public.health()') h, to_regprocedure('private.purge_cron_history()') p,
  (select count(*) from cron.job where jobname = 'cron-history-purge') j`)).rows[0]
check('rollback removes the table, both functions and the job', gone.t === null && gone.h === null && gone.p === null && Number(gone.j) === 0, JSON.stringify(gone))
await db.exec(migration)
check('the migration applies again after the rollback', true)

console.log(failures ? `\n${failures} failure(s)` : '\nAll checks pass.')
process.exit(failures ? 1 : 0)
