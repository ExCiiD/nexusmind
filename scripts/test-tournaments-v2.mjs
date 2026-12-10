#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261206000000_tournaments_v2.sql (Tournois v2: drafts, team_count and the
 * derived bracket_size, bo_by_phase, import_source, save_tournament) and its rollback, on a throw-away Postgres
 * (PGlite 0.3.16, PostgreSQL 17) rebuilt from every migration of supabase/migrations. Never connects to production.
 *
 * Usage: node scripts/test-tournaments-v2.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const M = '20261206000000_tournaments_v2.sql'
const migration = forPglite(readFileSync(join(migDir, M), 'utf-8'))
const rollback = readFileSync(join(repo, 'supabase/rollback/20261206000000_rollback.sql'), 'utf-8')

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
async function as(user, fn) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user])
  await db.exec('set role authenticated')
  try { return await fn() } finally { await db.exec('reset role') }
}
const code = async (fn) => { const e = await fails(fn); return e ? (e.match(/[A-Z_]{5,}/)?.[0] ?? e) : 'OK' }

// ── Seed (before the migration: Lot 26 rows must survive it) ────────────────────────────────────────────────────────
const u = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const OWNER = u(1), MANAGER = u(2), HEAD = u(3), ASSIST = u(4), PLAYER = u(5), OUTSIDER = u(6)
const G = '1000000a-0000-0000-0000-00000000000c', G2 = '20000000-0000-0000-0000-000000000003'
for (const id of [OWNER, MANAGER, HEAD, ASSIST, PLAYER, OUTSIDER]) await db.query('insert into auth.users (id) values ($1)', [id])
await db.query(`insert into public.groups (id, name, kind, created_by) values ($1, 'G', 'team', $2), ($3, 'G2', 'team', $4)`, [G, OWNER, G2, OUTSIDER])
const member = (g, user, roles) => db.query(`insert into public.group_members (group_id, user_id, role, display_name, roles) values ($1, $2, 'player', 'x', $3::text[])`, [g, user, roles])
await member(G, OWNER, ['owner'])
await member(G, MANAGER, ['manager'])
await member(G, HEAD, ['coach'])
await member(G, ASSIST, ['coach'])
await db.query(`update public.group_members set coach_level = 'head' where group_id = $1 and user_id = $2`, [G, HEAD])
await db.query(`update public.group_members set coach_level = 'assistant' where group_id = $1 and user_id = $2`, [G, ASSIST])
await member(G, PLAYER, ['starter'])
await member(G2, OUTSIDER, ['owner'])

const save = (user, p, id = null, g = G) => as(user, async () => (await one('select public.save_tournament($1, $2, $3::jsonb) as id', [g, id, JSON.stringify(p)])).id)
const row = (id) => one('select * from public.tournaments where id = $1', [id])
const base = { name: 'Ligue Nova', kind: 'regular', starts_on: '2026-12-07', ends_on: '2027-02-14' }
const legacyRegular = { ...base, format: 'pools_double', bracket_size: 8, games_per_week: 1, default_bo: 'bo3', reminder_weekday: 1, reminder_hour: 10 }
const LEGACY = await save(MANAGER, legacyRegular)
const LEGACY_ONESHOT = await save(OWNER, { name: 'Nova Open', kind: 'oneshot', format: 'single_elim', bracket_size: 16, starts_on: '2026-12-12', ends_on: '2026-12-13', default_bo: 'bo1' })
check('Lot 26: a draft regular (no format) is refused before v2', (await code(() => save(OWNER, base))) === 'INVALID')

// ── Migration ───────────────────────────────────────────────────────────────────────────────────────────────────────
section('Migration')
let err = await fails(() => db.exec(migration))
check(`${M} applies after every other migration`, err === null, err)
err = await fails(() => db.exec(migration))
check(`${M} re-runs`, err === null, err)
const legacy = await row(LEGACY)
check('a Lot 26 row keeps its values', legacy.format === 'pools_double' && legacy.bracket_size === 8 && legacy.default_bo === 'bo3'
  && legacy.reminder_weekday === 1 && legacy.team_count === null && legacy.bo_by_phase === null && legacy.import_source === null, JSON.stringify(legacy))
const checks = (await one(`select count(*)::int as n from pg_constraint where conrelid = 'public.tournaments'::regclass and contype = 'c' and conname like 'tournaments_v2_%'`)).n
check('seven named v2 checks, the old ones on format / bracket_size / reminder gone', checks === 7
  && (await one(`select count(*)::int as n from pg_constraint where conrelid = 'public.tournaments'::regclass and contype = 'c'
    and conname not like 'tournaments_v2_%' and (pg_get_constraintdef(oid) ~ '\\mformat\\M' or pg_get_constraintdef(oid) ~ 'games_per_week IS NOT NULL')`)).n === 0)

// ── Drafts ──────────────────────────────────────────────────────────────────────────────────────────────────────────
section('Drafts (name, dates, kind only)')
const D1 = await save(MANAGER, base).catch((e) => e.message)
const d1 = await row(D1).catch(() => null)
check('a regular draft is saved', !!d1 && d1.format === null && d1.bracket_size === null && d1.games_per_week === null && d1.reminder_weekday === null, String(D1))
const D2 = await save(HEAD, { name: 'Cup du dimanche', kind: 'oneshot', starts_on: '2026-12-13', ends_on: '2026-12-13' }).catch((e) => e.message)
check('a one-shot draft is saved (head coach)', !!(await row(D2).catch(() => null)), String(D2))
check('the name is still required', (await code(() => save(OWNER, { ...base, name: ' ' }))) === 'INVALID')
check('the kind is still required', (await code(() => save(OWNER, { ...base, kind: null }))) === 'INVALID')
check('the dates are still required', (await code(() => save(OWNER, { ...base, ends_on: null }))) === 'INVALID')
check('ends before it starts → INVALID', (await code(() => save(OWNER, { ...base, ends_on: '2026-12-01' }))) === 'INVALID')
check('a reminder day without an hour → INVALID', (await code(() => save(OWNER, { ...base, reminder_weekday: 3 }))) === 'INVALID')
check('an unknown format → INVALID', (await code(() => save(OWNER, { ...base, format: 'swiss' }))) === 'INVALID')

// ── Team count and bracket size ─────────────────────────────────────────────────────────────────────────────────────
section('team_count → bracket_size')
const sized = async (format, n, sent = null) => {
  const id = await save(OWNER, { ...base, format, team_count: n, bracket_size: sent })
  const r = await row(id)
  return [r.team_count, r.bracket_size]
}
check('5 teams, double elimination → bracket of 8', JSON.stringify(await sized('double_elim', 5)) === '[5,8]')
check('3 teams, single elimination → bracket of 4', JSON.stringify(await sized('single_elim', 3)) === '[3,4]')
check('2 teams → bracket of 2', JSON.stringify(await sized('single_elim', 2)) === '[2,2]')
check('9 teams, pools → bracket of 16 (a sent size is ignored)', JSON.stringify(await sized('pools_single', 9, 4)) === '[9,16]')
check('128 teams → 128', JSON.stringify(await sized('single_elim', 128)) === '[128,128]')
check('a league keeps its team count, no bracket', JSON.stringify(await sized('league', 7)) === '[7,null]')
check('a team count without a format: kept, no bracket', JSON.stringify(await sized(null, 6)) === '[6,null]')
check('1 team → INVALID', (await code(() => save(OWNER, { ...base, format: 'single_elim', team_count: 1 }))) === 'INVALID')
check('129 teams → INVALID', (await code(() => save(OWNER, { ...base, format: 'single_elim', team_count: 129 }))) === 'INVALID')
check('a text team count → INVALID', (await code(() => save(OWNER, { ...base, format: 'single_elim', team_count: 'many' }))) === 'INVALID')
check('a bracket size not a power of 2 (no team count) → INVALID', (await code(() => save(OWNER, { ...base, format: 'single_elim', bracket_size: 6 }))) === 'INVALID')
check('a format without team count nor size: a draft, accepted', (await code(() => save(OWNER, { ...base, format: 'double_elim' }))) === 'OK')

// ── BO by phase ─────────────────────────────────────────────────────────────────────────────────────────────────────
section('bo_by_phase')
const BO = await save(OWNER, { ...base, format: 'pools_double', team_count: 6, bo_by_phase: { pool: 'bo1', bracket: 'bo3', final: 'bo5', grand_final: 'bo5' } })
const bo = await row(BO)
check('stored, and default_bo follows the bracket', bo.bo_by_phase.pool === 'bo1' && bo.bo_by_phase.grand_final === 'bo5' && bo.default_bo === 'bo3', JSON.stringify(bo))
check('an unknown phase → INVALID', (await code(() => save(OWNER, { ...base, bo_by_phase: { quarter: 'bo3' } }))) === 'INVALID')
check('a BO7 → INVALID', (await code(() => save(OWNER, { ...base, bo_by_phase: { final: 'bo7' } }))) === 'INVALID')
check('a number → INVALID', (await code(() => save(OWNER, { ...base, bo_by_phase: { final: 5 } }))) === 'INVALID')
check('an array → INVALID', (await code(() => save(OWNER, { ...base, bo_by_phase: ['bo1'] }))) === 'INVALID')
check('an empty map is accepted', (await code(() => save(OWNER, { ...base, bo_by_phase: {} }))) === 'OK')
check('default_bo sent wins over the map', (await row(await save(OWNER, { ...base, default_bo: 'bo1', bo_by_phase: { bracket: 'bo5' } }))).default_bo === 'bo1')

// ── Import source (seam only) ───────────────────────────────────────────────────────────────────────────────────────
section('import_source')
const IMP = await save(OWNER, { ...base, import_source: { provider: 'toornament', url: 'https://play.toornament.com/fr/tournaments/123/', external_id: '123' } })
check('a Toornament source is stored', (await row(IMP)).import_source.provider === 'toornament')
check('a Leamateur source is stored', (await code(() => save(OWNER, { ...base, import_source: { provider: 'leamateur', url: 'https://lol.leamateur.pro/tournaments/21', external_id: '21-139-2132' } }))) === 'OK')
check('an http address → INVALID', (await code(() => save(OWNER, { ...base, import_source: { provider: 'toornament', url: 'http://x.example' } }))) === 'INVALID')
check('a javascript: address → INVALID', (await code(() => save(OWNER, { ...base, import_source: { provider: 'other', url: 'javascript:alert(1)' } }))) === 'INVALID')
check('an unknown provider → INVALID', (await code(() => save(OWNER, { ...base, import_source: { provider: 'evil' } }))) === 'INVALID')
check('an extra key → INVALID', (await code(() => save(OWNER, { ...base, import_source: { provider: 'other', token: 'x' } }))) === 'INVALID')
check('a bad external id → INVALID', (await code(() => save(OWNER, { ...base, import_source: { provider: 'other', external_id: '../x' } }))) === 'INVALID')
check('a 301-char address → INVALID', (await code(() => save(OWNER, { ...base, import_source: { provider: 'other', url: `https://${'a'.repeat(293)}` } }))) === 'INVALID')

// ── Editing ─────────────────────────────────────────────────────────────────────────────────────────────────────────
section('Editing (completing a draft, old clients)')
await save(MANAGER, { ...base, format: 'double_elim', team_count: 7, bo_by_phase: { bracket: 'bo3', final: 'bo5' }, games_per_week: 2, reminder_weekday: 4, reminder_hour: 18, status: 'ongoing' }, D1)
const done = await row(D1)
check('the draft is completed', done.format === 'double_elim' && done.bracket_size === 8 && done.team_count === 7 && done.reminder_hour === 18 && done.status === 'ongoing', JSON.stringify(done))
// A Lot 26 client: no team_count / bo_by_phase / import_source keys.
await save(MANAGER, { ...base, format: 'double_elim', bracket_size: 4, games_per_week: 2, default_bo: 'bo3', reminder_weekday: 4, reminder_hour: 18, status: 'ongoing' }, D1)
const old = await row(D1)
check('an old client keeps team_count and bo_by_phase, and the size follows the team count', old.team_count === 7 && old.bo_by_phase?.final === 'bo5' && old.bracket_size === 8, JSON.stringify(old))
await save(MANAGER, { ...base, format: 'double_elim', team_count: null, bracket_size: 16, bo_by_phase: null, import_source: null }, D1)
const cleared = await row(D1)
check('sending null clears them (the size then comes from the payload)', cleared.team_count === null && cleared.bo_by_phase === null && cleared.bracket_size === 16, JSON.stringify(cleared))
await save(MANAGER, { ...base }, D1)
check('back to a draft: format and size cleared', (await row(D1)).format === null && (await row(D1)).bracket_size === null)
await save(OWNER, { name: 'Nova Open', kind: 'oneshot', format: 'single_elim', bracket_size: 16, starts_on: '2026-12-12', ends_on: '2026-12-13', default_bo: 'bo1' }, LEGACY_ONESHOT)
check('a Lot 26 one-shot re-saved the old way is unchanged', (await row(LEGACY_ONESHOT)).bracket_size === 16 && (await row(LEGACY_ONESHOT)).default_bo === 'bo1')

// ── Rights ──────────────────────────────────────────────────────────────────────────────────────────────────────────
section('Rights')
check('a player → FORBIDDEN', (await code(() => save(PLAYER, base))) === 'FORBIDDEN')
check('an assistant coach → FORBIDDEN', (await code(() => save(ASSIST, base))) === 'FORBIDDEN')
check('another group\'s owner → FORBIDDEN', (await code(() => save(OUTSIDER, base))) === 'FORBIDDEN')
check('another group\'s owner cannot edit ours', (await code(() => save(OUTSIDER, base, D1, G2))) === 'NOT_FOUND')
const seen = await as(PLAYER, async () => (await db.query('select team_count, bo_by_phase, import_source from public.tournaments where id = $1', [BO])).rows.length)
check('a member reads the new columns', seen === 1)
const hidden = await as(OUTSIDER, async () => (await db.query('select id from public.tournaments where group_id = $1', [G])).rows.length)
check('an outsider reads nothing', hidden === 0)
check('no direct write for a manager', (await code(() => as(MANAGER, () => db.query('update public.tournaments set team_count = 4 where id = $1', [BO])))) !== 'OK')

// ── A match on a draft ──────────────────────────────────────────────────────────────────────────────────────────────
section('Matches on a draft')
const D3 = await save(OWNER, base)
const m = await as(OWNER, async () => (await one(`select public.save_tournament_match($1, null, $2::jsonb) as id`, [D3, JSON.stringify({ phase: 'pool', bo: 'bo1' })])).id).catch((e) => e.message)
check('a match is added to a draft', typeof m === 'string' && m.length === 36, String(m))
const m2 = await as(OWNER, async () => (await one(`select public.save_tournament_match($1, null, $2::jsonb) as id`, [BO, JSON.stringify({ phase: 'upper', round_from_end: 2 })])).id)
check('a match sent without a format takes default_bo', (await one('select bo from public.tournament_matches where id = $1', [m2])).bo === 'bo3')

// ── Rollback ────────────────────────────────────────────────────────────────────────────────────────────────────────
section('Rollback')
await save(OWNER, { ...base, format: 'single_elim', team_count: 2 })
err = await fails(() => db.exec(rollback))
check('rollback passes (drafts and a 2-team bracket present)', err === null, err)
err = await fails(() => db.exec(rollback))
check('rollback re-runs', err === null, err)
const after = await one(`select count(*) filter (where format is null)::int as drafts, count(*) filter (where bracket_size = 2)::int as two,
  count(*) filter (where kind = 'regular' and reminder_weekday is null)::int as noreminder,
  (select count(*)::int from information_schema.columns where table_name = 'tournaments' and column_name in ('team_count', 'bo_by_phase', 'import_source')) as cols
  from public.tournaments`)
check('no draft, no 2-team bracket, every regular has a reminder, the columns are gone', after.drafts === 0 && after.two === 0 && after.noreminder === 0 && after.cols === 0, JSON.stringify(after))
check('the Lot 26 save_tournament is back (a draft is refused)', (await code(() => save(OWNER, base))) === 'INVALID')
check('and the Lot 26 save works', (await code(() => save(OWNER, legacyRegular))) === 'OK')
err = await fails(() => db.exec(migration))
check('the migration re-applies after its rollback', err === null, err)
err = await fails(() => db.exec(migration))
check('and re-runs again', err === null, err)
check('a draft is accepted again', (await code(() => save(OWNER, base))) === 'OK')

console.log(`\n${passes} passed, ${failures} failed`)
process.exit(failures ? 1 : 0)
