#!/usr/bin/env node
/**
 * TC-1 (Cyber, 12/12): end-to-end check of supabase/migrations/20261221100000_trial_close_drops_tryout.sql (a closed
 * trial takes the tryout role away) and its rollback, on a throw-away Postgres (PGlite) rebuilt from every migration of
 * supabase/migrations. Never connects to production.
 *
 * Cases: a rejected trial drops tryout; a kept trial gives sub (proposal « gardé = sub », kept as is until the user
 * confirms); another open trial of the same person keeps the role; a member whose only role is tryout keeps it; a
 * merged guest is left alone; the existing-data cleanup; the rollback (the trigger is gone, roles untouched).
 *
 * Usage: node scripts/test-trial-close-drops-tryout.mjs <folder where @electric-sql/pglite is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const MIGRATION = '20261221100000_trial_close_drops_tryout.sql'
const migration = readFileSync(join(migDir, MIGRATION), 'utf-8')
const rollback = readFileSync(join(repo, 'supabase/rollback/20261221100000_rollback.sql'), 'utf-8')

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${detail}`}`)
  if (!ok) failures++
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f < MIGRATION))

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const U = { owner: id(1), onlyTry: id(2), subTry: id(3), keptMember: id(4), mergedUser: id(5), twoFiles: id(6), assistant: id(7) }
const G = '10000000-0000-0000-0000-000000000001'
const G2 = '10000000-0000-0000-0000-000000000002' // a team group, with the caps (5 starters, 3 subs, 5 tryouts)
await db.query(`insert into auth.users (id) select unnest($1::uuid[])`, [Object.values(U)])
// G is a coaching group (no caps) so that the many trials of the cases fit; G2 checks the caps.
await db.query(`insert into public.groups (id, name, created_by, kind) values ($1, 'Cases', $2, 'coaching')`, [G, U.owner])
await db.query(`insert into public.groups (id, name, created_by) values ($1, 'Team', $2)`, [G2, U.owner])
await db.query(`insert into public.group_members (group_id, user_id, role, display_name, roles) values ($1, $2, 'owner', 'Owner', '{owner}')`, [G2, U.owner])
// G3: a team group where an assistant coach decides the trials (DECISIONS 12/12: « gardé = sub », assistant coach compris).
const G3 = '10000000-0000-0000-0000-000000000003'
await db.query(`insert into public.groups (id, name, created_by) values ($1, 'Assist', $2)`, [G3, U.owner])
await db.query(`insert into public.group_members (group_id, user_id, role, display_name, roles) values ($1, $2, 'owner', 'Owner', '{owner}')`, [G3, U.owner])
await db.query(`insert into public.group_members (group_id, user_id, role, display_name, roles, coach_level) values ($1, $2, 'coach', 'Assistant', '{coach}', 'assistant')`, [G3, U.assistant])
// Roles set at insert, as the older triggers leave them: tryout on an open trial; SubTry is also a sub.
for (const [uid, role, name, roles] of [[U.owner, 'owner', 'Owner', '{owner}'], [U.onlyTry, 'player', 'OnlyTry', '{tryout}'],
  [U.subTry, 'player', 'SubTry', '{sub,tryout}'], [U.keptMember, 'player', 'KeptMember', '{tryout}'], [U.mergedUser, 'player', 'MergedUser', '{starter}'],
  [U.twoFiles, 'player', 'TwoFiles', '{analyst,tryout}']]) {
  await db.query('insert into public.group_members (group_id, user_id, role, display_name, roles) values ($1, $2, $3, $4, $5)', [G, uid, role, name, roles])
}

const guest = async (name, group = G) => (await db.query(
  `insert into public.group_guest_players (group_id, display_name, game_name, tag_line, platform, created_by)
   values ($1, $2, $2, 'EUW', 'EUW1', $3) returning id`, [group, name, U.owner])).rows[0].id
const trial = async (o) => (await db.query(
  `insert into public.trial_candidates (group_id, display_name, role, status, guest_id, user_id, created_by)
   values ($1, $2, $3, $4, $5, $6, $7) returning id`, [o.group ?? G, o.name, o.role ?? 'SUPPORT', o.status ?? 'trialing', o.guestId ?? null, o.userId ?? null, U.owner])).rows[0].id

const gRejected = await guest('Rejected')
const gKept = await guest('Kept')
const gMerged = await guest('Merged')
const gStale = await guest('Stale') // a guest left with tryout by the old behaviour (Gridouu)
const tRejected = await trial({ name: 'Rejected', guestId: gRejected })
const tKept = await trial({ name: 'Kept', guestId: gKept })
// One trial file per guest (trial_candidates_guest_uniq): two open files are a member's.
const tTwoA = await trial({ name: 'TwoFiles', userId: U.twoFiles, role: 'TOP' })
await trial({ name: 'TwoFiles', userId: U.twoFiles, role: 'MID', status: 'invited' })
const tMerged = await trial({ name: 'Merged', guestId: gMerged })
const tStale = await trial({ name: 'Stale', guestId: gStale })
const tOnlyTry = await trial({ name: 'OnlyTry', userId: U.onlyTry })
const tSubTry = await trial({ name: 'SubTry', userId: U.subTry })
const tKeptMember = await trial({ name: 'KeptMember', userId: U.keptMember })

// G2: three sub guests fill the subs, a fourth guest is on trial.
for (const n of ['Sub1', 'Sub2', 'Sub3']) await db.query(`update public.group_guest_players set roles = '{sub}' where id = $1`, [await guest(n, G2)])
const gFull = await guest('KeptWhenFull', G2)
const tFull = await trial({ name: 'KeptWhenFull', guestId: gFull, role: 'ADC', group: G2 })
const gAsKept = await guest('AssistKept', G3)
const tAsKept = await trial({ name: 'AssistKept', guestId: gAsKept, group: G3 })
const gAsRej = await guest('AssistRejected', G3)
const tAsRej = await trial({ name: 'AssistRejected', guestId: gAsRej, group: G3, role: 'MID' })
const memberRolesNow = async (u) => (await db.query('select roles from public.group_members where group_id = $1 and user_id = $2', [G, u])).rows[0].roles
check('setup: member roles as inserted', same(await memberRolesNow(U.onlyTry), ['tryout']) && same(await memberRolesNow(U.subTry), ['sub', 'tryout']), JSON.stringify([await memberRolesNow(U.onlyTry), await memberRolesNow(U.subTry)]))
// A merged guest: merged into a member, its roles must stay as they are.
await db.query(`update public.group_guest_players set merged_user_id = $2, merged_at = now() where id = $1`, [gMerged, U.mergedUser])
// The stale guest's trial is closed before the migration (old behaviour: tryout stays).
await db.query(`update public.trial_candidates set status = 'rejected' where id = $1`, [tStale])

const guestRoles = async (g) => (await db.query('select roles from public.group_guest_players where id = $1', [g])).rows[0].roles
const memberRoles = async (u) => (await db.query('select roles from public.group_members where group_id = $1 and user_id = $2', [G, u])).rows[0].roles
const setStatus = (t, s) => db.query('update public.trial_candidates set status = $2 where id = $1', [t, s])

check('setup: guests on trial hold tryout', same(await guestRoles(gRejected), ['tryout']), JSON.stringify(await guestRoles(gRejected)))
check('setup: the stale guest kept tryout after its trial closed (old behaviour)', same(await guestRoles(gStale), ['tryout']), JSON.stringify(await guestRoles(gStale)))
const mergedBefore = await guestRoles(gMerged)

let err = null
try { await db.exec(migration) } catch (e) { err = e.message }
check('migration applies', err === null, err)
check('existing data: the stale guest lost tryout', same(await guestRoles(gStale), []), JSON.stringify(await guestRoles(gStale)))
err = null
try { await db.exec(migration) } catch (e) { err = e.message }
check('migration is re-runnable', err === null, err)

await setStatus(tRejected, 'rejected')
check('a rejected trial removes tryout (guest)', same(await guestRoles(gRejected), []), JSON.stringify(await guestRoles(gRejected)))

await setStatus(tKept, 'kept')
check('a kept trial gives sub (guest)', same(await guestRoles(gKept), ['sub']), JSON.stringify(await guestRoles(gKept)))

await setStatus(tTwoA, 'rejected')
check('another open trial of the same person keeps tryout', same(await memberRoles(U.twoFiles), ['analyst', 'tryout']), JSON.stringify(await memberRoles(U.twoFiles)))

await setStatus(tOnlyTry, 'rejected')
check('a member whose only role is tryout keeps it (one role at least)', same(await memberRoles(U.onlyTry), ['tryout']), JSON.stringify(await memberRoles(U.onlyTry)))

await setStatus(tSubTry, 'rejected')
check('a sub member on trial, rejected: back to sub', same(await memberRoles(U.subTry), ['sub']), JSON.stringify(await memberRoles(U.subTry)))

await setStatus(tKeptMember, 'kept')
check('a member kept: tryout becomes sub', same(await memberRoles(U.keptMember), ['sub']), JSON.stringify(await memberRoles(U.keptMember)))

// G2 has its 3 subs: a kept trial finds no sub place.
await setStatus(tFull, 'kept')
const fullStatus = (await db.query('select status from public.trial_candidates where id = $1', [tFull])).rows[0].status
check('subs full: a kept trial keeps tryout, the status is saved', same(await guestRoles(gFull), ['tryout']) && fullStatus === 'kept', JSON.stringify([await guestRoles(gFull), fullStatus]))

// The assistant coach decides, through the app's path (a direct update under RLS, can_manage_trials).
async function as(user, sql, params = []) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user])
  await db.exec('set role authenticated')
  try { const r = await db.query(sql, params); return { n: r.affectedRows ?? r.rows.length, error: null } } catch (e) { return { n: 0, error: e.message } } finally {
    await db.exec('reset role')
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`)
  }
}
const aKept = await as(U.assistant, 'update public.trial_candidates set status = $2 where id = $1', [tAsKept, 'kept'])
check('assistant coach keeps a trial: allowed, the guest becomes sub', !aKept.error && aKept.n === 1 && same(await guestRoles(gAsKept), ['sub']), JSON.stringify([aKept, await guestRoles(gAsKept)]))
const aRej = await as(U.assistant, 'update public.trial_candidates set status = $2 where id = $1', [tAsRej, 'rejected'])
check('assistant coach rejects a trial: allowed, tryout removed', !aRej.error && aRej.n === 1 && same(await guestRoles(gAsRej), []), JSON.stringify([aRej, await guestRoles(gAsRej)]))

await setStatus(tMerged, 'rejected')
check('a merged guest is left alone', same(await guestRoles(gMerged), mergedBefore), JSON.stringify(await guestRoles(gMerged)))

// The same status written again changes nothing (no second pass).
await db.query(`update public.group_guest_players set roles = '{tryout}' where id = $1`, [gRejected])
await setStatus(tRejected, 'rejected')
check('re-writing the same status does not fire', same(await guestRoles(gRejected), ['tryout']), JSON.stringify(await guestRoles(gRejected)))

// ── Rollback ─────────────────────────────────────────────────────────────────────────────────────────────────────
err = null
try { await db.exec(rollback) } catch (e) { err = e.message }
check('rollback applies', err === null, err)
const trig = (await db.query(`select count(*)::int n from pg_trigger where tgname = 'trial_candidates_drop_tryout'`)).rows[0].n
const fn = (await db.query(`select count(*)::int n from pg_proc where proname = 'trial_candidates_drop_tryout'`)).rows[0].n
check('rollback: trigger and function are gone', trig === 0 && fn === 0, `${trig} ${fn}`)
check('rollback: roles already changed are kept', same(await guestRoles(gKept), ['sub']) && same(await memberRoles(U.subTry), ['sub']))
const gAfter = await guest('AfterRollback')
const tAfter = await trial({ name: 'AfterRollback', guestId: gAfter })
await setStatus(tAfter, 'rejected')
check('after rollback, a rejected trial keeps tryout (old behaviour)', same(await guestRoles(gAfter), ['tryout']), JSON.stringify(await guestRoles(gAfter)))
err = null
try { await db.exec(rollback) } catch (e) { err = e.message }
check('rollback is re-runnable', err === null, err)

console.log(failures ? `\n${failures} FAILED` : '\nall passed')
process.exit(failures ? 1 : 0)
