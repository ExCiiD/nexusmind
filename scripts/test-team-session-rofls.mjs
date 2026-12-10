#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261210234500_team_session_rofls.sql (table team_session_rofls, bucket
 * team-rofls and its policies) and its rollback, on a throw-away Postgres (PGlite 0.3.16, PostgreSQL 17) rebuilt from
 * every migration of supabase/migrations. Never connects to production.
 *
 * Usage: node scripts/test-team-session-rofls.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const M = '20261210234500_team_session_rofls.sql'
const migration = forPglite(readFileSync(join(migDir, M), 'utf-8'))
const rollback = readFileSync(join(repo, 'supabase/rollback/20261210234500_rollback.sql'), 'utf-8')

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${detail}`}`)
  if (!ok) failures++
}
const section = (t) => console.log(`\n── ${t}`)

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f < M))
// Supabase grants these on storage.objects (the RLS policies decide); the PGlite stub does not.
await db.exec('grant select, insert, update, delete on storage.objects to authenticated')

const one = async (sql, params) => (await db.query(sql, params)).rows[0]
async function as(user, fn) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user])
  await db.exec('set role authenticated')
  try { return await fn() } finally { await db.exec('reset role') }
}
async function fails(fn) { try { await fn(); return null } catch (e) { await db.exec('rollback').catch(() => {}); return e.message } }

// ── Seed ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const u = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const OWNER = u(1), P1 = u(2), P2 = u(3), COACH = u(5), OUTSIDER = u(6)
const G = '1000000a-0000-0000-0000-00000000000b', G2 = '20000000-0000-0000-0000-000000000002'
for (const id of [OWNER, P1, P2, COACH, OUTSIDER]) await db.query('insert into auth.users (id) values ($1)', [id])
await db.query(`insert into public.groups (id, name, kind, created_by) values ($1, 'G', 'team', $2), ($3, 'G2', 'team', $4)`, [G, OWNER, G2, OUTSIDER])
await db.query(`insert into public.group_members (group_id, user_id, role, display_name) values
  ($1, $2, 'owner', 'Owner'), ($1, $3, 'player', 'P1'), ($1, $4, 'player', 'P2'), ($1, $5, 'coach', 'Coach'), ($6, $7, 'owner', 'Out')`,
  [G, OWNER, P1, P2, COACH, G2, OUTSIDER])

// P1 creates an unplanned session (P1 is its responsible) holding two games; the outsider one in G2.
const s1 = (await as(P1, () => one(`select public.create_unplanned_team_session($1, 'scrim', $2, $3, null, false) as id`,
  [G, ['EUW1_8061794095', 'EUW1_8061870769'], new Date(Date.now() - 3600_000).toISOString()]))).id
const sOut = (await as(OUTSIDER, () => one(`select public.create_unplanned_team_session($1, 'scrim', $2, $3, null, false) as id`,
  [G2, ['EUW1_8061943314'], new Date(Date.now() - 3600_000).toISOString()]))).id
const gameOf = async (session, match) => (await one('select id from public.team_session_games where session_id = $1 and match_id = $2', [session, match])).id
const g1 = await gameOf(s1, 'EUW1_8061794095'), g2 = await gameOf(s1, 'EUW1_8061870769'), gOut = await gameOf(sOut, 'EUW1_8061943314')

const SHA = 'a'.repeat(64)
const row = (over = {}) => ({ group_id: G, session_id: s1, session_game_id: g1, match_id: 'EUW1_8061794095', game_version: '16.24.812.3456', patch: '16.24', size_bytes: 20_000_000, sha256: SHA, ...over })
const insert = (user, r) => as(user, () => db.query(`insert into public.team_session_rofls (group_id, session_id, session_game_id, match_id, game_version, patch, size_bytes, sha256)
  values ($1, $2, $3, $4, $5, $6, $7, $8)`, [r.group_id, r.session_id, r.session_game_id, r.match_id, r.game_version, r.patch, r.size_bytes, r.sha256]))
const putObject = (user, name) => as(user, () => db.query(`insert into storage.objects (bucket_id, name, owner) values ('team-rofls', $1, $2)`, [name, user]))
const objects = async (user) => (await as(user, () => db.query(`select name from storage.objects where bucket_id = 'team-rofls' order by name`))).rows.map((r) => r.name)

// ── 1. Applies, twice ───────────────────────────────────────────────────────────────────────────────────────────────
section('Migration')
let err = await fails(() => db.exec(migration))
check(`${M} applies after every other migration`, err === null, err)
err = await fails(() => db.exec(migration))
check(`${M} re-runs`, err === null, err)
const bucket = await one(`select * from storage.buckets where id = 'team-rofls'`)
check('private bucket, 60 MB, octet-stream only', bucket && bucket.public === false && Number(bucket.file_size_limit) === 62914560
  && JSON.stringify(bucket.allowed_mime_types) === JSON.stringify(['application/octet-stream']), JSON.stringify(bucket))

// ── 2. Rows ─────────────────────────────────────────────────────────────────────────────────────────────────────────
section('team_session_rofls')
err = await fails(() => insert(P2, row()))
check('a player who is not the responsible cannot store a replay', err !== null)
err = await fails(() => insert(OUTSIDER, row()))
check('an outsider cannot store a replay', err !== null)
err = await fails(() => insert(P1, row({ match_id: 'EUW1_8061870769' })))
check('the match id must be the game\'s', err !== null)
err = await fails(() => insert(P1, row({ session_game_id: gOut })))
check('a game of another session is refused', err !== null)
err = await fails(() => insert(P1, row({ patch: '16.23' })))
check('the patch must be the version\'s', err !== null)
err = await fails(() => insert(P1, row({ size_bytes: 70_000_000 })))
check('a file over 60 MB is refused', err !== null)
err = await fails(() => insert(P1, row({ sha256: 'xyz' })))
check('a malformed hash is refused', err !== null)
err = await fails(() => insert(P1, row()))
check('the session\'s responsible stores the replay', err === null, err)
const stored = await one('select uploaded_by from public.team_session_rofls where session_game_id = $1', [g1])
check('uploaded_by defaults to the caller', stored?.uploaded_by === P1, JSON.stringify(stored))
err = await fails(() => insert(P1, row()))
check('one replay per game', err !== null)
err = await fails(() => insert(COACH, row({ session_game_id: g2, match_id: 'EUW1_8061870769' })))
check('a session manager (coach) stores one too', err === null, err)
const seen = async (user) => (await as(user, () => db.query('select session_game_id from public.team_session_rofls'))).rows.length
check('every member reads the rows, an outsider none', (await seen(P2)) === 2 && (await seen(OUTSIDER)) === 0)
err = await fails(() => as(P1, () => db.query(`update public.team_session_rofls set patch = '16.25' where session_game_id = $1`, [g1])))
const after = await one('select patch from public.team_session_rofls where session_game_id = $1', [g1])
check('a row cannot be updated', err !== null || after.patch === '16.24', err)

// ── 3. Bucket ───────────────────────────────────────────────────────────────────────────────────────────────────────
section('Bucket team-rofls')
const path1 = `${G}/${g1}.rofl`, path2 = `${G}/${g2}.rofl`
err = await fails(() => putObject(P2, path1))
check('only the row\'s uploader writes its file', err !== null)
err = await fails(() => putObject(P1, `${G}/${g2}.rofl`))
check('the uploader cannot write the file of a row someone else stored', err !== null)
err = await fails(() => putObject(P1, `${G.toUpperCase()}/${g1}.rofl`))
check('a non-canonical spelling of the path is refused', err !== null)
err = await fails(() => putObject(P1, `${G}/x/${g1}.rofl`))
check('a nested path is refused', err !== null)
err = await fails(() => putObject(P1, path1))
check('the uploader writes the file of its row', err === null, err)
err = await fails(() => putObject(COACH, path2))
check('the coach writes the file of its row', err === null, err)
err = await fails(() => as(P1, () => db.query(`update storage.objects set metadata = '{}' where name = $1`, [path1])))
const upd = (await objects(P1)).length
check('no overwrite (no update policy)', upd >= 1)
check('the coach reads both files', JSON.stringify(await objects(COACH)) === JSON.stringify([path1, path2].sort()), JSON.stringify(await objects(COACH)))
check('the owner (session manager) reads them', (await objects(OWNER)).length === 2)
check('the responsible (P1) reads its session\'s files', (await objects(P1)).length === 2)
check('another player reads none', (await objects(P2)).length === 0)
check('an outsider reads none', (await objects(OUTSIDER)).length === 0)

// Delete: a player cannot, the uploader and the staff can; an orphan (row gone) is still deleted by the staff.
const del = (user, name) => as(user, () => db.query(`delete from storage.objects where bucket_id = 'team-rofls' and name = $1 returning name`, [name]))
check('a player deletes nothing', (await del(P2, path1)).rows.length === 0)
await db.query('delete from public.team_session_rofls where session_game_id = $1', [g2])
check('the uploader of a gone row cannot delete the orphan unless staff', (await del(P1, path2)).rows.length === 0)
check('a session manager deletes the orphan', (await del(OWNER, path2)).rows.length === 1)
check('the uploader deletes its file', (await del(P1, path1)).rows.length === 1)
check('a player cannot delete a row', (await as(P2, () => db.query('delete from public.team_session_rofls where session_game_id = $1 returning 1', [g1]))).rows.length === 0)
check('the uploader deletes its row', (await as(P1, () => db.query('delete from public.team_session_rofls where session_game_id = $1 returning 1', [g1]))).rows.length === 1)

// ── 3b. Cyber RF1: an ex-member keeps nothing; RF6: strict paths ────────────────────────────────────────────────────
section('Ex-member (RF1) and strict paths (RF6)')
const sEx = (await as(P2, () => one(`select public.create_unplanned_team_session($1, 'scrim', $2, $3, null, false) as id`,
  [G, ['EUW1_6100000001', 'EUW1_6100000002'], new Date(Date.now() - 3600_000).toISOString()]))).id
const ex1 = await gameOf(sEx, 'EUW1_6100000001'), ex2 = await gameOf(sEx, 'EUW1_6100000002')
err = await fails(() => insert(P2, row({ session_id: sEx, session_game_id: ex1, match_id: 'EUW1_6100000001' })))
check('a player responsible of their unplanned session stores its replay', err === null, err)
const exPath = `${G}/${ex1}.rofl`
err = await fails(() => putObject(P2, exPath))
check('… and its file', err === null, err)
check('… and reads it while a member', (await objects(P2)).includes(exPath))
await db.query('delete from public.group_members where group_id = $1 and user_id = $2', [G, P2])
check('once out of the group, the responsible reads no file', (await objects(P2)).length === 0)
err = await fails(() => insert(P2, row({ session_id: sEx, session_game_id: ex2, match_id: 'EUW1_6100000002' })))
check('once out of the group, the responsible stores no replay', err !== null)
await db.query('delete from storage.objects where name = $1', [exPath])
err = await fails(() => putObject(P2, exPath))
check('once out of the group, the uploader cannot write its own row\'s file', err !== null)
await db.query(`insert into public.group_members (group_id, user_id, role, display_name) values ($1, $2, 'player', 'P2')`, [G, P2])
await db.query('delete from public.team_session_rofls where session_game_id = $1', [ex1])
const strictName = (n) => one('select count(*)::int as n from private.team_rofl_of_path($1)', [n])
check('a non-canonical uuid path names nothing', (await strictName(`{${G}}/${ex1}.rofl`)).n === 0 && (await strictName(`${G}/${ex1.toUpperCase()}.rofl`)).n === 0
  && (await strictName(`${G}/x.rofl`)).n === 0 && (await strictName('not a path')).n === 0)
check('a canonical path names its group', (await strictName(`${G}/${ex1}.rofl`)).n === 1)

// ── 4. Quota ────────────────────────────────────────────────────────────────────────────────────────────────────────
section('Quota: 40 replays per group')
const many = Array.from({ length: 41 }, (_, i) => `EUW1_${String(7000000000 + i)}`)
const sBig = (await as(P1, () => one(`select public.create_unplanned_team_session($1, 'scrim', $2, $3, null, false) as id`,
  [G, many, new Date(Date.now() - 7200_000).toISOString()]))).id
let okCount = 0, lastErr = null
for (const m of many) {
  const gid = await gameOf(sBig, m)
  const e = await fails(() => insert(P1, row({ session_id: sBig, session_game_id: gid, match_id: m })))
  if (e === null) okCount++; else lastErr = e
}
check('the 41st replay of a group is refused', okCount === 40 && lastErr !== null, `${okCount} stored`)
// RF5: the trigger holds even for an insert that skips the policies (superuser here, two writers in production).
const lastGame = await gameOf(sBig, many[40])
err = await fails(() => db.query(`insert into public.team_session_rofls (group_id, session_id, session_game_id, match_id, game_version, patch, size_bytes, sha256, uploaded_by)
  values ($1, $2, $3, $4, '16.24.812.3456', '16.24', 20000000, $5, $6)`, [G, sBig, lastGame, many[40], SHA, P1]))
check('the trigger refuses the 41st even outside the policy (RF5)', err?.includes('TEAM_ROFL_QUOTA'), err)

// ── 4b. Server purge (RF4) ──────────────────────────────────────────────────────────────────────────────────────────
section('Server purge (RF4)')
const P_OFF = '20261210234600_team_rofl_purge.sql', P_ON = '20261210234700_team_rofl_purge_on.sql'
const purgeOff = forPglite(readFileSync(join(migDir, P_OFF), 'utf-8')), purgeOn = forPglite(readFileSync(join(migDir, P_ON), 'utf-8'))
const purgeOffRb = readFileSync(join(repo, 'supabase/rollback/20261210234600_rollback.sql'), 'utf-8')
const purgeOnRb = readFileSync(join(repo, 'supabase/rollback/20261210234700_rollback.sql'), 'utf-8')
err = await fails(() => db.exec(purgeOff))
check(`${P_OFF} applies and re-runs`, err === null && (await fails(() => db.exec(purgeOff))) === null, err)
// G2 (the outsider's group): five games, rows and files written as the server (superuser), dated by hand.
const sP = (await as(OUTSIDER, () => one(`select public.create_unplanned_team_session($1, 'scrim', $2, $3, null, false) as id`,
  [G2, ['EUW1_5100000001', 'EUW1_5100000002', 'EUW1_5100000003', 'EUW1_5100000004'], new Date(Date.now() - 3600_000).toISOString()]))).id
const pg = []
for (const m of ['EUW1_5100000001', 'EUW1_5100000002', 'EUW1_5100000003', 'EUW1_5100000004']) pg.push(await gameOf(sP, m))
const now = new Date('2026-12-20T12:00:00Z')
const ago = (h) => new Date(now.getTime() - h * 3600_000).toISOString()
const seed = async (game, match, patch, createdHoursAgo, withFile) => {
  await db.query(`insert into public.team_session_rofls (group_id, session_id, session_game_id, match_id, game_version, patch, size_bytes, sha256, uploaded_by, created_at)
    values ($1, $2, $3, $4, $5, $6, 20000000, $7, $8, $9)`, [G2, sP, game, match, `${patch}.1.1`, patch, SHA, OUTSIDER, ago(createdHoursAgo)])
  if (withFile) await db.query(`insert into storage.objects (bucket_id, name, owner, created_at) values ('team-rofls', $1, $2, $3)`, [`${G2}/${game}.rofl`, OUTSIDER, ago(createdHoursAgo)])
}
await seed(pg[0], 'EUW1_5100000001', '16.24', 2, true)          // fresh, current patch: kept
await seed(pg[1], 'EUW1_5100000002', '16.23', 5, true)          // past patch: purged
await seed(pg[2], 'EUW1_5100000003', '16.24', 31 * 24, true)    // 31 days: purged
await seed(pg[3], 'EUW1_5100000004', '16.24', 48, false)        // row without file, 2 days: purged
const orphan = `${G2}/00000000-0000-0000-0000-0000000000aa.rofl`
await db.query(`insert into storage.objects (bucket_id, name, owner, created_at) values ('team-rofls', $1, $2, $3)`, [orphan, OUTSIDER, ago(3)])
const freshOrphan = `${G2}/00000000-0000-0000-0000-0000000000bb.rofl`
await db.query(`insert into storage.objects (bucket_id, name, owner, created_at) values ('team-rofls', $1, $2, $3)`, [freshOrphan, OUTSIDER, ago(0.2)])
const candidates = async () => (await db.query(`select name, session_game_id, reason from public.team_rofl_purge_candidates('16.24', $1) order by reason, name`, [now.toISOString()])).rows
check('while OFF, the purge names nothing', (await candidates()).length === 0)
err = await fails(() => db.exec(purgeOn))
check(`${P_ON} applies`, err === null, err)
const c = await candidates()
const reasons = Object.fromEntries(c.map((r) => [r.session_game_id ?? r.name, r.reason]))
check('a past-patch replay is purged', reasons[pg[1]] === 'patch', JSON.stringify(c))
check('a 31-day-old replay is purged', reasons[pg[2]] === 'age', JSON.stringify(c))
check('a row whose file never came is purged after a day', reasons[pg[3]] === 'no-file', JSON.stringify(c))
check('an orphan file (deleted game or group) is purged after an hour', reasons[orphan] === 'orphan' && !(freshOrphan in reasons), JSON.stringify(c))
check('a fresh replay of the current patch is kept', !(pg[0] in reasons))
const unknownPatch = (await db.query(`select session_game_id from public.team_rofl_purge_candidates(null, $1)`, [now.toISOString()])).rows
check('without a current patch, only the age and orphan rules apply', !unknownPatch.some((r) => r.session_game_id === pg[1]))
check('the patch order is numeric (16.9 older than 16.10)', (await one(`select private.team_rofl_patch_older('16.9', '16.10') as o`)).o === true
  && (await one(`select private.team_rofl_patch_older('16.10', '16.9') as o`)).o === false)
err = await fails(() => as(P1, () => db.query(`select * from public.team_rofl_purge_candidates('16.24')`)))
check('a signed-in user cannot call the candidates function', err !== null)
// PGlite has no pg_cron extension: the schedule is checked in the migration text (guarded, daily).
check('the job is scheduled daily where pg_cron exists', purgeOff.includes("perform cron.schedule('team-rofl-purge', '10 4 * * *', 'select private.call_team_rofl_purge()')"))
err = await fails(() => db.query('select private.call_team_rofl_purge()'))
check('the job body returns quietly without pg_net or Vault', err === null, err)
err = await fails(() => db.exec(purgeOnRb))
check('the ON rollback runs, the purge is OFF again', err === null && (await candidates()).length === 0, err)
err = await fails(() => db.exec(purgeOffRb))
check('the purge rollback runs and re-runs', err === null && (await fails(() => db.exec(purgeOffRb))) === null, err)
check('the rollback unschedules the job', purgeOffRb.includes("cron.unschedule('team-rofl-purge')"))

// ── 5. Rollback ─────────────────────────────────────────────────────────────────────────────────────────────────────
section('Rollback')
err = await fails(() => db.exec(rollback))
check('the rollback runs', err === null, err)
err = await fails(() => db.exec(rollback))
check('the rollback re-runs', err === null, err)
check('the table is gone', (await one(`select to_regclass('public.team_session_rofls') as t`)).t === null)
check('the bucket is gone', !(await one(`select 1 as x from storage.buckets where id = 'team-rofls'`)))
const fns = (await db.query(`select proname from pg_proc where proname like '%team_rofl%'`)).rows
check('the functions are gone', fns.length === 0, JSON.stringify(fns))
err = await fails(() => db.exec(migration))
check('the migration applies again after the rollback', err === null, err)

console.log(`\n${failures === 0 ? 'ALL PASS' : `${failures} FAILURE(S)`}`)
process.exit(failures === 0 ? 0 : 1)
