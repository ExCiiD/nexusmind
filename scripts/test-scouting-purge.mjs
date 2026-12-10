#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261207170000_scouting_purge.sql (scouting and opponent dossiers deleted 1
 * month after their last activity), 20261207170100_scouting_purge_on.sql (turns it on) and their rollbacks, on a
 * throw-away Postgres (PGlite 0.3.16, PostgreSQL 17) rebuilt from every migration of supabase/migrations. Never
 * connects to production.
 *
 * Usage: node scripts/test-scouting-purge.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const M = '20261207170000_scouting_purge.sql'
const ON = '20261207170100_scouting_purge_on.sql'
const migration = forPglite(readFileSync(join(migDir, M), 'utf-8'))
const migrationOn = forPglite(readFileSync(join(migDir, ON), 'utf-8'))
const rollback = readFileSync(join(repo, 'supabase/rollback/20261207170000_rollback.sql'), 'utf-8')
const rollbackOn = readFileSync(join(repo, 'supabase/rollback/20261207170100_rollback.sql'), 'utf-8')

let failures = 0, passes = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${detail}`}`)
  if (ok) passes++; else failures++
}
const section = (t) => console.log(`\n── ${t}`)

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f < M))
const one = async (sql, params) => (await db.query(sql, params)).rows[0]
const count = async (table, where = 'true', params = []) => (await one(`select count(*)::int as n from public.${table} where ${where}`, params)).n
async function fails(fn) { try { await fn(); return null } catch (e) { await db.exec('rollback').catch(() => {}); return e.message } }

// ── Seed (dates set by hand: the touch triggers are off while seeding) ─────────────────────────────────────────────
const NOW = '2027-03-15T12:00:00Z'
const OWNER = '00000000-0000-0000-0000-000000000001'
const G = '1000000a-0000-0000-0000-00000000000c'
await db.query('insert into auth.users (id) values ($1)', [OWNER])
await db.query(`insert into public.groups (id, name, kind, created_by) values ($1, 'G', 'team', $2)`, [G, OWNER])
await db.exec(`set session_replication_role = replica`)
const scout = async (name, updatedAt) => (await one(
  `insert into public.team_scouting (group_id, name, opponent_key, created_by, created_at, updated_at) values ($1, $2, lower($2), $3, $4, $4) returning id`, [G, name, OWNER, updatedAt])).id
const OLD = await scout('Iron Wolves', '2027-01-01T10:00:00Z')
await scout('Valkyr', '2027-03-01T10:00:00Z')
const ROSTER_EDITED = await scout('Mistral', '2027-01-01T10:00:00Z')
const SCRIM_SOON = await scout('Kitsune GG', '2027-01-01T10:00:00Z')
const SCRIM_PAST = await scout('Aurora Five', '2027-01-01T10:00:00Z')
const roster = (scoutingId, name, updatedAt) => db.query(
  `insert into public.team_rosters (group_id, display_name, role, scouting_id, created_by, created_at, updated_at) values ($1, $2, 'TOP', $3, $4, $5, $5)`,
  [G, name, scoutingId, OWNER, updatedAt])
await roster(OLD, 'Kaito', '2027-01-01T10:00:00Z')
await roster(ROSTER_EDITED, 'Rook', '2027-03-10T10:00:00Z')
await roster(null, 'Own player', '2026-01-01T10:00:00Z')
const scrim = (scoutingId, at) => db.query(
  `insert into public.scrims (group_id, title, scheduled_at, created_by, opponent_scouting_id) values ($1, 'Scrim', $2, $3, $4)`, [G, at, OWNER, scoutingId])
await scrim(SCRIM_SOON, '2027-03-20T19:00:00Z')
await scrim(SCRIM_PAST, '2027-01-05T19:00:00Z')
const dossier = (key, updatedAt, publishedAt = null, snapshotAt = null) => db.query(
  `insert into public.opponent_dossiers (group_id, opponent_key, opponent_name, status, published_at, snapshot_at, created_at, updated_at)
   values ($1, $2, $2, $3, $4, $5, $6, $6)`, [G, key, publishedAt ? 'published' : 'draft', publishedAt, snapshotAt, updatedAt])
await dossier('old', '2027-01-01T10:00:00Z')
await dossier('recent', '2027-03-01T10:00:00Z')
await dossier('snapshot-recent', '2027-01-01T10:00:00Z', '2027-01-01T10:00:00Z', '2027-03-01T10:00:00Z')
await db.exec(`set session_replication_role = origin`)

section('Migration')
let err = await fails(() => db.exec(migration))
check(`${M} applies after every other migration`, err === null, err)
err = await fails(() => db.exec(migration))
check(`${M} re-runs`, err === null, err)
check('the switch is stable', (await one(`select provolatile as v from pg_proc where proname = 'scouting_purge_enabled'`)).v === 's')

section('Off until enabled')
const run = async (at = NOW) => (await one('select public.run_scouting_purge($1) as r', [at])).r
const off = await run('2030-01-01T00:00:00Z')
check('the job does nothing while off', off.scouting === 0 && off.dossiers === 0, JSON.stringify(off))
check('nothing was deleted', await count('team_scouting') === 5 && await count('opponent_dossiers') === 3)

section('Who may run it')
for (const role of ['anon', 'authenticated']) {
  await db.exec(`set role ${role}`)
  const e = await fails(() => db.query('select public.run_scouting_purge()'))
  await db.exec('reset role')
  check(`${role} cannot run the job`, /permission denied/.test(e ?? ''), e)
}

section(`Turned on by ${ON}`)
err = await fails(() => db.exec(migrationOn))
check(`${ON} applies and re-runs`, err === null && (await fails(() => db.exec(migrationOn))) === null, err)
const r = await run()
check('on 15/03: two scouted teams and one dossier older than a month', r.scouting === 2 && r.dossiers === 1, JSON.stringify(r))
const left = (await db.query('select name from public.team_scouting order by name')).rows.map((x) => x.name)
check('kept: edited lately, roster edited lately, a scrim to come', JSON.stringify(left) === '["Kitsune GG","Mistral","Valkyr"]', JSON.stringify(left))
check("the deleted team's roster rows go with it", await count('team_rosters', 'display_name = $1', ['Kaito']) === 0 && await count('team_rosters', 'display_name = $1', ['Rook']) === 1)
check('a scrim that named it stays, without the link', await count('scrims') === 2 && await count('scrims', 'opponent_scouting_id is null') === 1)
const dossiers = (await db.query('select opponent_key from public.opponent_dossiers order by opponent_key')).rows.map((x) => x.opponent_key)
check('dossiers: a recent edit or snapshot keeps one', JSON.stringify(dossiers) === '["recent","snapshot-recent"]', JSON.stringify(dossiers))
const r2 = await run()
check('a second run deletes nothing more', r2.scouting === 0 && r2.dossiers === 0, JSON.stringify(r2))
const r3 = await run('2027-05-01T00:00:00Z')
check('a month after the scrim and the last edits: everything goes', r3.scouting === 3 && r3.dossiers === 2 && await count('team_scouting') === 0, JSON.stringify(r3))
check("the group's own roster rows (no scouting link) are never touched", await count('team_rosters', 'display_name = $1', ['Own player']) === 1)

section('Rollback')
err = await fails(() => db.exec(rollbackOn))
check('the switch rollback applies and re-runs', err === null && (await fails(() => db.exec(rollbackOn))) === null, err)
check('back OFF', (await one('select private.scouting_purge_enabled() as on')).on === false)
err = await fails(() => db.exec(rollback))
check('the rollback applies and re-runs', err === null && (await fails(() => db.exec(rollback))) === null, err)
check('the job is gone', (await one(`select count(*)::int as n from pg_proc where proname in ('run_scouting_purge', 'scouting_purge_enabled')`)).n === 0)
err = await fails(() => db.exec(migration))
check('the migrations apply again after the rollback', err === null && (await fails(() => db.exec(migrationOn))) === null, err)

console.log(`\n${passes} passed, ${failures} failed`)
process.exit(failures ? 1 : 0)
