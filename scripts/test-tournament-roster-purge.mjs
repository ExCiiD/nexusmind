#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261206010000_tournament_roster_purge.sql (Confidentialité des tournois:
 * opposing rosters deleted 6 months after a tournament ends), 20261206020000_tournament_roster_purge_on.sql (turns it
 * on) and their rollbacks, on a throw-away Postgres (PGlite 0.3.16,
 * PostgreSQL 17) rebuilt from every migration of supabase/migrations. Never connects to production.
 *
 * Usage: node scripts/test-tournament-roster-purge.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const M = '20261206010000_tournament_roster_purge.sql'
const migration = forPglite(readFileSync(join(migDir, M), 'utf-8'))
const rollback = readFileSync(join(repo, 'supabase/rollback/20261206010000_rollback.sql'), 'utf-8')
const ON = '20261206020000_tournament_roster_purge_on.sql'
const migrationOn = forPglite(readFileSync(join(migDir, ON), 'utf-8'))
const rollbackOn = readFileSync(join(repo, 'supabase/rollback/20261206020000_rollback.sql'), 'utf-8')

let failures = 0, passes = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${detail}`}`)
  if (ok) passes++; else failures++
}
const section = (t) => console.log(`\n── ${t}`)

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f < M))
const one = async (sql, params) => (await db.query(sql, params)).rows[0]
async function fails(fn) { try { await fn(); return null } catch (e) { await db.exec('rollback').catch(() => {}); return e.message } }

// ── Seed: three tournaments of one group, each with an opposing team ──────────────────────────────────────────────
const OWNER = '00000000-0000-0000-0000-000000000001'
const G = '1000000a-0000-0000-0000-00000000000c'
await db.query('insert into auth.users (id) values ($1)', [OWNER])
await db.query(`insert into public.groups (id, name, kind, created_by) values ($1, 'G', 'team', $2)`, [G, OWNER])
const tour = async (name, startsOn, endsOn, finishedAt = null) => (await one(
  `insert into public.tournaments (group_id, name, kind, format, bracket_size, starts_on, ends_on, finished_at, status)
   values ($1, $2, 'oneshot', 'single_elim', 8, $3, $4, $5, $6) returning id`, [G, name, startsOn, endsOn, finishedAt, finishedAt ? 'finished' : 'planned'])).id
const team = async (t, name, opgg, players) => (await one(
  `insert into public.tournament_teams (tournament_id, group_id, name, opgg_url, players, pool_name) values ($1, $2, $3, $4, $5::jsonb, 'A') returning id`,
  [t, G, name, opgg, JSON.stringify(players)])).id
const roster = [{ riotId: 'Kaito#EUW', role: 'TOP' }, { riotId: 'Rook#EUW', role: 'ADC' }]
// Ended 2026-01-10 → due 2026-07-10.
const OLD = await tour('Old Cup', '2026-01-09', '2026-01-10')
// Ends 2026-12-20 but marked finished on 2026-02-01 (Paris) → due 2026-08-01, not 2027-06-20.
const EARLY = await tour('Early finish', '2026-01-20', '2026-12-20', '2026-02-01T10:00:00+01:00')
// Ends 2026-12-20 → due 2027-06-20.
const RECENT = await tour('Recent', '2026-12-01', '2026-12-20')
const T_OLD = await team(OLD, 'Iron Wolves', 'https://www.op.gg/multisearch/euw?summoners=Kaito%23EUW', roster)
const T_OLD_SITE = await team(OLD, 'Valkyr', 'https://op.gg/', roster)
const T_EARLY = await team(EARLY, 'Mistral', 'https://u.gg/lol/profile/euw1/rook-euw', roster)
const T_RECENT = await team(RECENT, 'Kitsune GG', 'https://www.op.gg/summoners/euw/Kaito-EUW', roster)
const teamRow = (id) => one('select name, pool_name, opgg_url, players from public.tournament_teams where id = $1', [id])

// ── Migration ───────────────────────────────────────────────────────────────────────────────────────────────────────
section('Migration')
let err = await fails(() => db.exec(migration))
check(`${M} applies after every other migration`, err === null, err)
err = await fails(() => db.exec(migration))
check(`${M} re-runs`, err === null, err)

section('Off until enabled')
check('the job does nothing while off', (await one(`select public.run_tournament_roster_purge('2027-12-31') as n`)).n === 0)
check('nothing was cleared', (await teamRow(T_OLD)).players.length === 2)

section('Who may run it')
for (const role of ['anon', 'authenticated']) {
  await db.exec(`set role ${role}`)
  const e = await fails(() => db.query('select public.run_tournament_roster_purge()'))
  await db.exec('reset role')
  check(`${role} cannot run the job`, /permission denied/.test(e ?? ''), e)
}

check('Cyber RP2: the switch is stable, not immutable', (await one(`select provolatile as v from pg_proc where proname = 'tournament_roster_purge_enabled'`)).v === 's')
check('the unused (ends_on, finished_at) index is not created', (await one(`select count(*)::int as n from pg_indexes where indexname = 'tournaments_roster_purge_idx'`)).n === 0)

section('Cyber RP1: a reopened tournament loses its finished_at')
const REOPEN = await tour('Reopened', '2026-01-01', '2026-03-01', '2026-01-15T10:00:00+01:00')
await db.query(`update public.tournaments set status = 'ongoing' where id = $1`, [REOPEN])
check('reopened: finished_at cleared, the purge counts from ends_on', (await one('select finished_at from public.tournaments where id = $1', [REOPEN])).finished_at === null)
await db.query(`update public.tournaments set status = 'finished', finished_at = coalesce(finished_at, '2026-03-02T10:00:00+01:00') where id = $1`, [REOPEN])
check('finished again: the new date', (await one('select finished_at from public.tournaments where id = $1', [REOPEN])).finished_at.toISOString().startsWith('2026-03-02'))
await db.query(`update public.tournaments set name = 'Reopened (renamed)' where id = $1`, [REOPEN])
check('another change of a finished tournament keeps its finished_at', (await one('select finished_at from public.tournaments where id = $1', [REOPEN])).finished_at !== null)
await db.query('delete from public.tournaments where id = $1', [REOPEN])

section('Turned on by ' + ON)
err = await fails(() => db.exec(migrationOn))
check(`${ON} applies`, err === null, err)
err = await fails(() => db.exec(migrationOn))
check(`${ON} re-runs`, err === null, err)
check('the switch answers true, still stable', (await one('select private.tournament_roster_purge_enabled() as on')).on === true
  && (await one(`select provolatile as v from pg_proc where proname = 'tournament_roster_purge_enabled'`)).v === 's')
check('the due day: 6 months after the end', (await one(`select private.tournament_roster_purge_on('2026-01-10', null) as d`)).d.toISOString().slice(0, 10) === '2026-07-10')
check('the day before it is due: nothing', (await one(`select public.run_tournament_roster_purge('2026-07-09') as n`)).n === 0)
check('on the day: the old tournament\'s two teams', (await one(`select public.run_tournament_roster_purge('2026-07-10') as n`)).n === 2)
const old = await teamRow(T_OLD)
check('players emptied, a multisearch link (names players) removed; name and pool kept',
  old.players.length === 0 && old.opgg_url === null && old.name === 'Iron Wolves' && old.pool_name === 'A', JSON.stringify(old))
const site = await teamRow(T_OLD_SITE)
check('a bare site address names nobody: kept', site.players.length === 0 && site.opgg_url === 'https://op.gg/', JSON.stringify(site))
check('finished early: counted from the day it was marked finished', (await one(`select public.run_tournament_roster_purge('2026-08-01') as n`)).n === 1
  && (await teamRow(T_EARLY)).players.length === 0 && (await teamRow(T_EARLY)).opgg_url === null)
check('a recent tournament keeps its rosters', (await one(`select public.run_tournament_roster_purge('2027-06-19') as n`)).n === 0
  && (await teamRow(T_RECENT)).players.length === 2 && (await teamRow(T_RECENT)).opgg_url !== null)
check('then goes too', (await one(`select public.run_tournament_roster_purge('2027-06-20') as n`)).n === 1 && (await teamRow(T_RECENT)).players.length === 0)
check('a second run clears nothing more', (await one(`select public.run_tournament_roster_purge('2030-01-01') as n`)).n === 0)
check('teams, tournaments and their rows stay', (await one('select count(*)::int as n from public.tournament_teams')).n === 4
  && (await one('select count(*)::int as n from public.tournaments')).n === 3)

section('Rollback')
err = await fails(() => db.exec(rollbackOn))
check('the switch rollback applies and re-runs', err === null && (await fails(() => db.exec(rollbackOn))) === null, err)
check('back OFF: the job does nothing', (await one(`select public.run_tournament_roster_purge('2099-01-01') as n`)).n === 0
  && (await one('select private.tournament_roster_purge_enabled() as on')).on === false)
err = await fails(() => db.exec(rollback))
check('the rollback applies', err === null, err)
err = await fails(() => db.exec(rollback))
check('the rollback re-runs', err === null, err)
check('the job and the reopen trigger are gone', (await one(`select count(*)::int as n from pg_proc where proname in ('run_tournament_roster_purge', 'tournament_roster_purge_enabled', 'tournament_roster_purge_on', 'opgg_url_names_players', 'tournament_reopen_clears_finished_at')`)).n === 0
  && (await one(`select count(*)::int as n from pg_trigger where tgname = 'tournaments_reopen_clears_finished_at'`)).n === 0)
err = await fails(() => db.exec(migration))
check('the migration applies again after the rollback', err === null && (await fails(() => db.exec(migrationOn))) === null, err)

console.log(`\n${passes} passed, ${failures} failed`)
process.exit(failures ? 1 : 0)
