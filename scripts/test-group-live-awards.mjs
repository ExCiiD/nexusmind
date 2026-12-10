#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261206200000_group_live_awards.sql (the group's live weekly race, rule
 * cap 4) and its rollback, on a throw-away Postgres (PGlite 0.3.16, PostgreSQL 17) rebuilt from every migration of
 * supabase/migrations. Never connects to production.
 *
 * Usage: node scripts/test-group-live-awards.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const M = '20261206200000_group_live_awards.sql'
const migration = forPglite(readFileSync(join(migDir, M), 'utf-8'))
const rollback = readFileSync(join(repo, 'supabase/rollback/20261206200000_rollback.sql'), 'utf-8')

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${detail}`}`)
  if (!ok) failures++
}
const section = (t) => console.log(`\n── ${t}`)

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f < M))

const one = async (sql, params) => (await db.query(sql, params)).rows[0]
async function as(user, fn) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user])
  await db.exec('set role authenticated')
  try { return await fn() } finally { await db.exec('reset role') }
}
async function asAnon(fn) { await db.exec('set role anon'); try { return await fn() } finally { await db.exec('reset role') } }
async function fails(fn) { try { await fn(); return null } catch (e) { await db.exec('rollback').catch(() => {}); return e.message } }

// ── Seed ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const u = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const OWNER = u(1), P1 = u(2), P2 = u(3), OUTSIDER = u(4), COACH = u(5)
const G = '1000000a-0000-0000-0000-00000000000c', G2 = '20000000-0000-0000-0000-000000000003'
const PA = 'A'.repeat(30), PB = 'B'.repeat(30), PX = 'X'.repeat(30)
for (const id of [OWNER, P1, P2, OUTSIDER, COACH]) await db.query('insert into auth.users (id) values ($1)', [id])
await db.query(`insert into public.groups (id, name, kind, created_by) values ($1, 'G', 'team', $2), ($3, 'G2', 'team', $4)`, [G, OWNER, G2, OUTSIDER])
await db.query(`insert into public.group_members (group_id, user_id, role, display_name) values
  ($1, $2, 'owner', 'Owner'), ($1, $3, 'player', 'P1'), ($1, $4, 'player', 'P2'), ($1, $6, 'coach', 'Coach'),
  ($5, $7, 'owner', 'Out')`, [G, OWNER, P1, P2, G2, COACH, OUTSIDER])
await db.query("update public.group_members set puuid = $1, puuid_status = 'verified' where user_id = $2 and group_id = $3", [PA, P1, G])
await db.query("update public.group_members set puuid = $1, puuid_status = 'verified' where user_id = $2 and group_id = $3", [PB, P2, G])

const week = async (days) => (await one(`select to_char(date_trunc('week', (now() at time zone 'Europe/Paris'))::date - $1::int, 'YYYY-MM-DD') as w`, [days])).w
const current = await week(0), twoAgo = await week(14), future = await week(-7)
const ago = (min) => new Date(Date.now() - min * 60_000).toISOString()
const race = (over = {}) => ({
  mvp: [{ puuid: PA, value: 72.4, games: 4, extra: 'dropped' }, { puuid: PB, value: 61, games: 3 }],
  grinder: [{ puuid: PB, value: 40, games: 6 }],
  addicted: [],
  ...over,
})
const submit = (user, { w = current, roster = [PB, PA], rule = 4, r = race(), at = ago(1) } = {}) =>
  as(user, async () => (await one('select public.submit_live_awards($1::uuid, $2::date, $3::text[], $4, $5::jsonb, $6::timestamptz) as row', [G, w, roster, rule, JSON.stringify(r), at])).row)
const stored = () => one('select race, computed_by, computed_at, rule_version from public.group_live_awards where group_id = $1 and week_key = $2::date', [G, current])
const unthrottle = () => db.query(`update private.live_awards_calls set called_at = now() - interval '2 minutes'`)

// ── 1. Applies after all the others, twice ──────────────────────────────────────────────────────────────────────────
section('Migration')
let err = await fails(() => db.exec(migration))
check(`${M} applies after every other migration`, err === null, err)
err = await fails(() => db.exec(migration))
check(`${M} re-runs`, err === null, err)
check('rule cap raised to 4', (await one('select private.weekly_awards_rule_max() as v')).v === 4)

// ── 2. Writes ───────────────────────────────────────────────────────────────────────────────────────────────────────
section('submit_live_awards')
let row = null
err = await fails(async () => { row = await submit(P1) })
check('a member publishes the current week', err === null && row?.race?.mvp?.length === 2, err ?? JSON.stringify(row))
check('the race is stored rebuilt (puuid, value, games only)', row && !('extra' in row.race.mvp[0]) && row.race.mvp[0].value === 72.4)
check('the coach (not a player) may publish too', (await fails(() => submit(COACH, { at: ago(0) }))) === null)
await unthrottle()
check('an outsider is refused', /NOT_A_MEMBER/.test(await fails(() => submit(OUTSIDER)) ?? ''))
check('anon cannot call it', /permission denied/.test(await fails(() => asAnon(() => db.query('select public.submit_live_awards($1::uuid, $2::date, $3::text[], 4, $4::jsonb, now())', [G, current, [PA, PB], JSON.stringify(race())]))) ?? ''))
check('a week two weeks back is refused', /BAD_WEEK/.test(await fails(() => submit(P1, { w: twoAgo })) ?? ''))
check('a future week is refused', /BAD_WEEK/.test(await fails(() => submit(P1, { w: future })) ?? ''))
check('a rule above the cap is refused', /BAD_RULE/.test(await fails(() => submit(P1, { rule: 5 })) ?? ''))
await unthrottle()
check('a computation 3 h old is refused', /BAD_TIME/.test(await fails(() => submit(P1, { at: ago(180) })) ?? ''))
await unthrottle()
check('a computation 10 min ahead is refused', /BAD_TIME/.test(await fails(() => submit(P1, { at: ago(-10) })) ?? ''))
await unthrottle()
check('another roster is refused', /ROSTER_CHANGED/.test(await fails(() => submit(P1, { roster: [PA] })) ?? ''))
await unthrottle()
check('a ranked outsider is refused', /BAD_RACE/.test(await fails(() => submit(P1, { r: race({ grinder: [{ puuid: PX, value: 1, games: 1 }] }) })) ?? ''))
await unthrottle()
check('a missing award is refused', /BAD_RACE/.test(await fails(() => submit(P1, { r: { mvp: [], grinder: [] } })) ?? ''))
await unthrottle()
check('an extra key is refused', /BAD_RACE/.test(await fails(() => submit(P1, { r: { ...race(), x: [] } })) ?? ''))
await unthrottle()
check('a player twice in a ranking is refused', /BAD_RACE/.test(await fails(() => submit(P1, { r: race({ mvp: [{ puuid: PA, value: 1, games: 1 }, { puuid: PA, value: 2, games: 1 }] }) })) ?? ''))
await unthrottle()
check('21 entries are refused', /BAD_RACE/.test(await fails(() => submit(P1, { r: race({ addicted: Array.from({ length: 21 }, () => ({ puuid: PA, value: 1, games: 1 })) }) })) ?? ''))
await unthrottle()
check('a huge value is refused', /BAD_RACE/.test(await fails(() => submit(P1, { r: race({ grinder: [{ puuid: PA, value: 1e9, games: 1 }] }) })) ?? ''))
check('a direct insert is refused', /permission denied/.test(await fails(() => as(P1, () => db.query(`insert into public.group_live_awards (group_id, week_key, race, roster_puuids, rule_version, computed_at) values ($1, $2::date, '{}', array[$3], 4, now())`, [G, current, PA]))) ?? ''))

// ── 3. The latest computed_at wins ──────────────────────────────────────────────────────────────────────────────────
section('Latest wins, throttle, rules')
await unthrottle()
const before = await stored()
row = await submit(P2, { at: ago(30), r: race({ mvp: [{ puuid: PB, value: 99, games: 3 }] }) })
check('an older computation does not replace the row', row.race.mvp[0].puuid === before.race.mvp[0].puuid && (await stored()).computed_by === before.computed_by)
await unthrottle()
row = await submit(P2, { at: ago(0), r: race({ mvp: [{ puuid: PB, value: 80, games: 3 }] }) })
check('a newer computation replaces it, and is answered', row.race.mvp[0].puuid === PB && (await stored()).computed_by === P2)
row = await submit(P2, { at: new Date(Date.now() + 60_000).toISOString(), r: race({ mvp: [{ puuid: PA, value: 1, games: 3 }] }) })
check('the same member a few seconds later changes nothing (once a minute)', row.race.mvp[0].puuid === PB)
await unthrottle()
row = await submit(P1, { rule: 3, at: new Date(Date.now() + 60_000).toISOString(), r: race({ mvp: [] }) })
check('an older rule never replaces a newer one', row.rule_version === 4 && row.race.mvp.length === 1)

// Cyber LA1: a clock set ahead cannot pin a row.
await unthrottle()
row = await submit(P1, { at: new Date(Date.now() + 4 * 60_000).toISOString(), r: race({ mvp: [{ puuid: PA, value: 99, games: 9 }] }) })
check('LA1: a computed_at ahead is stored as the server time', Date.parse(row.computed_at) <= Date.now() + 1000 && row.race.mvp[0].value === 99, JSON.stringify(row))
await unthrottle()
row = await submit(P2, { at: new Date().toISOString(), r: race({ mvp: [{ puuid: PB, value: 70, games: 3 }] }) })
check('LA1: the next honest computation replaces it', row.race.mvp[0].puuid === PB && (await stored()).computed_by === P2)

// Cyber LA2: the limit holds for a member whose writes are refused, not only for the stored row's author.
await unthrottle()
row = await submit(P1, { at: ago(50), r: race({ mvp: [] }) }) // refused: older than the stored row
row = await submit(P1, { at: new Date().toISOString(), r: race({ mvp: [{ puuid: PA, value: 1, games: 3 }] }) })
check('LA2: a second call within the minute changes nothing, even after a refused write', row.race.mvp[0].puuid === PB && (await stored()).computed_by === P2)
check('LA2: one call row per member, group and week', Number((await one('select count(*)::int as n from private.live_awards_calls where user_id = $1', [P1])).n) === 1)
check('LA2: the bookkeeping is out of reach of clients', /permission denied/.test(await fails(() => as(P1, () => db.query('select 1 from private.live_awards_calls'))) ?? ''))

// ── 4. Reads ────────────────────────────────────────────────────────────────────────────────────────────────────────
section('Reads')
check('a member reads the group row', (await as(P1, () => db.query('select 1 from public.group_live_awards where group_id = $1', [G]))).rows.length === 1)
check('an outsider reads nothing', (await as(OUTSIDER, () => db.query('select 1 from public.group_live_awards'))).rows.length === 0)
check('anon reads nothing', /permission denied/.test(await fails(() => asAnon(() => db.query('select 1 from public.group_live_awards'))) ?? ''))

// ── 5. Rollback ─────────────────────────────────────────────────────────────────────────────────────────────────────
section('Rollback')
err = await fails(() => db.exec(rollback))
check('rollback applies', err === null, err)
err = await fails(() => db.exec(rollback))
check('rollback re-runs', err === null, err)
check('the table is gone', (await one(`select to_regclass('public.group_live_awards') as t`)).t === null)
check('the call bookkeeping is gone', (await one(`select to_regclass('private.live_awards_calls') as t`)).t === null)
check('the rule cap is back to 3', (await one('select private.weekly_awards_rule_max() as v')).v === 3)
err = await fails(() => db.exec(migration))
check('the migration applies again after the rollback', err === null, err)

console.log(`\n${failures === 0 ? 'ALL PASS' : `${failures} FAILURE(S)`}`)
process.exit(failures === 0 ? 0 : 1)
